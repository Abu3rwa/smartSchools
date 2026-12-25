import PracticeAttempt from '../models/PracticeAttempt.js';
import PracticeSession from '../models/PracticeSession.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import { uniqueQuestions, wasAskedIn } from '../utils/questionIdentity.js';
import { findQuestionProblem, withoutCode } from '../utils/questionQuality.js';

/**
 * What a student still has to do in one assignment. The practice screen and the
 * dashboard both read it, so "Question 1 of N" and the progress line agree.
 */

const CONSUMED_STATUSES = ['answered', 'pending_review'];
const IDENTITY_FIELDS = 'questionText questionType options matchingPairs orderingItems blanks correctAnswer';
const ATTEMPT_FIELDS = `assignment questionId isCorrect status passageSnapshot.text ${IDENTITY_FIELDS}`;
const POOL_FIELDS = ['assignment', ...`_id instruction explanation passageText ${IDENTITY_FIELDS}`.split(' ').map((field) => `questions.${field}`)].join(' ');

const toId = (value) => String(value?._id || value || '');
const startedAt = (session) => new Date(session.createdAt || session.startedAt || 0).getTime();

const groupByAssignment = (rows) => {
    const groups = new Map();
    for (const row of rows) {
        const key = toId(row.assignment);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    }
    return groups;
};

/** The questions of a practice pool that are worth asking, each one once. */
export const usablePracticeQuestions = (questions, { standardCode = '' } = {}) => (
    uniqueQuestions(questions).filter((question) => !findQuestionProblem(question, { standardCode }))
);

export const buildPracticePlan = ({ questions, attempts = [], questionLimit = null, standardCode = '' }) => {
    const usable = usablePracticeQuestions(questions, { standardCode });
    const unseen = usable.filter((question) => !attempts.some((attempt) => wasAskedIn(question, attempt)));
    const answered = attempts.length;
    const available = answered + unseen.length;
    const limit = Number(questionLimit) > 0 ? Number(questionLimit) : available;
    const length = Math.min(limit, available);
    return {
        hasUsable: usable.length > 0,
        nextQuestion: unseen[0] || null,
        answered,
        correct: attempts.filter((attempt) => attempt.isCorrect).length,
        length,
        remaining: Math.max(0, length - answered)
    };
};

/**
 * An assessment keeps every stored question in its order, because leaving one
 * out would change scores. Each answer uses up one question; null means the
 * student has seen them all.
 */
export const nextAssessmentQuestion = ({ questions, attempts = [] }) => {
    const left = [...(questions || [])];
    for (const attempt of attempts) {
        const byId = left.findIndex((question) => (
            attempt.questionId && toId(question) === toId(attempt.questionId)
        ));
        const index = byId >= 0 ? byId : left.findIndex((question) => wasAskedIn(question, attempt));
        if (index >= 0) left.splice(index, 1);
    }
    return left[0] || null;
};

/**
 * One result for all sessions of a practice. It is complete once any session is
 * completed. Sessions opened after that only repeated the same questions, so
 * they are left out of the score.
 */
export const summarizePracticeSessions = (sessions = []) => {
    const ordered = [...sessions].sort((a, b) => startedAt(a) - startedAt(b));
    const completedIndex = ordered.findIndex((session) => session.status === 'completed');
    const counted = completedIndex < 0 ? ordered : ordered.slice(0, completedIndex + 1);
    const sum = (field) => counted.reduce((total, session) => total + (Number(session[field]) || 0), 0);
    return {
        isComplete: completedIndex >= 0,
        answered: sum('questionsAnswered'),
        correct: sum('correctCount'),
        session: ordered[completedIndex] || null
    };
};

export const loadPracticeSessions = async ({ schoolId, studentId, assignmentIds }) => {
    if (assignmentIds.length === 0) return [];
    return PracticeSession.find({ school: schoolId, student: studentId, assignment: { $in: assignmentIds } })
        .select('assignment sessionType status questionsAnswered correctCount questionLimit timeLimitSeconds startedAt createdAt')
        .lean();
};

/** Answers the student has given. A question only opened, or skipped, does not count. */
export const loadConsumedAttempts = async ({ schoolId, studentId, assignmentIds }) => {
    if (assignmentIds.length === 0) return [];
    return PracticeAttempt.find({
        school: schoolId,
        student: studentId,
        assignment: { $in: assignmentIds },
        status: { $in: CONSUMED_STATUSES }
    }).select(ATTEMPT_FIELDS).lean();
};

/**
 * practiceProgress for every practice on the dashboard, in at most three
 * queries for the whole page. Takes [{ id, questionLimit, standardCode }].
 */
export const loadPracticeProgress = async ({ schoolId, studentId, practices = [] }) => {
    const ids = practices.map(({ id }) => id);
    const sessions = groupByAssignment(await loadPracticeSessions({ schoolId, studentId, assignmentIds: ids }));
    const progress = new Map(practices.map(({ id }) => [toId(id), summarizePracticeSessions(sessions.get(toId(id)))]));

    const open = practices.filter(({ id }) => !progress.get(toId(id)).isComplete);
    const openIds = open.map(({ id }) => id);
    const [pools, attempts] = openIds.length === 0 ? [[], []] : await Promise.all([
        StandardQuestionPool.find({
            school: schoolId, assignment: { $in: openIds }, status: 'published', isActive: true
        }).select(POOL_FIELDS).lean(),
        loadConsumedAttempts({ schoolId, studentId, assignmentIds: openIds })
    ]);
    const poolByAssignment = new Map(pools.map((pool) => [toId(pool.assignment), pool]));
    const attemptsByAssignment = groupByAssignment(attempts);

    return new Map(practices.map(({ id, questionLimit, standardCode }) => {
        const key = toId(id);
        const { isComplete, answered, correct } = progress.get(key);
        if (isComplete) return [key, { isComplete, answered, correct, questionCount: answered }];
        const questions = poolByAssignment.get(key)?.questions || [];
        // Without questions of its own a practice only has the teacher's limit.
        if (questions.length === 0) {
            return [key, { isComplete, answered, correct, questionCount: Number(questionLimit) || null }];
        }
        const plan = buildPracticePlan({
            questions, attempts: attemptsByAssignment.get(key), questionLimit, standardCode
        });
        return [key, {
            isComplete,
            answered: plan.answered,
            correct: plan.correct,
            questionCount: plan.length || null,
            ...(plan.hasUsable ? {} : { isUpdating: true })
        }];
    }));
};

/**
 * Gives a locked quick check the same question count as the practice itself.
 * Whether it is locked is decided before this and never changed here.
 * The caller passes the practices it already loaded, and their progress.
 */
export const matchLocksToPractice = async ({ schoolId, studentId, locks, practices = [], progress = new Map() }) => {
    const locked = [...locks.values()].filter((lock) => lock.locked && lock.practice);
    const missingIds = locked.map((lock) => lock.practiceAssignmentId).filter((id) => !progress.has(id));
    const missing = missingIds.length === 0 ? [] : (await StandardAssignment.find({
        _id: { $in: missingIds }, school: schoolId
    }).select('standard practiceConfig.questionLimit').populate('standard', 'code').lean()).map((practice) => ({
        id: practice._id,
        questionLimit: practice.practiceConfig?.questionLimit,
        standardCode: practice.standard?.code
    }));
    const allProgress = new Map([
        ...progress,
        ...(missing.length === 0 ? [] : await loadPracticeProgress({ schoolId, studentId, practices: missing }))
    ]);
    const codes = new Map([...practices, ...missing].map(({ id, standardCode }) => [toId(id), standardCode]));

    for (const { practice, practiceAssignmentId } of locked) {
        practice.title = withoutCode(practice.title, codes.get(practiceAssignmentId));
        const counted = allProgress.get(practiceAssignmentId);
        if (!counted) continue;
        practice.questionsTotal = counted.questionCount || null;
        practice.questionsDone = Math.min(counted.answered, counted.questionCount || counted.answered);
    }
    return locks;
};
