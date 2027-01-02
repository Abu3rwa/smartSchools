import {
    buildQueueCards,
    compareByNeed,
    hasStarted,
    indexCyclesByStandard,
    notYetPercent,
    savedPlanFor,
    studentsNeedingHelp,
    summaryCounts
} from '../../../academicExcellence/TeacherAcademicExcellencePage/utils/decisionQueue.js';
import {
    STEPS,
    canTakeQuiz,
    coveredIds,
    idsAt,
    needHelpAgain,
    outcomesOf,
    roundStage,
    studentsAt,
    waitingForQuiz
} from '../../../../../utils/supportSteps.js';
import { percentOf } from '../../../../../utils/classLevel.js';
import { oldResultDays } from '../../../../../utils/resultAge.js';
import { resolveAnswerOption } from '../../../academicExcellence/TeacherAcademicExcellencePage/utils/itemAnalysisView.js';

// Turns the teacher summary into what each dashboard card shows. Which standard
// needs a decision comes from the Academic Excellence queue rules, so the two
// screens always agree.

const DO_NEXT_LIMIT = 3;
const MANY_STANDARDS = 2;
const DAY = 24 * 60 * 60 * 1000;

const hasResults = (entry) => entry.status === 'ready';

const runningRounds = (entry) => entry.cycles.filter((cycle) => cycle.status === 'open' && hasStarted(cycle));

const standardLabel = (standard) => standard?.name || standard?.code || '';

const sameClass = (entry, row) => (
    entry.classId === String(row.class?._id || '') && entry.subjectId === String(row.subject?._id || '')
);

export const listClassFilters = (classes) => {
    const names = new Map(classes.map((entry) => [entry.classId, entry.className]));
    return [...names].map(([id, name]) => ({ id, name }));
};

export const filterByClass = (classes, classId) => (
    classId ? classes.filter((entry) => entry.classId === classId) : classes
);

/** Today's periods for the chosen class; every period when no class is chosen. */
export const rowsOfClass = (rows, classId) => (
    classId ? rows.filter((row) => String(row.class?._id || '') === classId) : rows
);

export const presentMissedQuestion = (question) => {
    if (!question?.text) return null;
    return {
        text: question.text,
        missed: question.missed,
        answered: question.answered,
        group: question.group,
        commonWrongAnswer: resolveAnswerOption(question, question.commonWrongOption).text
    };
};

const allCards = (entry) => buildQueueCards({
    standards: entry.standards,
    summaries: entry.standardSummaries,
    cyclesByStandard: indexCyclesByStandard(entry.cycles),
    cycles: entry.cycles
});

const decisionCards = (entry) => allCards(entry).filter((card) => card.lane === 'needs_decision');

const toDoNextItem = ({ entry, standard, summary, cycle }) => {
    const need = studentsNeedingHelp({ summary, cycles: entry.cycles, standardId: standard.id });
    const studentIds = [...need.again, ...need.uncovered];
    return {
        key: `${entry.classId}:${entry.subjectId}:${standard.id}`,
        entry,
        standardId: standard.id,
        title: standardLabel(standard),
        decision: summary.decision,
        plan: savedPlanFor(cycle),
        again: need.again.length,
        studentIds,
        notYet: studentIds.length,
        assessOthersFirst: summary.assessOthersFirst || null,
        oldDays: oldResultDays(summary.lastResultAt),
        assessed: summaryCounts(summary).assessed,
        percent: notYetPercent(summary),
        question: presentMissedQuestion(summary.missedQuestion)
    };
};

/** The standards that most need a response, across the given classes. */
export const selectDoNext = (classes, limit = DO_NEXT_LIMIT) => classes
    .filter(hasResults)
    .flatMap((entry) => decisionCards(entry).map((card) => ({ ...card, entry })))
    .sort(compareByNeed)
    .slice(0, limit)
    .map(toDoNextItem);

/** Students not yet there on several standards first, with the standards they miss. */
const rankNotYetStudents = (entry, summaries = entry.standardSummaries) => {
    const standardsByStudent = new Map();
    for (const summary of summaries) {
        for (const studentId of summary.notYetStudentIds) {
            if (!standardsByStudent.has(studentId)) standardsByStudent.set(studentId, []);
            standardsByStudent.get(studentId).push(summary.standardId);
        }
    }
    const names = new Map(entry.students.map((student) => [student.id, student.name]));
    return [...standardsByStudent]
        .map(([studentId, standardIds]) => ({ studentId, name: names.get(studentId), standardIds }))
        .sort((a, b) => b.standardIds.length - a.standardIds.length || a.name.localeCompare(b.name));
};

// One standard is enough to be listed; students behind on more come first. A
// student who is getting help on one skill waits here until that is done.
const studentsToSupport = (entry) => {
    const supported = new Set(runningRounds(entry).flatMap(coveredIds));
    return rankNotYetStudents(entry)
        .filter((student) => !supported.has(student.studentId))
        .map((student) => ({
            kind: 'support',
            entry,
            studentId: student.studentId,
            standardId: student.standardIds[0],
            count: student.standardIds.length
        }));
};

const inRounds = (kind, pick, roundsOf = runningRounds) => (entry) => roundsOf(entry).flatMap((cycle) => (
    pick(cycle).map(({ studentId, quiz = null }) => ({
        kind, entry, studentId, standardId: cycle.standardId, cycleId: cycle.id, quiz
    }))
));

// A reminder helps from the day before the work is due. Without a due date,
// students get a day to start.
const isTimeToRemind = ({ dueAt = null, sentAt }, now) => {
    const remindFrom = dueAt ? new Date(dueAt).getTime() - DAY : new Date(sentAt).getTime() + DAY;
    return !(now < remindFrom);
};

const latePractice = (cycle, now = Date.now()) => studentsAt(cycle, STEPS.PRACTICE_SENT).filter((student) => (
    isTimeToRemind({ dueAt: cycle.practiceDueAt, sentAt: student.waiting?.sentAt || cycle.createdAt }, now)
    && !cycle.remindedStudentIds.includes(student.studentId)
));

const lateQuiz = (cycle, now = Date.now()) => studentsAt(cycle, STEPS.QUIZ_SENT).filter((student) => (
    isTimeToRemind({ sentAt: student.waiting?.sentAt || cycle.createdAt }, now)
    && !cycle.quizRemindedStudentIds?.includes(student.studentId)
));

// A round closes by itself when everyone passed, so praise is also offered for
// one that closed in the last two weeks.
const PRAISE_DAYS = 14;
const roundsToPraise = (entry) => entry.cycles.filter((cycle) => (
    cycle.closedReason === 'passed' || (cycle.status === 'open' && hasStarted(cycle))
));
const deservesPraise = (cycle, now = Date.now()) => {
    const done = cycle.status === 'open'
        ? studentsAt(cycle, STEPS.DONE)
        : (cycle.completed || []).filter(({ at }) => now - new Date(at).getTime() < PRAISE_DAYS * DAY);
    return done.filter((student) => !cycle.praisedStudentIds.includes(student.studentId));
};

// The kinds of line in the list, the most urgent first. A student has one line:
// the most urgent of theirs.
const CHECK_IN_SOURCES = [
    inRounds('help_again', (cycle) => studentsAt(cycle, STEPS.QUIZ_NOT_PASSED)),
    inRounds('more_help', (cycle) => studentsAt(cycle, STEPS.NOT_READY)),
    inRounds('report_quiz', waitingForQuiz),
    inRounds('mark', (cycle) => studentsAt(cycle, STEPS.WAITING_FOR_MARKING)),
    studentsToSupport,
    inRounds('remind', (cycle) => latePractice(cycle)),
    inRounds('remind_quiz', (cycle) => lateQuiz(cycle)),
    inRounds('praise', (cycle) => deservesPraise(cycle), roundsToPraise)
];

// One of each kind in turn, so good news and reminders are not buried under a
// long list of students who need support.
const interleave = (lists) => {
    const longest = Math.max(0, ...lists.map((list) => list.length));
    return Array.from({ length: longest }, (_, index) => lists.map((list) => list[index]))
        .flat()
        .filter(Boolean);
};

/** Students to talk to, one line per student and class, each with a reason and one next step. */
export const selectCheckIns = (classes) => {
    const ready = classes.filter(hasResults);
    const seen = new Set();
    const isNew = (item) => {
        if (!item.name || seen.has(item.key)) return false;
        seen.add(item.key);
        return true;
    };
    return interleave(CHECK_IN_SOURCES.map((source) => ready.flatMap(source)
        .sort((a, b) => (b.count || 0) - (a.count || 0))
        .map((item) => ({
            ...item,
            key: `${item.entry.classId}:${item.entry.subjectId}:${item.studentId}`,
            name: item.entry.students.find((student) => student.id === item.studentId)?.name
        }))
        .filter(isNew)));
};

/**
 * Students who need this standard now, are in no round for it, and could join
 * this one. They join through its practice; help in person is for one student.
 */
const couldJoin = (entry, cycle) => (cycle.actionTypes.includes('practice') ? studentsNeedingHelp({
    summary: entry.standardSummaries.find((summary) => summary.standardId === cycle.standardId),
    cycles: entry.cycles,
    standardId: cycle.standardId
}).uncovered.filter((studentId) => !cycle.studentIds.includes(studentId)) : []);

const presentRound = (entry, cycle) => ({
    id: cycle.id,
    entry,
    standardId: cycle.standardId,
    title: standardLabel(entry.standards.find((standard) => standard.id === cycle.standardId)),
    before: cycle.baselineNotYet,
    now: cycle.outcomes ? cycle.outcomes.students.filter((student) => student.level === 'not_yet').length : null
});

/** Open support rounds, plus how many of the students who got help are Done. */
export const summarizeSupport = (classes) => {
    const ready = classes.filter(hasResults);
    const rounds = ready.flatMap((entry) => runningRounds(entry).map((cycle) => ({
        ...presentRound(entry, cycle),
        status: roundStage(cycle),
        uncovered: couldJoin(entry, cycle)
    })));
    const running = ready.flatMap(runningRounds).filter((cycle) => cycle.outcomes);
    const passed = ready.flatMap((entry) => entry.cycles).filter((cycle) => cycle.closedReason === 'passed');
    const passedCount = passed.reduce((sum, cycle) => sum + cycle.studentIds.length, 0);
    return {
        rounds,
        supported: passedCount + running.reduce((sum, cycle) => sum + outcomesOf(cycle).length, 0),
        met: passedCount + running.reduce((sum, cycle) => sum + idsAt(cycle, STEPS.DONE).length, 0)
    };
};

/** How many students need help a running round is not giving them yet, each counted once. */
export const countUncovered = (rounds) => new Set(rounds.flatMap((round) => round.uncovered)).size;

const CLOSED_AS = { passed: 'passed', ended_by_teacher: 'ended_by_teacher' };

const studentsOfRound = (entry, cycle) => {
    const outcomes = new Map(outcomesOf(cycle).map((student) => [student.studentId, student]));
    const completed = new Map((cycle.completed || []).map((student) => [student.studentId, student]));
    return cycle.studentIds.map((studentId) => {
        const done = completed.get(studentId);
        const { step = done ? STEPS.DONE : null, quiz = done || null } = outcomes.get(studentId) || {};
        return {
            studentId,
            name: entry.students.find((student) => student.id === studentId)?.name || '',
            step,
            percent: quiz?.percent ?? null
        };
    });
};

/** Every round where help was given, open ones first, with where each student is now. */
export const selectRounds = (classes) => classes.filter(hasResults)
    .flatMap((entry) => entry.cycles
        // A round that lost all its students to a newer one has nothing to show.
        .filter((cycle) => cycle.status !== 'undone' && hasStarted(cycle) && cycle.studentIds.length > 0)
        .map((cycle) => {
            const open = cycle.status === 'open';
            return {
                ...presentRound(entry, cycle),
                open,
                canUndo: Boolean(cycle.canUndo),
                canClose: open && Boolean(cycle.outcomes?.readyToClose),
                status: open ? roundStage(cycle) : CLOSED_AS[cycle.closedReason] || 'closed',
                createdAt: cycle.createdAt,
                uncovered: open ? couldJoin(entry, cycle) : [],
                students: studentsOfRound(entry, cycle)
            };
        }))
    .sort((a, b) => Number(b.open) - Number(a.open) || String(b.createdAt).localeCompare(String(a.createdAt)));

/** One student's own place on a skill, from the rounds that are helping them. */
const supportOn = (entry, standardId, studentId) => runningRounds(entry)
    .filter((cycle) => cycle.standardId === standardId)
    .flatMap((cycle) => outcomesOf(cycle).map((student) => ({ ...student, roundId: cycle.id })))
    .find((student) => student.studentId === studentId && student.step && student.step !== STEPS.DONE) || null;

/** Everything one student is not yet there on in this class; standards without help first. */
export const studentNeeds = (entry, studentId) => allCards(entry)
    .map((card) => ({ ...card, support: supportOn(entry, card.standard.id, studentId) }))
    .filter(({ summary, support }) => support || summary.notYetStudentIds.includes(studentId))
    .sort(compareByNeed)
    .map(({ standard, support }) => {
        const again = support ? needHelpAgain({ outcomes: { students: [support] } }).length > 0 : false;
        return {
            standardId: standard.id,
            title: standardLabel(standard),
            step: support?.step || null,
            percent: support?.quiz?.percent ?? null,
            note: support?.lastInPerson?.note || '',
            roundId: support?.roundId || '',
            again,
            inSupport: Boolean(support) && !again
        };
    })
    // The skill where help was not enough comes first, then the one most of the class needs.
    .sort((a, b) => Number(a.inSupport) - Number(b.inSupport) || Number(b.again) - Number(a.again));

const DASHBOARD_PATH = '/portal';

const targetFor = ({ entry, academicYear, standardId = '', title = '', studentIds }) => ({
    scope: {
        classId: entry.classId,
        subjectId: entry.subjectId,
        unitKey: entry.unitKey,
        academicYear,
        ...(standardId ? { standardId } : {})
    },
    title,
    className: entry.className,
    subjectName: entry.subjectName,
    classSize: entry.students.length,
    returnTo: DASHBOARD_PATH,
    students: entry.students.filter((student) => studentIds.includes(student.id))
});

/** What the response windows need to know about a "Do next" standard. */
export const respondTarget = (item, academicYear) => ({
    ...targetFor({ ...item, academicYear }),
    decision: item.decision,
    assessOthersFirst: item.assessOthersFirst
});

/** The one-student window: every standard this student is not there yet on. `standardId` is the one to start with. */
export const studentTarget = ({ entry, studentId, standardId = '' }, academicYear) => {
    const target = targetFor({ entry, academicYear, studentIds: [studentId] });
    return { ...target, student: target.students[0], needs: studentNeeds(entry, studentId), startWith: standardId };
};

/** The report quiz for a round: everyone who may take it now, with the ready ones ticked. */
export const quizTarget = ({ entry, cycleId }, academicYear) => {
    const cycle = entry.cycles.find((candidate) => candidate.id === cycleId);
    const standard = entry.standards.find((candidate) => candidate.id === cycle.standardId);
    const ready = waitingForQuiz(cycle).map((student) => String(student.studentId));
    const target = targetFor({
        entry, academicYear, standardId: cycle.standardId, title: standardLabel(standard),
        studentIds: canTakeQuiz(cycle).map((student) => student.studentId)
    });
    return {
        ...target,
        students: target.students.map((student) => ({ ...student, ticked: ready.includes(student.id) })),
        roundId: cycle.id
    };
};

const NO_LEVELS = { beginning: 0, developing: 0, meets: 0, exceeds: 0 };

/** Report card levels of a class: one per student and standard that a quiz has scored. */
export const classLevels = (entry) => {
    const levels = { ...NO_LEVELS, ...entry.report?.levels };
    const scored = entry.report?.scored || 0;
    return { levels, scored, therePercent: percentOf(levels.meets + levels.exceeds, scored) };
};

/**
 * The classes by what the "Class level" card can say about them. Each class and
 * subject keeps its own numbers; nothing here adds or averages across them.
 */
export const splitClassLevels = (classes) => {
    const split = { withLevels: [], withoutResults: [], failed: [] };
    for (const entry of classes) {
        const numbers = classLevels(entry);
        if (entry.status === 'failed') split.failed.push(entry);
        else if (numbers.scored > 0) split.withLevels.push({ entry, ...numbers });
        else split.withoutResults.push(entry);
    }
    return split;
};

/** Standards with the smallest share of Meets and Exceeds first; of equals, the one with more levels. */
export const lowestStandards = (standards = []) => standards
    .map(({ id, code, name, levels, scored }) => {
        const there = levels.meets + levels.exceeds;
        return { id, code, name, there, scored, percent: percentOf(there, scored) };
    })
    .sort((a, b) => a.there / a.scored - b.there / b.scored || b.scored - a.scored || a.code.localeCompare(b.code));

/** What helps the teacher walk into this timetable period prepared; null when it is not their class in Academic Excellence. */
export const prepareNextClass = (classes, row) => {
    const entry = row ? classes.find((candidate) => sameClass(candidate, row)) : null;
    if (!entry) return null;
    if (!hasResults(entry)) return { entry, students: [], question: null, reminders: [], group: null };

    const ranked = rankNotYetStudents(entry);
    const several = ranked.filter((student) => student.standardIds.length >= MANY_STANDARDS);
    const [topCard] = decisionCards(entry).sort(compareByNeed);
    const practiceRounds = runningRounds(entry).filter((cycle) => (
        cycle.outcomes && cycle.actionTypes.includes('practice')
    ));

    return {
        entry,
        students: several.length > 0 ? several : ranked,
        onSeveralStandards: several.length > 0,
        question: presentMissedQuestion(topCard?.summary.missedQuestion),
        practice: practiceRounds.length > 0 ? {
            given: practiceRounds.reduce((sum, cycle) => sum + cycle.outcomes.counts.supported, 0),
            waiting: practiceRounds.reduce((sum, cycle) => sum + cycle.outcomes.counts.practiceNotDone, 0)
        } : null,
        reminders: practiceRounds
            .map((cycle) => ({ cycleId: cycle.id, studentIds: latePractice(cycle).map((student) => student.studentId) }))
            .filter((reminder) => reminder.studentIds.length > 0),
        group: topCard && entry.unitKey ? {
            standard: topCard.standard,
            studentIds: topCard.summary.notYetStudentIds
        } : null
    };
};

export const academicExcellenceLink = ({ entry, standardId, studentId, period, view }) => {
    const params = new URLSearchParams({ classId: entry.classId, subjectId: entry.subjectId });
    if (entry.unitKey) params.set('unitKey', entry.unitKey);
    if (standardId) params.set('standardId', standardId);
    if (studentId) params.set('studentId', studentId);
    if (period) params.set('period', period);
    if (view) params.set('view', view);
    return `/portal/teacher-academic-excellence?${params}`;
};
