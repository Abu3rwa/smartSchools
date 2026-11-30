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
    const getUnitResults = async ({ req, classId, subjectId, academicYear, unitKey }) => {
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
        const standardIds = unitStandards.map((standard) => toId(standard.id));

        const standardDocs = standardIds.length
            ? await models.Standard.find({ _id: { $in: standardIds }, school: req.schoolId })
                .select('_id masteryThreshold')
                .lean()
            : [];
        const thresholdById = new Map(standardDocs.map((doc) => [toId(doc._id), doc.masteryThreshold]));

        const standards = unitStandards.map((standard) => ({
            id: toId(standard.id),
            code: standard.code,
            name: standard.name,
            isPriority: standard.isPriority === true,
            masteryThreshold: thresholdValue(thresholdById.get(toId(standard.id)))
        }));

        const evidence = await evidenceLoader({
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear: year,
            unit
        });
        const [reteachThresholds, policy, overrides] = await Promise.all([
            settingsLoader(req.schoolId),
            policyLoader(req.schoolId),
            overrideLoader({ schoolId: req.schoolId, classId, subjectId, academicYear: year })
        ]);

        const dateRange = buildUnitDateRange({ unit, academicYear: year, school: req.school });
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

        const cellKey = (studentId, standardId) => `${studentId}:${standardId}`;
        const cellByKey = new Map();
        const countsByStandard = new Map(
            standards.map((standard) => [standard.id, {
                met: 0,
                notYet: 0,
                insufficient: 0,
                noEvidence: 0,
                notYetStudentIds: []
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
                            precision: basis.precision
                        }
                        : null,
                    evidenceCount,
                    scoredPoints,
                    occasions,
                    reported
                });

                const counts = countsByStandard.get(standard.id);
                if (status === 'met') {
                    counts.met += 1;
                } else if (status === 'not_yet') {
                    counts.notYet += 1;
                    counts.notYetStudentIds.push(student.id);
                } else if (status === 'insufficient') {
                    counts.insufficient += 1;
                } else {
                    counts.noEvidence += 1;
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
                itemAnalysis: analyseItems({
                    evidenceRows: rowsByStandard.get(standard.id) || [],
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
            unit: {
                key: toId(unit.unitKey || unitKey),
                title: String(unit.title || ''),
                dateRange
            },
            standards: orderedStandards.map((standard) => ({
                id: standard.id,
                code: standard.code,
                name: standard.name,
                isPriority: standard.isPriority
            })),
            students: evidence.students.map((student) => ({
                id: student.id,
                name: student.name,
                flags: flags.get(student.id) || { absences: 0, hasSupportCase: false }
            })),
            cells,
            standardSummaries: orderedStandards.map((standard) => summariesById.get(standard.id)),
            policy,
            sources: evidence.sources
        };
    };

    return { getUnitResults };
};

export const unitResultsService = createUnitResultsService();

export default unitResultsService;
