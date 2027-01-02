// Where a supported student is, in one place for the dashboard, "All rounds" and
// Academic Excellence. The server works out the step (supportOutcome.js); this
// only says what it means on screen.

export const STEPS = Object.freeze({
    HELPED: 'helped',
    NOT_READY: 'not_ready',
    PRACTICE_SENT: 'practice_sent',
    READY_FOR_QUIZ: 'ready_for_quiz',
    QUIZ_SENT: 'quiz_sent',
    WAITING_FOR_MARKING: 'waiting_for_marking',
    QUIZ_NOT_PASSED: 'quiz_not_passed',
    DONE: 'done'
});

export const outcomesOf = (cycle) => cycle?.outcomes?.students || [];

export const studentsAt = (cycle, ...steps) => outcomesOf(cycle).filter((student) => steps.includes(student.step));

export const idsAt = (cycle, ...steps) => studentsAt(cycle, ...steps).map((student) => String(student.studentId));

/** Help was given and it was not enough: the student is back on the teacher's list. */
export const needHelpAgain = (cycle) => studentsAt(cycle, STEPS.QUIZ_NOT_PASSED, STEPS.NOT_READY);

/**
 * Students a running round is helping now. Someone who is Done, or who joined
 * and got no help yet, is not covered by it. Without outcomes, everyone counts
 * as covered, so nobody is listed by mistake.
 */
export const coveredIds = (cycle) => (cycle?.outcomes
    ? outcomesOf(cycle).filter((student) => student.step && student.step !== STEPS.DONE).map((student) => String(student.studentId))
    : (cycle?.studentIds || []).map(String));

const HAS_QUIZ_OPEN = [STEPS.QUIZ_SENT, STEPS.WAITING_FOR_MARKING, STEPS.DONE];

/** Who may get a report quiz now: they had help, and have no quiz still open. */
export const canTakeQuiz = (cycle) => outcomesOf(cycle).filter((student) => (
    student.hadHelp && !HAS_QUIZ_OPEN.includes(student.step)
));

// A lesson leaves a student at `helped`: there is nothing else to do before the quiz.
const NEXT_IS_QUIZ = [STEPS.READY_FOR_QUIZ, STEPS.HELPED];

/** The students the report quiz is offered for, and ticked for. */
export const waitingForQuiz = (cycle) => canTakeQuiz(cycle).filter((student) => NEXT_IS_QUIZ.includes(student.step));

const POINTS = ['helped', 'quiz', 'done'];
const STATES_BY_STEP = {
    helped: ['done', 'next', 'next'],
    not_ready: ['now', 'next', 'next'],
    practice_sent: ['now', 'next', 'next'],
    ready_for_quiz: ['done', 'next', 'next'],
    quiz_sent: ['done', 'now', 'next'],
    waiting_for_marking: ['done', 'now', 'next'],
    quiz_not_passed: ['done', 'missed', 'next'],
    done: ['done', 'done', 'done']
};

/** The small line "Helped, Quiz, Done": each point is done, now, missed or still to come. */
export const progressLine = (step) => {
    const states = STATES_BY_STEP[step] || ['next', 'next', 'next'];
    return POINTS.map((point, index) => ({ point, state: states[index] }));
};

/** The whole round in one word, led by what the teacher can do next. */
export const roundStage = (cycle) => {
    if (!cycle?.outcomes) return 'unknown';
    if (cycle.outcomes.readyToClose) return 'ready_to_close';
    const has = (...steps) => studentsAt(cycle, ...steps).length > 0;
    if (has(STEPS.WAITING_FOR_MARKING)) return 'marking';
    if (has(STEPS.READY_FOR_QUIZ)) return 'ready_for_quiz';
    if (has(STEPS.QUIZ_NOT_PASSED, STEPS.NOT_READY)) return 'more_help';
    if (has(STEPS.PRACTICE_SENT)) return 'practice_sent';
    if (has(STEPS.QUIZ_SENT)) return 'quiz_open';
    return 'started';
};

/** Where a round's teacher marks answers: the results of that quiz. */
export const markingLink = (quiz) => `/portal/standards/assign?results=${encodeURIComponent(quiz?.sourceId || '')}`;
