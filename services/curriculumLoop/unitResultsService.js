import { curriculumRepository } from '../curriculum/curriculumRepository.js';
import {
    loadUnitForRequest,
    getUnitStandards,
    getUnitWeekRange,
    assertClassSubjectStaffAccess
} from './unitLookup.js';
import { collectUnitEvidence } from './evidence/collectUnitEvidence.js';
import { resolveResultsPeriod } from './evidence/resultsPeriod.js';
import { currentStatusFor, reportedLevelFor } from './decisions/standardLevelPolicy.js';
import { decide as decideReteach, shouldAssessOthersFirst } from './decisions/reteachGrouping.js';
import { analyseItems } from './decisions/itemAnalysis.js';
import { studentContextFlags } from './decisions/studentContextFlags.js';
import {
    getEffectiveReteachSettings,
    getEffectiveAssessmentPolicy,
    getSchoolAcademicExcellenceSettings
} from '../academicExcellenceSettingsService.js';
import { resolveTeachingStatusSettings } from '../../utils/teachingStatusSettings.js';
import { countsSkillpath, explainScoreCell, prepareScoreSettings, scoreCell, summarizeStandardCells } from './decisions/scoreCell.js';
import { loadSkillpathPractice, practiceFigures } from '../skillpath/practiceFigures.js';
import { teachingStandardSummary } from './decisions/teachingDecisions.js';
import { loadPassDates } from './supportPasses.js';
import { resolveAcademicYearDateRange } from '../../utils/academicYear.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Standard from '../../models/Standard.js';
import Class from '../../models/Class.js';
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
    const yearRange = resolveAcademicYearDateRange(academicYear, school);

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

// The school's teaching status settings for this class, with any grade or
// subject override applied. Only used when the new scoring is switched on.
export const loadTeachingStatus = async ({ schoolId, classId, subjectId }) => {
    const [classDoc, settings] = await Promise.all([
        classId ? Class.findOne({ _id: classId, school: schoolId }).select('grade').lean() : null,
        getSchoolAcademicExcellenceSettings(schoolId)
    ]);
    return resolveTeachingStatusSettings(settings?.teachingStatus || {}, {
        gradeLevel: classDoc?.grade ?? '',
        subjectId
    });
};

// The teacher's "sources counted" dropdown: 1 to 5, or nothing.
const viewSourcesValue = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Math.round(Number(value));
    return Number.isFinite(number) && number >= 1 && number <= 5 ? number : null;
};

/** How many sources the current status shows before a teacher picks a number; null when there is no dropdown. */
export const defaultViewSources = (teachingSettings) => {
    const dropdown = teachingSettings?.basic?.teacherViewDropdown || {};
    if (teachingSettings?.useNewScoring !== true || dropdown.enabled === false) return null;
    return viewSourcesValue(dropdown.defaultSources) ?? 2;
};

const isoOrNull = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

// What the grid needs from a score cell. Source ids stay on the server.
const publicScoreCell = (cell) => (cell
    ? {
        state: cell.state,
        status: cell.status,
        leaning: cell.leaning ?? null,
        percent: cell.percent,
        scale4: cell.scale4,
        questionsUsed: cell.questionsUsed,
        questionsNeeded: cell.questionsNeeded,
        sourcesUsed: cell.sourcesUsed,
        sourcesRequested: cell.sourcesRequested,
        sourcesAvailable: cell.sourcesAvailable,
        absentFromLatestLive: cell.absentFromLatestLive === true,
        newestDate: isoOrNull(cell.newestDate),
        ageDays: cell.ageDays,
        ageWeeks: cell.ageWeeks,
        stale: cell.stale === true,
        // Free practice the school chose to count, on top of the work above.
        ...(cell.skillpath ? { skillpath: cell.skillpath } : {})
    }
    : null);

// One line of the evidence list. Source ids stay on the server.
const publicEvidenceSource = (source) => ({
    sourceType: source.sourceType,
    sourceTitle: source.sourceTitle,
    sourceKey: source.sourceKey,
    date: isoOrNull(source.date),
    correct: source.correct,
    possible: source.possible,
    questionCount: source.questionCount,
    percent: source.percent,
    counted: source.counted,
    reason: source.reason
});

const buildYearDateRange = (academicYear, school) => {
    const yearRange = resolveAcademicYearDateRange(academicYear, school);
    return yearRange
        ? { startDate: yearRange.startDate, endDate: yearRange.endDate, startWeek: null, endWeek: null }
        : { startDate: null, endDate: null, startWeek: null, endWeek: null };
};

// The same unit and weeks, with only the standards asked for.
const onlyStandards = (unit, standardIds) => {
    const wanted = new Set(standardIds.map(toId));
    return {
        ...unit,
        items: (unit.items || []).map((item) => ({
            ...item,
            standards: (item.standards || []).filter((standard) => wanted.has(toId(standard.standardId)))
        }))
    };
};

export const createUnitResultsService = ({
    repository = curriculumRepository,
    evidenceLoader = collectUnitEvidence,
    settingsLoader = getEffectiveReteachSettings,
    policyLoader = getEffectiveAssessmentPolicy,
    overrideLoader = loadOverrides,
    teachingStatusLoader = loadTeachingStatus,
    periodLoader = resolveResultsPeriod,
    skillpathLoader = loadSkillpathPractice,
    flagsLoader = (payload) => studentContextFlags.getFlags(payload),
    passLoader = loadPassDates,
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
        standards: standardList,
        thresholds = null,
        unit,
        allStandards = false,
        includeEvidenceRows = false,
        evidenceRowsIfFullYear = false,
        viewSources = null,
        viewPeriod = null
    }) => {
        // New scoring (plan section 3) runs beside the current status and is
        // only sent when the school switches it on. A failure to load its
        // settings leaves the grid exactly as it was.
        const loadTeachingSettings = async () => {
            try {
                return await teachingStatusLoader({ schoolId: req.schoolId, classId, subjectId });
            } catch {
                return null;
            }
        };
        const loadingTeachingSettings = loadTeachingSettings();
        const loadingPeriod = loadingTeachingSettings.then((settings) => periodLoader({
            schoolId: req.schoolId,
            academicYear: year,
            school: req.school,
            schoolAcademicYear: req.schoolAcademicYear,
            // Support rounds compare old and new evidence, so they always see the full year.
            requested: includeEvidenceRows ? 'full_year' : viewPeriod,
            standardsPeriod: settings?.basic?.standardsPeriod
        }));
        const dateRange = allStandards || !unit
            ? buildYearDateRange(year, req.school)
            : buildUnitDateRange({ unit, academicYear: year, school: req.school });
        const loadFlags = (students) => flagsLoader({
            schoolId: req.schoolId,
            classId,
            academicYear: year,
            studentIds: students.map((student) => student.id),
            dateRange
        });
        // The students' flags load beside their evidence.
        const loadEvidence = async () => {
            let loadingFlags = null;
            const evidence = await evidenceLoader({
                schoolId: req.schoolId,
                classId,
                subjectId,
                academicYear: year,
                unit,
                school: req.school,
                includesDate: loadingPeriod.then((period) => period.includes),
                onStudents: (students) => {
                    loadingFlags = loadFlags(students);
                    loadingFlags.catch(() => {}); // Reported by the await below.
                }
            });
            return { evidence, flags: await (loadingFlags || loadFlags(evidence.students)) };
        };
        // Free practice is shown beside the status. It is loaded on its own
        // and never joins the evidence rows, so the status engines and the
        // report level cannot see it.
        const loadPractice = async (students) => {
            try {
                const { includes } = await loadingPeriod;
                return await skillpathLoader({
                    schoolId: req.schoolId,
                    studentIds: students.map((student) => student.id),
                    standardIds: standardList.map((standard) => standard.id),
                    includes
                });
            } catch {
                return new Map();
            }
        };
        const [
            teachingSettings, period, { evidence, flags }, reteachThresholds, policy, overrides, thresholdById
        ] = await Promise.all([
            loadingTeachingSettings,
            loadingPeriod,
            loadEvidence(),
            settingsLoader(req.schoolId),
            policyLoader(req.schoolId),
            overrideLoader({ schoolId: req.schoolId, classId, subjectId, academicYear: year }),
            thresholds
        ]);
        const practiceByCell = await loadPractice(evidence.students);
        const standards = thresholdById
            ? standardList.map((standard) => ({ ...standard, masteryThreshold: thresholdValue(thresholdById.get(standard.id)) }))
            : standardList;

        const newScoring = teachingSettings?.useNewScoring === true;
        const defaultSources = defaultViewSources(teachingSettings);
        const dropdownEnabled = defaultSources !== null;
        const effectiveViewSources = dropdownEnabled ? (viewSourcesValue(viewSources) ?? defaultSources) : null;
        const now = new Date();

        const cellKey = (studentId, standardId) => `${studentId}:${standardId}`;
        const rowsByCell = new Map();
        for (const row of evidence.rows) {
            const key = cellKey(toId(row.studentId), toId(row.standardId));
            if (!rowsByCell.has(key)) rowsByCell.set(key, []);
            rowsByCell.get(key).push(row);
        }

        // Work from before a passed report quiz no longer says a student needs
        // help. This changes the teaching status only, never the report level.
        const passedAtByCell = await passLoader({
            scope: { schoolId: req.schoolId, classId, subjectId, academicYear: year },
            rowsFor: (studentId, standardId) => rowsByCell.get(cellKey(studentId, standardId)) || [],
            policy,
            canUse: ({ at }) => !period.includes || period.includes(at)
        });

        // Item analysis keeps flagged questions visible so the teacher can see
        // and unflag them; scoring, counts and levels use the scored rows.
        const analysisRowsByStandard = new Map();
        for (const row of Array.isArray(evidence.analysisRows) ? evidence.analysisRows : evidence.rows) {
            const key = toId(row.standardId);
            if (!analysisRowsByStandard.has(key)) analysisRowsByStandard.set(key, []);
            analysisRowsByStandard.get(key).push(row);
        }

        // The class's latest live lesson on each standard, for the absence rule.
        const latestLiveByStandard = new Map();
        if (newScoring) {
            for (const row of evidence.rows) {
                if (row.sourceType !== 'live_lesson') continue;
                const when = row.date ? new Date(row.date).getTime() : NaN;
                if (!Number.isFinite(when)) continue;
                const key = toId(row.standardId);
                if (!latestLiveByStandard.has(key) || latestLiveByStandard.get(key) < when) {
                    latestLiveByStandard.set(key, when);
                }
            }
        }
        const ruleCellsByStandard = new Map(standards.map((standard) => [standard.id, []]));
        const scoreSettings = newScoring ? prepareScoreSettings(teachingSettings) : null;

        // The school rule drives counts and, later, support rounds; the
        // teacher's dropdown changes only the view. The view also lists every
        // source behind the cell, and why one was not used.
        const practiceCounts = newScoring && countsSkillpath(scoreSettings);
        const scoreRows = (rows, standardId, { practice = null, passedAt = null } = {}) => {
            const latestLive = latestLiveByStandard.get(standardId);
            const scoreOptions = {
                standardId,
                now,
                classLatestLiveAt: latestLive ? new Date(latestLive) : null,
                ...(passedAt ? { resetAt: passedAt } : {}),
                ...(practiceCounts && practice ? { skillpath: practice } : {})
            };
            const rule = scoreCell(rows, scoreSettings, scoreOptions);
            const viewOptions = effectiveViewSources !== null
                ? { ...scoreOptions, viewSources: effectiveViewSources }
                : scoreOptions;
            const explained = explainScoreCell(rows, scoreSettings, viewOptions);
            return {
                rule,
                shown: {
                    rule: publicScoreCell(rule),
                    view: publicScoreCell(explained.cell),
                    evidence: explained.sources.map(publicEvidenceSource)
                }
            };
        };
        // Without any work the score is the same for every student and standard.
        const unscored = newScoring ? scoreRows([], '') : null;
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
                const studentRows = rowsByCell.get(cellKey(student.id, standard.id)) || [];
                const practice = practiceByCell.get(cellKey(student.id, standard.id)) || null;
                const passedAt = passedAtByCell.get(cellKey(student.id, standard.id)) || null;
                const { status, basis, evidenceCount, scoredPoints, occasions } = currentStatusFor({
                    evidenceRows: studentRows,
                    standard,
                    policy,
                    passedAt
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

                let teachingStatus;
                if (newScoring) {
                    const scored = studentRows.length > 0 ? scoreRows(studentRows, standard.id, { practice, passedAt }) : unscored;
                    ruleCellsByStandard.get(standard.id).push({ studentId: student.id, cell: scored.rule, rows: studentRows });
                    teachingStatus = scored.shown;
                }

                cellByKey.set(cellKey(student.id, standard.id), {
                    studentId: student.id,
                    standardId: standard.id,
                    ...(teachingStatus ? { teachingStatus } : {}),
                    ...(practice ? { skillpath: practiceFigures(practice) } : {}),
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

        const adviceFor = (notYetCount, assessedCount) => {
            const input = {
                notYetCount, assessedCount, classSize: evidence.students.length, thresholds: reteachThresholds
            };
            return {
                decision: decideReteach(input),
                assessOthersFirst: shouldAssessOthersFirst(input)
                    ? { assessed: assessedCount, total: input.classSize }
                    : null
            };
        };

        const buildSummary = (standard, counts) => ({
            standardId: standard.id,
            met: counts.met,
            notYet: counts.notYet,
            insufficient: counts.insufficient,
            noEvidence: counts.noEvidence,
            ...adviceFor(counts.notYet, counts.met + counts.notYet),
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
        });

        const summariesById = new Map(standards.map((standard) => {
            const counts = countsByStandard.get(standard.id);
            const base = buildSummary(standard, counts);
            if (!newScoring) return [standard.id, base];
            // New scoring: the class counts, the suggested response and the
            // students a support round takes all follow the four statuses.
            // Early reads never start a round, and "On track" waits until
            // enough of the class has a score.
            const entries = ruleCellsByStandard.get(standard.id);
            const teaching = teachingStandardSummary(entries, {
                coverageMinPercent: teachingSettings.advanced?.coverageMinPercent
            });
            return [standard.id, {
                ...base,
                met: teaching.counts.meets + teaching.counts.exceeds,
                notYet: teaching.counts.notYet,
                approaching: teaching.counts.approaching,
                insufficient: teaching.counts.earlyRead,
                noEvidence: teaching.counts.notCounted,
                ...adviceFor(teaching.counts.notYet, teaching.counts.scored),
                notYetStudentIds: teaching.studentIds.notYet,
                approachingStudentIds: teaching.studentIds.approaching,
                noEvidenceStudentIds: teaching.studentIds.notCounted,
                coverage: teaching.coverage,
                mostMissed: teaching.mostMissed,
                approachingMostMissed: teaching.approachingMostMissed,
                teachingStatus: summarizeStandardCells(entries.map((entry) => entry.cell))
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
            period: period.key,
            teachingStatus: newScoring
                ? {
                    enabled: true,
                    viewSources: effectiveViewSources,
                    dropdown: {
                        enabled: dropdownEnabled,
                        defaultSources: defaultSources ?? viewSourcesValue(teachingSettings.basic.teacherViewDropdown?.defaultSources) ?? 2
                    },
                    minQuestions: teachingSettings.basic.minQuestions,
                    minSources: teachingSettings.basic.minSources,
                    staleWeeks: teachingSettings.basic.staleWeeks,
                    scoreDisplay: teachingSettings.basic.scoreDisplay,
                    countsSkillpath: practiceCounts,
                    bands: {
                        notYetPercent: teachingSettings.advanced.notYetPercent,
                        meetsPercent: teachingSettings.basic.meetsPercent,
                        exceedsPercent: teachingSettings.advanced.exceedsPercent
                    }
                }
                : { enabled: false },
            // Internal: the cycle outcomes need the raw rows to prove which
            // evidence is new. Only exposed when the caller asks for it.
            evidenceRows: includeEvidenceRows || (evidenceRowsIfFullYear && !period.includes) ? evidence.rows : null
        };
    };

    /**
     * `standardIds` calculates only some of the unit's standards, and
     * `loadedUnit` is a unit this request has already read.
     */
    const getUnitResults = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        includeEvidenceRows = false,
        evidenceRowsIfFullYear = false,
        viewSources = null,
        viewPeriod = null,
        standardIds = null,
        loadedUnit = null
    }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const { map, unit: wholeUnit } = loadedUnit || await loadUnit({
            req,
            classId,
            subjectId,
            academicYear,
            unitKey,
            repository
        });
        const unit = standardIds ? onlyStandards(wholeUnit, standardIds) : wholeUnit;
        const year = String(map.academicYear || academicYear || '');

        // Standards linked only by code (no library id) cannot carry evidence;
        // they are omitted from the results grid.
        const unitStandards = getUnitStandards(unit).filter((standard) => standard.id);
        const standards = unitStandards.map((standard) => ({
            id: toId(standard.id),
            code: standard.code,
            name: standard.name,
            isPriority: standard.isPriority === true
        }));

        const result = await buildResults({
            req,
            classId,
            subjectId,
            year,
            standards,
            thresholds: loadMasteryThresholds({ req, standardIds: standards.map((standard) => standard.id) }),
            unit,
            includeEvidenceRows,
            evidenceRowsIfFullYear,
            viewSources,
            viewPeriod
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
            sources: result.sources,
            period: result.period,
            teachingStatus: result.teachingStatus
        };
        if (result.evidenceRows) {
            payload.evidence = { rows: result.evidenceRows };
        }
        return payload;
    };

    /**
     * The "All standards" view for a class with no unit filter (Q2). Candidate
     * standards are the school library's standards for this subject; the
     * evidence sources only return rows for this class, and only standards
     * that actually carry evidence are kept. `standardIds` asks for some of them.
     */
    const getClassResults = async ({
        req, classId, subjectId, academicYear, viewSources = null, viewPeriod = null, includeEvidenceRows = false,
        evidenceRowsIfFullYear = false, standardIds = null
    }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const year = String(academicYear || '');

        const standardDocs = await models.Standard.find({
            school: req.schoolId,
            subject: subjectId,
            ...(standardIds ? { _id: { $in: standardIds } } : {})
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

        const result = await buildResults({
            req,
            classId,
            subjectId,
            year,
            standards,
            unit,
            allStandards: true,
            includeEvidenceRows,
            evidenceRowsIfFullYear,
            viewSources,
            viewPeriod
        });

        const withEvidence = new Set(result.standardSummaries
            .filter((summary) => (
                summary.met + summary.notYet + summary.insufficient + (summary.approaching || 0) > 0
            ))
            .map((summary) => summary.standardId));
        // A quiz can count for the report card and not for the current status.
        // Its standards still have results, so the report view needs them.
        for (const { standardId, reported } of result.cells) {
            if (reported.level !== null && reported.basis) withEvidence.add(standardId);
        }

        // Free practice is no evidence, so a standard with nothing else stays out
        // of the results. The practice view gets it on its own.
        const practiceCells = result.cells.filter((cell) => cell.skillpath && !withEvidence.has(cell.standardId));
        const practised = new Set(practiceCells.map((cell) => cell.standardId));

        const payload = {
            unit: null,
            standards: result.standards.filter((standard) => withEvidence.has(standard.id)),
            practiceOnly: {
                standards: result.standards.filter((standard) => practised.has(standard.id)),
                cells: practiceCells
            },
            students: result.students,
            cells: result.cells.filter((cell) => withEvidence.has(cell.standardId)),
            standardSummaries: result.standardSummaries.filter((summary) => withEvidence.has(summary.standardId)),
            policy: result.policy,
            reteach: result.reteach,
            sources: result.sources,
            period: result.period,
            teachingStatus: result.teachingStatus
        };
        if (includeEvidenceRows || result.evidenceRows) {
            payload.evidence = { rows: result.evidenceRows || [] };
        }
        return payload;
    };

    return { getUnitResults, getClassResults };
};

export const unitResultsService = createUnitResultsService();

export default unitResultsService;
