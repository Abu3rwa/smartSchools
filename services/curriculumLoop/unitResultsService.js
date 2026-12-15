import { curriculumRepository } from '../curriculum/curriculumRepository.js';
import {
    loadUnitForRequest,
    getUnitStandards,
    getUnitWeekRange,
    assertClassSubjectStaffAccess
} from './unitLookup.js';
import { collectUnitEvidence } from './evidence/collectUnitEvidence.js';
import { currentStatusFor, reportedLevelFor } from './decisions/standardLevelPolicy.js';
import { decide as decideReteach } from './decisions/reteachGrouping.js';
import { analyseItems } from './decisions/itemAnalysis.js';
import { studentContextFlags } from './decisions/studentContextFlags.js';
import { getEffectiveReteachSettings, getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import { getAcademicYearDateRange } from '../../utils/academicYear.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Standard from '../../models/Standard.js';
import StandardLevelOverride from '../../models/StandardLevelOverride.js';

const DEFAULT_MASTERY_THRESHOLD = 80;

const toId = (value) => (value ? String(value) : '');

const overrideKey = (studentId, standardId) => `${toId(studentId)}:${toId(standardId)}`;

// How many of the latest result's questions were right, so the teacher reads
// "2 of 11 correct" instead of a bare question count. Whole-assessment marks
// carry no questions and add nothing.
const questionTally = (row) => {
    const questions = Array.isArray(row?.questions) ? row.questions : [];
    if (questions.length === 0) return {};
    return {
        questionCount: questions.length,
        correctCount: questions.filter((question) => question?.isCorrect === true).length
    };
};

const loadOverrides = async ({ schoolId, classId, subjectId, academicYear }) => {
    const rows = await StandardLevelOverride.find({
        school: schoolId,
        class: classId,
        subject: subjectId,
        academicYear
    }).lean();
    const map = new Map();
    for (const row of rows) {
        map.set(overrideKey(row.student, row.standard), {
            level: Number(row.level),
            reason: String(row.reason || ''),
            updatedAt: row.updatedAt || row.createdAt || null
        });
    }
    return map;
};

const thresholdValue = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : DEFAULT_MASTERY_THRESHOLD;
};

const buildUnitDateRange = ({ unit, academicYear, school }) => {
    const { startWeek, endWeek } = getUnitWeekRange(unit);
    const yearRange = getAcademicYearDateRange(academicYear, school?.settings?.academicYearStartMonth);

    if (!yearRange || !startWeek || !endWeek) {
        return { startDate: null, endDate: null, startWeek, endWeek };
    }

    const startDate = new Date(yearRange.startDate.getTime());
    startDate.setUTCDate(startDate.getUTCDate() + (startWeek - 1) * 7);

    const endDate = new Date(yearRange.startDate.getTime());
    endDate.setUTCDate(endDate.getUTCDate() + endWeek * 7 - 1);
    endDate.setUTCHours(23, 59, 59, 999);

    return { startDate, endDate, startWeek, endWeek };
};

const buildYearDateRange = (academicYear, school) => {
    const yearRange = getAcademicYearDateRange(academicYear, school?.settings?.academicYearStartMonth);
    return yearRange
        ? { startDate: yearRange.startDate, endDate: yearRange.endDate, startWeek: null, endWeek: null }
        : { startDate: null, endDate: null, startWeek: null, endWeek: null };
};

export const createUnitResultsService = ({
    repository = curriculumRepository,
    evidenceLoader = collectUnitEvidence,
    settingsLoader = getEffectiveReteachSettings,
    policyLoader = getEffectiveAssessmentPolicy,
    overrideLoader = loadOverrides,
    flagsLoader = (payload) => studentContextFlags.getFlags(payload),
    models = { Standard },
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    loadUnit = loadUnitForRequest,
    assertAccess = assertClassSubjectStaffAccess
} = {}) => {
    const loadMasteryThresholds = async ({ req, standardIds }) => {
        const docs = standardIds.length
            ? await models.Standard.find({ _id: { $in: standardIds }, school: req.schoolId })
                .select('_id masteryThreshold')
                .lean()
            : [];
        return new Map(docs.map((doc) => [toId(doc._id), doc.masteryThreshold]));
    };

    // Shared engine for one standard set: unit results and the class-level
    // "All standards" view differ only in where the standards come from.
    const buildResults = async ({
        req,
        classId,
        subjectId,
        year,
        standards,
        unit,
        allStandards = false,
        includeEvidenceRows = false
    }) => {
        const evidence = await evidenceLoader({
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear: year,
            unit,
            school: req.school
        });
        const [reteachThresholds, policy, overrides] = await Promise.all([
            settingsLoader(req.schoolId),
            policyLoader(req.schoolId),
            overrideLoader({ schoolId: req.schoolId, classId, subjectId, academicYear: year })
        ]);

        const dateRange = allStandards || !unit
            ? buildYearDateRange(year, req.school)
            : buildUnitDateRange({ unit, academicYear: year, school: req.school });
        const flags = await flagsLoader({
            schoolId: req.schoolId,
            classId,
            academicYear: year,
            studentIds: evidence.students.map((student) => student.id),
            dateRange
        });

        const rowsByStandard = new Map();
        for (const row of evidence.rows) {
            const key = toId(row.standardId);
            if (!rowsByStandard.has(key)) rowsByStandard.set(key, []);
            rowsByStandard.get(key).push(row);
        }

        // Item analysis keeps flagged questions visible so the teacher can see
        // and unflag them; scoring, counts and levels use the scored rows.
        const analysisRowsByStandard = new Map();
        for (const row of Array.isArray(evidence.analysisRows) ? evidence.analysisRows : evidence.rows) {
            const key = toId(row.standardId);
            if (!analysisRowsByStandard.has(key)) analysisRowsByStandard.set(key, []);
            analysisRowsByStandard.get(key).push(row);
        }

        const cellKey = (studentId, standardId) => `${studentId}:${standardId}`;
        const cellByKey = new Map();
        const sourcesByStandard = new Map(standards.map((standard) => [standard.id, new Map()]));
        const countsByStandard = new Map(
            standards.map((standard) => [standard.id, {
                met: 0,
                notYet: 0,
                insufficient: 0,
                noEvidence: 0,
                notYetStudentIds: [],
                noEvidenceStudentIds: []
            }])
        );

        for (const student of evidence.students) {
            for (const standard of standards) {
                const studentRows = (rowsByStandard.get(standard.id) || [])
                    .filter((row) => toId(row.studentId) === student.id);
                const { status, basis, evidenceCount, scoredPoints, occasions } = currentStatusFor({
                    evidenceRows: studentRows,
                    standard,
                    policy
                });

                const computedReported = reportedLevelFor({ evidenceRows: studentRows, standard, policy });
                const override = overrides.get(overrideKey(student.id, standard.id));
                const reported = override
                    ? {
                        ...computedReported,
                        level: override.level,
                        overridden: true,
                        overrideReason: override.reason,
                        provisional: false,
                        needsConfirmation: false
                    }
                    : { ...computedReported, overridden: false, overrideReason: null };

                cellByKey.set(cellKey(student.id, standard.id), {
                    studentId: student.id,
                    standardId: standard.id,
                    level: status,
                    latest: basis
                        ? {
                            percent: basis.percent,
                            scale4: basis.scale4,
                            date: basis.date || null,
                            sourceTitle: basis.sourceTitle,
                            precision: basis.precision,
                            sourceType: basis.sourceType || null,
                            ...questionTally(basis)
                        }
                        : null,
                    evidenceCount,
                    scoredPoints,
                    occasions,
                    reported
                });

                const counts = countsByStandard.get(standard.id);
                if (status === 'met' || status === 'not_yet') {
                    const contributors = sourcesByStandard.get(standard.id);
                    for (const row of studentRows) {
                        const sourceType = row.sourceType ? String(row.sourceType) : '';
                        const sourceId = toId(row.sourceId);
                        if (!sourceType || !sourceId) continue;
                        const key = `${sourceType}:${sourceId}`;
                        const rowDate = row.date ? new Date(row.date) : null;
                        const when = rowDate && !Number.isNaN(rowDate.getTime()) ? rowDate : null;
                        const existing = contributors.get(key);
                        if (existing && when && existing.when && when <= existing.when) continue;
                        contributors.set(key, {
                            sourceType,
                            sourceId,
                            title: String(row.sourceTitle || existing?.title || ''),
                            date: when || existing?.when || null,
                            when: when || existing?.when || null
                        });
                    }
                }
                if (status === 'met') {
                    counts.met += 1;
                } else if (status === 'not_yet') {
                    counts.notYet += 1;
                    counts.notYetStudentIds.push(student.id);
                } else if (status === 'insufficient') {
                    counts.insufficient += 1;
                } else {
                    counts.noEvidence += 1;
                    counts.noEvidenceStudentIds.push(student.id);
                }
            }
        }

        const summariesById = new Map(standards.map((standard) => {
            const counts = countsByStandard.get(standard.id);
            return [standard.id, {
                standardId: standard.id,
                met: counts.met,
                notYet: counts.notYet,
                insufficient: counts.insufficient,
                noEvidence: counts.noEvidence,
                decision: decideReteach({
                    notYetCount: counts.notYet,
                    assessedCount: counts.met + counts.notYet,
                    thresholds: reteachThresholds
                }),
                notYetStudentIds: counts.notYetStudentIds,
                noEvidenceStudentIds: counts.noEvidenceStudentIds,
                sources: [...sourcesByStandard.get(standard.id).values()]
                    .sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0))
                    .map((source) => ({
                        sourceType: source.sourceType,
                        sourceId: source.sourceId,
                        title: source.title,
                        date: source.date
                    })),
                itemAnalysis: analyseItems({
                    evidenceRows: analysisRowsByStandard.get(standard.id) || [],
                    standardId: standard.id
                })
            }];
        }));

        const orderedStandards = [...standards].sort((a, b) => {
            if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
            const notYetA = summariesById.get(a.id)?.notYet || 0;
            const notYetB = summariesById.get(b.id)?.notYet || 0;
            return notYetB - notYetA;
        });

        const cells = [];
        for (const student of evidence.students) {
            for (const standard of orderedStandards) {
                cells.push(cellByKey.get(cellKey(student.id, standard.id)));
            }
        }

        return {
            dateRange,
            standards: orderedStandards.map((standard) => ({
                id: standard.id,
                code: standard.code,
                name: standard.name,
                isPriority: standard.isPriority,
                masteryThreshold: standard.masteryThreshold
            })),
            students: evidence.students.map((student) => ({
                id: student.id,
                name: student.name,
                flags: flags.get(student.id) || { absences: 0, hasSupportCase: false }
            })),
            cells,
            standardSummaries: orderedStandards.map((standard) => summariesById.get(standard.id)),
            policy,
            reteach: {
                wholeClassPercent: reteachThresholds.wholeClassPercent,
                individualMaxStudents: reteachThresholds.individualMaxStudents
            },
            sources: evidence.sources,
            // Internal: the cycle outcomes need the raw rows to prove which
            // evidence is new. Only exposed when the caller asks for it.
            evidenceRows: includeEvidenceRows ? evidence.rows : null
        };
    };

    const getUnitResults = async ({ req, classId, subjectId, academicYear, unitKey, includeEvidenceRows = false }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const { map, unit } = await loadUnit({
            req,
            classId,
            subjectId,
            academicYear,
            unitKey,
            repository
        });
        const year = String(map.academicYear || academicYear || '');

        // Standards linked only by code (no library id) cannot carry evidence;
        // they are omitted from the results grid.
        const unitStandards = getUnitStandards(unit).filter((standard) => standard.id);
        const thresholdById = await loadMasteryThresholds({
            req,
            standardIds: unitStandards.map((standard) => toId(standard.id))
        });
        const standards = unitStandards.map((standard) => ({
            id: toId(standard.id),
            code: standard.code,
            name: standard.name,
            isPriority: standard.isPriority === true,
            masteryThreshold: thresholdValue(thresholdById.get(toId(standard.id)))
        }));

        const result = await buildResults({
            req,
            classId,
            subjectId,
            year,
            standards,
            unit,
            includeEvidenceRows
        });

        const payload = {
            unit: {
                key: toId(unit.unitKey || unitKey),
                title: String(unit.title || ''),
                dateRange: result.dateRange
            },
            standards: result.standards,
            students: result.students,
            cells: result.cells,
            standardSummaries: result.standardSummaries,
            policy: result.policy,
            reteach: result.reteach,
            sources: result.sources
        };
        if (includeEvidenceRows) {
            payload.evidence = { rows: result.evidenceRows || [] };
        }
        return payload;
    };

    /**
     * The "All standards" view for a class with no unit filter (Q2). Candidate
     * standards are the school library's standards for this subject; the
     * evidence sources only return rows for this class, and only standards
     * that actually carry evidence are kept.
     */
    const getClassResults = async ({ req, classId, subjectId, academicYear }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const year = String(academicYear || '');

        const standardDocs = await models.Standard.find({
            school: req.schoolId,
            subject: subjectId
        })
            .select('_id code name masteryThreshold')
            .lean();
        const standards = standardDocs.map((doc) => ({
            id: toId(doc._id),
            code: doc.code,
            name: doc.name,
            isPriority: false,
            masteryThreshold: thresholdValue(doc.masteryThreshold)
        }));

        const unit = standards.length
            ? {
                unitKey: '',
                title: '',
                items: [{ standards: standards.map((standard) => ({ standardId: standard.id })) }]
            }
            : null;

        const result = await buildResults({ req, classId, subjectId, year, standards, unit, allStandards: true });

        const withEvidence = new Set(result.standardSummaries
            .filter((summary) => summary.met + summary.notYet + summary.insufficient > 0)
            .map((summary) => summary.standardId));

        return {
            unit: null,
            standards: result.standards.filter((standard) => withEvidence.has(standard.id)),
            students: result.students,
            cells: result.cells.filter((cell) => withEvidence.has(cell.standardId)),
            standardSummaries: result.standardSummaries.filter((summary) => withEvidence.has(summary.standardId)),
            policy: result.policy,
            reteach: result.reteach,
            sources: result.sources
        };
    };

    return { getUnitResults, getClassResults };
};

export const unitResultsService = createUnitResultsService();

export default unitResultsService;
