/**
 * Where one supported student is, and when their support is Done. Pure: the
 * caller supplies the round, its students' cells and the evidence rows, so the
 * same rule serves the lists, the settling after a quiz and the tests.
 */

import { IN_PERSON_ACTION } from '../../../constants/curriculumLoop.js';
import { countsForReport, isMeetsLevel, reportedLevelFor } from './standardLevelPolicy.js';

export const SUPPORT_OUTCOMES = Object.freeze({
    MET_AFTER_SUPPORT: 'met_after_support',
    STILL_NOT_YET: 'still_not_yet',
    PRACTICE_NOT_DONE: 'practice_not_done',
    NO_NEW_EVIDENCE: 'no_new_evidence'
});

// In the order a student goes through them. No step means no help yet.
export const SUPPORT_STEPS = Object.freeze({
    HELPED: 'helped',
    NOT_READY: 'not_ready',
    PRACTICE_SENT: 'practice_sent',
    READY_FOR_QUIZ: 'ready_for_quiz',
    QUIZ_SENT: 'quiz_sent',
    WAITING_FOR_MARKING: 'waiting_for_marking',
    QUIZ_NOT_PASSED: 'quiz_not_passed',
    DONE: 'done'
});

const LESSON_ACTIONS = new Set(['reteach_lesson', 'live_lesson']);

const toId = (value) => (value ? String(value) : '');

const dateValue = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};

const listOf = (value) => (Array.isArray(value) ? value : []);

const sourceKeyOf = ({ sourceType, sourceId }) => `${sourceType || ''}:${toId(sourceId)}`;

/** When help started for this student: their own date when they joined later. */
export const supportStartFor = (cycle, studentId) => {
    const joined = listOf(cycle?.baseline?.students).findLast((entry) => toId(entry?.student) === toId(studentId));
    return dateValue(joined?.startedAt) || dateValue(cycle?.baseline?.at) || dateValue(cycle?.createdAt);
};

/* ---------- report-level results ---------- */

// Practice and a live lesson are help, never proof, whatever they count for.
const canFinishSupport = (row) => countsForReport(row)
    && row.sourceType !== 'standards_practice'
    && row.sourceType !== 'live_lesson';

const rowsOf = (evidenceRows, studentId, standardId) => listOf(evidenceRows).filter((row) => (
    toId(row?.studentId) === toId(studentId) && (!standardId || toId(row?.standardId) === toId(standardId))
));

/**
 * This student's results since support started that count on the report card,
 * newest first, each with the level of that one result alone. A result with
 * unmarked answers is `awaiting`: neither a pass nor a fail.
 */
export const reportResultsFor = ({ evidenceRows, studentId, standardId, startedAt, policy = {} }) => {
    const start = dateValue(startedAt);
    if (!start) return [];

    // One assessment can give several rows for a skill; they are one result.
    const groups = new Map();
    for (const row of rowsOf(evidenceRows, studentId, standardId)) {
        const at = dateValue(row.date);
        if (!at || at <= start || !canFinishSupport(row)) continue;
        const key = sourceKeyOf(row);
        const group = groups.get(key) || { rows: [], at };
        group.rows.push({ ...row, occasionDate: key });
        if (at > group.at) group.at = at;
        groups.set(key, group);
    }

    return [...groups.values()]
        .map(({ rows, at }) => {
            const [{ sourceType, sourceId }] = rows;
            const awaiting = rows.some((row) => row.awaitingMarking === true);
            const { level, basis } = reportedLevelFor({ evidenceRows: rows, policy });
            return {
                sourceType,
                sourceId: toId(sourceId),
                at,
                awaiting,
                // A teacher's 0-4 score is a judgement, so it has no percent.
                percent: awaiting || sourceType === 'teacher_check' ? null : basis?.percent ?? null,
                level: awaiting ? null : level,
                met: !awaiting && isMeetsLevel(level, policy)
            };
        })
        .filter((result) => result.awaiting || result.level !== null)
        .sort((a, b) => b.at - a.at);
};

const toCompleted = (studentId, { at, sourceType, sourceId, percent, level }) => ({
    student: studentId, at, sourceType, sourceId, percent, level
});

const completedFor = (cycle, studentId) => (
    listOf(cycle?.completed).find((entry) => toId(entry?.student) === toId(studentId)) || null
);

export const doneStudentIds = (cycle) => new Set(listOf(cycle?.completed).map((entry) => toId(entry?.student)));

/**
 * What has to change on a round now that results changed: students who are newly
 * Done, and Done students whose own result no longer passes. A newer weak result
 * never undoes a Done student; only a change to the result that finished them does.
 */
export const doneChanges = ({ cycle, evidenceRows, policy }) => {
    const standardId = toId(cycle.standard);
    const studentIds = [...new Set([...listOf(cycle.students).map(toId), ...doneStudentIds(cycle)])];
    const added = [];
    const removed = [];
    for (const studentId of studentIds) {
        const recorded = completedFor(cycle, studentId);
        const results = reportResultsFor({
            evidenceRows, studentId, standardId, startedAt: supportStartFor(cycle, studentId), policy
        });
        if (recorded) {
            const key = sourceKeyOf(recorded);
            const same = results.find((result) => sourceKeyOf(result) === key);
            // A result that cannot be found any more says nothing about the mark.
            const isGone = !rowsOf(evidenceRows, studentId, standardId).some((row) => sourceKeyOf(row) === key);
            if (same?.met || isGone) continue;
            removed.push(studentId);
        }
        if (results[0]?.met) added.push(toCompleted(studentId, results[0]));
    }
    return { added, removed };
};

/* ---------- the step of each student ---------- */

const isForStudent = (action, studentId) => {
    if (action.type === IN_PERSON_ACTION) return toId(action.student) === studentId;
    const named = listOf(action.students).map(toId);
    return named.length === 0 || named.includes(studentId);
};

const doneAt = (map, refId, studentId) => map?.get(`${toId(refId)}:${studentId}`) || null;

/**
 * Reads a round's progress for one student. `items` holds the sent practices and
 * quizzes that are still open to students; without it every item counts as open.
 */
const itemState = (action, studentId, { items }) => {
    if (!items) return { isOpen: true, unlockAfter: null };
    const item = items.get(toId(action.refId));
    if (!item) return { isOpen: false, unlockAfter: null };
    const named = listOf(item.students).map(toId);
    return {
        isOpen: named.length === 0 || named.includes(studentId),
        unlockAfter: toId(item.supportLink?.unlockAfter) || null
    };
};

// Each piece of help this student got, with when it counted.
const helpEvents = ({ actions, studentId, startedAt, progress }) => actions.flatMap((action) => {
    const at = dateValue(action.createdAt) || startedAt;
    if (action.type === IN_PERSON_ACTION) return [{ kind: action.result, at, note: action.note || '' }];
    if (LESSON_ACTIONS.has(action.type)) {
        // A lesson from before this student joined was not for them.
        return startedAt && at < startedAt ? [] : [{ kind: 'lesson', at }];
    }
    if (action.type !== 'practice') return [];
    const finished = doneAt(progress.completedSessions, action.refId, studentId);
    if (finished) return [{ kind: 'practice_done', at: finished === true ? at : dateValue(finished) || at }];
    return itemState(action, studentId, progress).isOpen
        ? [{ kind: 'practice', at, itemId: toId(action.refId) }]
        : [];
});

const GOOD_HELP = new Set(['got_it', 'practice_done', 'lesson']);

const STEP_BY_HELP = {
    got_it: SUPPORT_STEPS.READY_FOR_QUIZ,
    practice_done: SUPPORT_STEPS.READY_FOR_QUIZ,
    not_yet: SUPPORT_STEPS.NOT_READY,
    practice: SUPPORT_STEPS.PRACTICE_SENT,
    lesson: SUPPORT_STEPS.HELPED
};

const newestOf = (events) => events.reduce((newest, event) => (
    !newest || (event.at?.getTime() || 0) >= (newest.at?.getTime() || 0) ? event : newest
), null);

// What a finished practice or Got it says is not undone by a lesson planned later.
const newestHelp = (events) => newestOf(events.filter((event) => event.kind !== 'lesson')) || newestOf(events);

const findOpenQuiz = ({ actions, studentId, progress }) => actions
    .filter((action) => action.type === 'recheck' && !doneAt(progress.submittedEntries, action.refId, studentId))
    .map((action) => ({ action, ...itemState(action, studentId, progress) }))
    .findLast(({ isOpen, unlockAfter }) => (
        isOpen && (!unlockAfter || doneAt(progress.completedSessions, unlockAfter, studentId))
    ))?.action || null;

const quizOf = (result) => (result ? {
    sourceType: result.sourceType,
    sourceId: toId(result.sourceId),
    at: result.at,
    percent: result.percent ?? null,
    level: result.level ?? null
} : null);

/**
 * One student's step in a round, with the quiz behind it. `hadHelp` says whether
 * they may take a report quiz, and `waiting` is the item they still have to do.
 */
export const studentStep = ({ cycle, studentId, evidenceRows, policy, progress = {} }) => {
    const startedAt = supportStartFor(cycle, studentId);
    const actions = listOf(cycle.actions).filter((action) => isForStudent(action, studentId));
    const events = helpEvents({ actions, studentId, startedAt, progress });
    const latestInPerson = newestOf(events.filter((event) => event.note !== undefined));
    const base = {
        waiting: null,
        hadHelp: events.some((event) => GOOD_HELP.has(event.kind)),
        lastInPerson: latestInPerson && { result: latestInPerson.kind, note: latestInPerson.note, at: latestInPerson.at }
    };

    const recorded = completedFor(cycle, studentId);
    if (recorded) return { ...base, step: SUPPORT_STEPS.DONE, quiz: quizOf(recorded) };

    const [newest] = reportResultsFor({
        evidenceRows, studentId, standardId: toId(cycle.standard), startedAt, policy
    });
    const quiz = quizOf(newest);
    if (newest?.met) return { ...base, step: SUPPORT_STEPS.DONE, quiz };
    if (newest?.awaiting) return { ...base, step: SUPPORT_STEPS.WAITING_FOR_MARKING, quiz };

    const openQuiz = findOpenQuiz({ actions, studentId, progress });
    if (openQuiz) {
        const waiting = { itemId: toId(openQuiz.refId), sentAt: openQuiz.createdAt || null };
        return { ...base, waiting, step: SUPPORT_STEPS.QUIZ_SENT, quiz };
    }

    // After a quiz that was not passed, only help given since then counts.
    const help = newestHelp(newest ? events.filter((event) => event.at > newest.at) : events);
    if (!help) return { ...base, step: newest ? SUPPORT_STEPS.QUIZ_NOT_PASSED : null, quiz };
    return {
        ...base,
        ...(help.kind === 'practice' ? { waiting: { itemId: help.itemId, sentAt: help.at } } : {}),
        step: STEP_BY_HELP[help.kind],
        quiz
    };
};

/* ---------- the outcomes other screens read ---------- */

/**
 * Priority order matters: evidence recorded after the cycle started decides
 * the outcome. With no new evidence, an unfinished practice is reported
 * before "no new answers", because the student still owes that step.
 */
export const studentSupportOutcome = ({
    level,
    newEvidenceCount,
    practiceRequired = false,
    practiceDone = false,
    step = null
}) => {
    if (step === SUPPORT_STEPS.DONE) return SUPPORT_OUTCOMES.MET_AFTER_SUPPORT;
    if (step === SUPPORT_STEPS.QUIZ_NOT_PASSED) return SUPPORT_OUTCOMES.STILL_NOT_YET;
    if (step === SUPPORT_STEPS.WAITING_FOR_MARKING) return SUPPORT_OUTCOMES.NO_NEW_EVIDENCE;
    if (Number(newEvidenceCount) > 0) {
        return level === 'met'
            ? SUPPORT_OUTCOMES.MET_AFTER_SUPPORT
            : SUPPORT_OUTCOMES.STILL_NOT_YET;
    }
    if (practiceRequired && !practiceDone) {
        return SUPPORT_OUTCOMES.PRACTICE_NOT_DONE;
    }
    return SUPPORT_OUTCOMES.NO_NEW_EVIDENCE;
};

const countOutcomes = (students) => {
    const tally = (outcome) => students.filter((student) => student.outcome === outcome).length;
    return {
        supported: students.length,
        done: students.filter((student) => student.step === SUPPORT_STEPS.DONE).length,
        metAfterSupport: tally(SUPPORT_OUTCOMES.MET_AFTER_SUPPORT),
        stillNotYet: tally(SUPPORT_OUTCOMES.STILL_NOT_YET),
        practiceNotDone: tally(SUPPORT_OUTCOMES.PRACTICE_NOT_DONE),
        noNewEvidence: tally(SUPPORT_OUTCOMES.NO_NEW_EVIDENCE)
    };
};

const cellFor = (cells, studentId, standardId) => (Array.isArray(cells) ? cells : [])
    .find((cell) => (
        toId(cell?.studentId) === studentId
        && (!standardId || toId(cell?.standardId) === standardId)
    ));

// Practice is the corrective step, not proof: answers from a practice set
// never count as new evidence for the outcome (only a re-check or another
// real assessment does).
const isPracticeRow = (row, practiceAssignmentIds) => (
    row?.sourceType === 'standards_practice'
    || practiceAssignmentIds.has(toId(row?.sourceId))
);

const countNewEvidence = (evidenceRows, studentId, standardId, startedAt, practiceAssignmentIds = new Set()) => (
    rowsOf(evidenceRows, studentId, standardId)
).filter((row) => {
    if (isPracticeRow(row, practiceAssignmentIds)) return false;
    const at = dateValue(row?.date);
    // Without a recorded start time there is no honest "after"; such rows
    // never count as improvement.
    return Boolean(at && startedAt && at > startedAt);
}).length;

/**
 * `progress` holds the finished practices and handed-in quizzes, keyed
 * "itemId:studentId", and the items that are still open to students.
 */
export const buildCycleOutcomes = ({
    cycle = {},
    cells = [],
    evidenceRows = [],
    policy = {},
    practiceRequired = false,
    practiceDoneStudentIds = new Set(),
    recheckSubmittedStudentIds = new Set(),
    progress = {}
} = {}) => {
    const standardId = toId(cycle.standard);
    const studentIds = listOf(cycle.students).map(toId);
    const practiceAssignmentIds = new Set(listOf(cycle.actions)
        .filter((action) => action?.type === 'practice')
        .map((action) => toId(action.refId))
        .filter(Boolean));

    const students = studentIds.map((studentId) => {
        const cell = cellFor(cells, studentId, standardId);
        const level = cell?.level || 'no_evidence';
        const newEvidenceCount = countNewEvidence(
            evidenceRows, studentId, standardId, supportStartFor(cycle, studentId), practiceAssignmentIds
        );
        const { step, quiz, waiting, hadHelp, lastInPerson } = studentStep({
            cycle, studentId, evidenceRows, policy, progress
        });
        const outcome = studentSupportOutcome({
            level,
            newEvidenceCount,
            practiceRequired,
            practiceDone: practiceDoneStudentIds.has(studentId),
            step
        });
        return {
            studentId,
            level,
            newEvidenceCount,
            outcome,
            recheckSubmitted: recheckSubmittedStudentIds.has(studentId),
            step,
            quiz,
            waiting,
            hadHelp,
            lastInPerson
        };
    });

    // A round closes by itself once every student is Done. This is true only for
    // one that was not settled yet, such as a round from before that rule.
    const readyToClose = cycle.status === 'open'
        && students.length > 0
        && students.every((student) => student.step === SUPPORT_STEPS.DONE);

    return {
        students,
        counts: countOutcomes(students),
        readyToClose
    };
};

/**
 * The date each student passed each skill after support, keyed
 * "studentId:standardId". Work from before that day no longer says they need help.
 * `rowsFor` gives a student's evidence on a skill, and `canUse` can leave a pass out.
 */
export const passDates = ({ cycles, rowsFor, policy, canUse = () => true }) => {
    const passed = new Map();
    const keep = (studentId, standardId, result) => {
        const key = `${studentId}:${standardId}`;
        const date = dateValue(result.at);
        if (date && canUse(result, { studentId, standardId }) && !(passed.get(key) >= date)) passed.set(key, date);
    };
    for (const cycle of listOf(cycles)) {
        const standardId = toId(cycle.standard);
        for (const entry of listOf(cycle.completed)) keep(toId(entry.student), standardId, entry);
        if (cycle.status !== 'open') continue;
        const done = doneStudentIds(cycle);
        for (const studentId of listOf(cycle.students).map(toId)) {
            if (done.has(studentId)) continue;
            const [newest] = reportResultsFor({
                evidenceRows: rowsFor(studentId, standardId),
                studentId,
                standardId,
                startedAt: supportStartFor(cycle, studentId),
                policy
            });
            if (newest?.met) keep(studentId, standardId, newest);
        }
    }
    return passed;
};
