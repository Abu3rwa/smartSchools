import Class from '../../models/Class.js';
import CurriculumMap from '../../models/CurriculumMap.js';
import Grade from '../../models/Grade.js';
import Standard from '../../models/Standard.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import Subject from '../../models/Subject.js';
import { RETEACH_CLOSED_REASONS, STUDENT_MESSAGE_KINDS } from '../../constants/curriculumLoop.js';
import { getTeacherAssignments, resolveTeacherProfile } from '../../helpers/teacherScoping.js';
import { resolveRequestedAcademicYear } from '../../utils/academicYear.js';
import { mapWithConcurrency } from '../../utils/concurrency.js';
import logger from '../../utils/logger.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { loadQuizMarks } from './quizMarks.js';
import { buildReportPicture, levelsByStandard, publicReport } from './reportPicture.js';
import { loadResultsWithRounds } from './resultsWithRounds.js';
import { reteachCycleService } from './reteachCycleService.js';
import { studentMessageService } from './studentMessageService.js';
import { classLevelsCache, teacherSummaryCache } from './teacherSummaryCache.js';
import { unitResultsService } from './unitResultsService.js';

const toId = (value) => (value ? String(value) : '');

const pairKey = (classId, subjectId) => `${toId(classId)}:${toId(subjectId)}`;

const assessedCount = ({ met = 0, notYet = 0, approaching = 0 }) => met + notYet + approaching;

// The new scoring ranks questions by the not-yet group; without it, the item
// analysis of the whole class is the closest honest answer.
const topMissedQuestion = ({ mostMissed = [], itemAnalysis = [] }) => {
    const ranked = mostMissed[0];
    const item = ranked
        ? itemAnalysis.find((entry) => (
            entry.questionKey === ranked.questionKey && entry.sourceId === ranked.sourceId
        ))
        : itemAnalysis.find((entry) => !entry.flagged && entry.incorrect > 0);
    if (!ranked && !item) return null;

    return {
        text: ranked?.questionText || item?.questionText || '',
        missed: ranked ? ranked.missed : item.incorrect,
        answered: ranked ? ranked.answered : item.answers,
        group: ranked ? 'not_yet' : 'class',
        commonWrongOption: item?.mostChosenWrong?.chosenOption || '',
        options: item?.options || []
    };
};

const newestResultByStandard = (cells = []) => {
    const newest = new Map();
    for (const cell of cells) {
        const time = new Date(cell.latest?.date || NaN).getTime();
        if (Number.isFinite(time) && time > (newest.get(cell.standardId)?.getTime() || 0)) {
            newest.set(cell.standardId, new Date(time));
        }
    }
    return newest;
};

const presentSummary = (summary, newestResults) => ({
    standardId: summary.standardId,
    met: summary.met,
    exceeds: summary.teachingStatus?.exceeds || 0,
    approaching: summary.approaching || 0,
    notYet: summary.notYet,
    insufficient: summary.insufficient,
    noEvidence: summary.noEvidence,
    decision: summary.decision,
    assessOthersFirst: summary.assessOthersFirst || null,
    lastResultAt: newestResults.get(summary.standardId) || null,
    coverage: summary.coverage,
    notYetStudentIds: summary.notYetStudentIds,
    missedQuestion: topMissedQuestion(summary)
});

const practiceIdsOf = (cycle) => cycle.actions.filter((action) => action.type === 'practice').map((action) => toId(action.refId));

const presentCycle = (cycle, recentRecipients, dueDates) => {
    const recipientsOf = (kind) => recentRecipients.get(`${cycle.id}:${kind}`) || [];
    return {
        id: cycle.id,
        standardId: cycle.standardId,
        decision: cycle.decision,
        status: cycle.status,
        closedReason: cycle.closedReason,
        completed: cycle.completed,
        studentIds: cycle.studentIds,
        actionTypes: cycle.actions.map((action) => action.type),
        baselineNotYet: cycle.baseline.students.filter((student) => student.level === 'not_yet').length,
        outcomes: cycle.outcomes,
        createdAt: cycle.createdAt,
        practiceDueAt: practiceIdsOf(cycle).map((id) => dueDates.get(id)).find(Boolean) || null,
        canUndo: Boolean(cycle.canUndo),
        remindedStudentIds: recipientsOf(STUDENT_MESSAGE_KINDS.PRACTICE_REMINDER),
        quizRemindedStudentIds: recipientsOf(STUDENT_MESSAGE_KINDS.QUIZ_REMINDER),
        praisedStudentIds: recipientsOf(STUDENT_MESSAGE_KINDS.WELL_DONE)
    };
};

const unitOfMap = (map) => {
    const sections = map?.sections || [];
    const unit = sections.find((section) => section.unitKey === map.currentUnitKey) || sections[0];
    return { unitKey: toId(unit?.unitKey), unitTitle: toId(unit?.title) };
};

/**
 * The teacher dashboard's view of Academic Excellence: every class + subject
 * the teacher has this year, each with the results and support rounds of the
 * unit its Academic Excellence page opens on. It only collects and trims what
 * those services return; it decides nothing itself.
 */
export const createTeacherSummaryService = ({
    models = { Class, CurriculumMap, Grade, Standard, StandardAssignment, Subject },
    results = unitResultsService,
    cycles = reteachCycleService,
    messages = studentMessageService,
    cache = teacherSummaryCache,
    levelsCache = classLevelsCache,
    resolveTeacher = resolveTeacherProfile,
    loadAssignments = getTeacherAssignments,
    resolveYear = resolveRequestedAcademicYear,
    log = logger,
    concurrency = 4
} = {}) => {
    const loadPairs = async ({ req, teacherId, academicYear }) => {
        const assignments = await loadAssignments(teacherId);
        if (assignments.length === 0) return [];

        const classIds = assignments.map((assignment) => assignment.classId);
        const subjectIds = assignments.map((assignment) => assignment.subjectId);
        const [classes, subjects, maps, assessedSubjects] = await Promise.all([
            models.Class.find({ _id: { $in: classIds }, school: req.schoolId, academicYear, isActive: true })
                .select('name').lean(),
            models.Subject.find({ _id: { $in: subjectIds }, school: req.schoolId }).select('name').lean(),
            models.CurriculumMap.find({
                school: req.schoolId,
                academicYear,
                isCurrent: true,
                classId: { $in: classIds },
                subject: { $in: subjectIds }
            }).select('classId subject currentUnitKey sections.unitKey sections.title').lean(),
            models.Standard.distinct('subject', { school: req.schoolId, subject: { $in: subjectIds } })
        ]);
        const subjectsWithStandards = new Set(assessedSubjects.map(toId));

        const classNames = new Map(classes.map((row) => [toId(row._id), row.name]));
        const subjectNames = new Map(subjects.map((row) => [toId(row._id), row.name]));
        const mapByPair = new Map(maps.map((map) => [pairKey(map.classId, map.subject), map]));

        return assignments
            .map(({ classId, subjectId }) => ({ classId: toId(classId), subjectId: toId(subjectId) }))
            .filter(({ classId, subjectId }) => classNames.has(classId) && subjectNames.has(subjectId))
            .map((pair) => ({
                ...pair,
                className: classNames.get(pair.classId),
                subjectName: subjectNames.get(pair.subjectId),
                ...unitOfMap(mapByPair.get(pairKey(pair.classId, pair.subjectId)))
            }))
            // A subject with no standards and no curriculum map (homeroom) can never have results.
            .filter(({ subjectId, unitKey }) => unitKey || subjectsWithStandards.has(subjectId))
            .sort((a, b) => a.className.localeCompare(b.className) || a.subjectName.localeCompare(b.subjectName));
    };

    const loadPracticeDueDates = async (req, rounds) => {
        const ids = rounds.flatMap(practiceIdsOf);
        if (ids.length === 0) return new Map();
        const rows = await models.StandardAssignment.find({ _id: { $in: ids }, school: req.schoolId })
            .select('dueDate').lean();
        return new Map(rows.map((row) => [toId(row._id), row.dueDate]));
    };

    const loadPair = async ({ req, academicYear, pair }) => {
        const scope = { req, classId: pair.classId, subjectId: pair.subjectId, academicYear };
        // Support rounds belong to a unit, so a class without a map has none.
        const { unitResults, cycles: rounds } = pair.unitKey
            ? await loadResultsWithRounds({ results, cycles, scope: { ...scope, unitKey: pair.unitKey } })
            : { unitResults: await results.getClassResults(scope), cycles: [] };

        const summaries = unitResults.standardSummaries;
        const newestResults = newestResultByStandard(unitResults.cells);
        const openRounds = rounds.filter((cycle) => cycle.status === 'open');
        const passedRounds = rounds.filter((cycle) => cycle.closedReason === RETEACH_CLOSED_REASONS.PASSED);
        const [recentRecipients, dueDates] = await Promise.all([
            messages.listRecentRecipients({
                schoolId: req.schoolId, cycleIds: [...openRounds, ...passedRounds].map((cycle) => cycle.id)
            }),
            loadPracticeDueDates(req, openRounds)
        ]);

        return {
            ...pair,
            status: summaries.some((summary) => assessedCount(summary) > 0) ? 'ready' : 'no_results',
            standards: unitResults.standards,
            standardSummaries: summaries.map((summary) => presentSummary(summary, newestResults)),
            students: unitResults.students.map(({ id, name }) => ({ id, name })),
            cycles: rounds.map((cycle) => presentCycle(cycle, recentRecipients, dueDates)),
            report: buildReportPicture(unitResults)
        };
    };

    // The "Class level" card: report levels on all standards, from the same
    // class results the Academic Excellence page shows.
    const loadPairLevels = async ({ req, academicYear, pair, viewPeriod }) => {
        const { classId, subjectId, className, subjectName } = pair;
        const classResults = await results.getClassResults({ req, classId, subjectId, academicYear, viewPeriod });
        const report = buildReportPicture(classResults);
        return {
            classId,
            subjectId,
            className,
            subjectName,
            status: report.scored > 0 ? 'ready' : 'no_results',
            period: classResults.period || null,
            levelCount: classResults.policy?.levelCount || null,
            standards: levelsByStandard(classResults),
            report
        };
    };

    const loadPairOrMarkFailed = async ({ req, academicYear, pair, load = loadPair, ...options }) => {
        try {
            return await load({ req, academicYear, pair, ...options });
        } catch (error) {
            log.warn('teacher_summary_class_failed', {
                classId: pair.classId,
                subjectId: pair.subjectId,
                error: error?.message || String(error)
            });
            return { ...pair, status: 'failed' };
        }
    };

    // Marks only decorate the evidence panel, so losing them never costs the
    // teacher the dashboard.
    const addQuizMarks = async ({ req, academicYear, classes }) => {
        const loaded = classes.filter((entry) => entry.report);
        const quizzes = loaded.flatMap(({ classId, report }) => (
            report.quizzes.map((quiz) => ({ classId, ...quiz }))
        ));
        let marksOf = () => null;
        let complete = true;
        try {
            marksOf = await loadQuizMarks({ Grade: models.Grade, schoolId: req.schoolId, academicYear, quizzes });
        } catch (error) {
            complete = false;
            log.warn('teacher_summary_quiz_marks_failed', { error: error?.message || String(error) });
        }
        return {
            complete,
            classes: classes.map((entry) => (entry.report ? {
                ...entry,
                report: publicReport(entry.report, (quiz) => marksOf({
                    classId: entry.classId, subjectId: entry.subjectId, ...quiz
                }))
            } : entry))
        };
    };

    // The signed-in teacher's classes this year, each read by `load`. Without a
    // `classId` every class is read; with one, only that class ('default', or a
    // class the teacher does not have, means the first).
    const loadClasses = async ({ req, academicYear, classId, ...options }) => {
        const teacher = await resolveTeacher(req);
        assertCondition(teacher, 404, 'Teacher profile not found', { code: 'TEACHER_PROFILE_NOT_FOUND' });

        const allPairs = await loadPairs({ req, teacherId: teacher._id, academicYear });
        const names = new Map(allPairs.map((pair) => [pair.classId, pair.className]));
        const classOptions = [...names].map(([id, name]) => ({ id, name }));
        let chosen = '';
        if (classId) chosen = names.has(classId) ? classId : classOptions[0]?.id || '';
        const pairs = chosen ? allPairs.filter((pair) => pair.classId === chosen) : allPairs;
        const loaded = await mapWithConcurrency(
            pairs,
            concurrency,
            (pair) => loadPairOrMarkFailed({ req, academicYear, pair, ...options })
        );
        const { classes, complete } = await addQuizMarks({ req, academicYear, classes: loaded });
        return {
            classes,
            classOptions,
            classId: chosen,
            complete: complete && classes.every((entry) => entry.status !== 'failed')
        };
    };

    const getSummary = async ({ req, academicYear, classId, refresh = false }) => {
        const year = resolveYear(academicYear, req.school);
        const cached = refresh ? null : cache.read(req, year, classId || '');
        if (cached) return cached;

        const { complete, ...loaded } = await loadClasses({ req, academicYear: year, classId });
        const summary = { academicYear: year, ...loaded };
        if (complete) cache.write(req, summary, classId || '');
        return summary;
    };

    /** `viewPeriod` empty means the school's default, and the answer names it. */
    const getClassLevels = async ({ req, academicYear, classId, viewPeriod = '', refresh = false }) => {
        const year = resolveYear(academicYear, req.school);
        const cached = refresh ? null : levelsCache.read(req, year, viewPeriod, classId || '');
        if (cached) return cached;

        const { complete, ...loaded } = await loadClasses({
            req, academicYear: year, classId, load: loadPairLevels, viewPeriod: viewPeriod || null
        });
        const period = viewPeriod || loaded.classes.find((entry) => entry.period)?.period || null;
        const summary = { academicYear: year, period, ...loaded };
        if (complete) levelsCache.write(req, summary, viewPeriod, classId || '');
        return summary;
    };

    return { getSummary, getClassLevels };
};

export const teacherSummaryService = createTeacherSummaryService();
