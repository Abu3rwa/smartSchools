import PracticeAttempt from "../models/PracticeAttempt.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import logger from "../utils/logger.js";
import {
    detectLanguageCode,
    getLanguageLabel,
    normalizeLanguageCode,
    resolveContentLanguageCode,
} from "../utils/aiLanguageUtils.js";
import { scrubForPrompt } from "./aiPromptSafety.js";
import {
    MAX_GRADING_ANSWER_CHARS,
    MAX_GRADING_FEEDBACK_CHARS,
    buildGradingPrompt,
    normalizeGrades,
    requestGrades,
} from "./googleFormsGradingService.js";
import { matchesAnswerKey } from "./practiceAnswerGrading.js";
import {
    buildAttemptView,
    needsSuggestion,
    shortAnswerReviewStatus,
} from "./assessment/attemptReviewView.js";
import { buildAssessmentScore, getAssessmentConfig } from "./assessment/gradebookTotals.js";

const usage = { feature: "in_app_quiz_grading" };
const inFlight = new Set();
const gradeAllInFlight = new Set();

const REVIEW_STATUSES = ["pending_review", "answered"];
// Every typed answer is reviewable, whatever grading mode the question was authored with.
const SHORT_ANSWER_FILTER = { $or: [{ questionType: "short_answer" }, { gradingMode: "rubric" }] };

const fail = (message, statusCode = 400, code = undefined) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    if (code) error.code = code;
    throw error;
};

const round2 = (value) => Math.round(value * 100) / 100;
const text = (value) => String(value ?? "").trim();
const toId = (value) => (value ? String(value) : "");

const feedbackLanguage = (attempt) => getLanguageLabel(resolveContentLanguageCode({
    question: attempt.questionText,
    modelAnswer: attempt.modelAnswer,
    rubric: attempt.rubric,
}));

// With no model answer, the accepted answers (then the stored key) stand in for it.
const referenceAnswer = (attempt) => text(attempt.modelAnswer)
    || (Array.isArray(attempt.acceptableAnswers) ? attempt.acceptableAnswers.map(text).filter(Boolean).join(" | ") : "")
    || text(attempt.correctAnswer);

const reviewOf = (attempt) => attempt.rubricReview?.toObject?.() || attempt.rubricReview || {};

const setSuggestion = (attempt, { score, feedback = "", source }) => {
    attempt.rubricReview = {
        ...reviewOf(attempt),
        suggestedScore: score,
        suggestedFeedback: feedback,
        suggestedSource: source,
        suggestedAt: new Date(),
        suggestedFor: text(attempt.studentAnswer),
        error: "",
    };
};

const assertLanguage = (suggestions, attempts) => {
    const byId = new Map(suggestions.map((entry) => [entry.questionId, entry]));
    attempts.forEach((attempt) => {
        const feedback = String(byId.get(String(attempt._id))?.suggestedFeedback || "").trim();
        if (!feedback) return;
        const expected = normalizeLanguageCode(feedbackLanguage(attempt));
        const detected = feedback ? detectLanguageCode(feedback) : null;
        if (expected && detected && detected !== expected) {
            fail("AI feedback was returned in the wrong language. Try grading again.", 502);
        }
    });
};

const assertUniqueScores = (suggestions, attempts) => {
    const byId = new Map(suggestions.map((entry) => [entry.questionId, entry]));
    attempts.forEach((attempt) => {
        const suggestion = byId.get(String(attempt._id));
        if (!suggestion || suggestion.suggestedScore === null || suggestion.error) {
            fail("AI grading did not return usable scores. Try again.", 502);
        }
    });
};

const classRoster = async (assignment, attempts) => {
    const classId = assignment.class?._id || assignment.class;
    const students = await Student.find({
        school: assignment.school,
        $or: [
            { currentClass: classId },
            { enrolledClasses: classId },
            { _id: { $in: attempts.map((attempt) => attempt.student) } },
        ],
    }).select("firstName lastName externalName").lean();
    const names = new Map();
    const roster = [];
    students.forEach((student) => {
        const fullName = [student.firstName, student.lastName].filter(Boolean).join(" ");
        const aliases = [fullName, student.externalName].filter(Boolean);
        roster.push(...aliases);
        names.set(String(student._id), fullName);
    });
    return { roster, names };
};

const NEEDS_REVIEW = new Set(["failed", "stale", "pending", "suggested"]);

const studentStatusOf = (answers) => {
    const statuses = answers.filter((answer) => answer.kind === "short").map((answer) => answer.reviewStatus);
    if (statuses.length === 0) return "none";
    for (const status of ["failed", "stale", "pending", "suggested"]) {
        if (statuses.includes(status)) return status;
    }
    return "approved";
};

const sumEarned = (answers) => round2(answers.reduce((sum, answer) => sum + (answer.earned ?? 0), 0));

const buildTotals = (answers, maxMarks) => {
    const objective = answers.filter((answer) => answer.kind === "objective");
    const short = answers.filter((answer) => answer.kind === "short");
    const answered = answers.filter((answer) => answer.earned !== null);
    const earned = sumEarned(answers);
    const pending = short.filter((answer) => answer.earned === null).length;
    const { score } = buildAssessmentScore({
        correctCount: 0,
        totalAnswered: answered.length,
        earnedScore: earned,
        maxMarks,
    });
    return {
        objective: { earned: sumEarned(objective), possible: objective.length },
        shortAnswer: { earned: sumEarned(short), possible: short.length, pending },
        total: { earned, possible: answers.length },
        scaled: { score, maxMarks, provisional: pending > 0 },
    };
};

const loadQuestionNumbers = async (schoolId, assignmentId) => {
    const pools = await StandardQuestionPool.find({ school: schoolId, assignment: assignmentId })
        .select("questions._id questions.questionText")
        .lean();
    const byId = new Map();
    const byText = new Map();
    let position = 0;
    for (const pool of pools || []) {
        for (const question of Array.isArray(pool.questions) ? pool.questions : []) {
            position += 1;
            if (question?._id) byId.set(toId(question._id), position);
            const key = text(question?.questionText);
            if (key && !byText.has(key)) byText.set(key, position);
        }
    }
    return { byId, byText };
};

/**
 * Everything the teacher panel needs for one quiz: per student the marked
 * paper (every answer, in question order), the review state of typed answers
 * and the totals; plus the question list for the by-question view. Teacher
 * only: it carries the answer key, so it never reaches a student endpoint.
 */
export const listInAppQuizReviews = async ({ schoolId, assignment, studentId = null }) => {
    const filter = {
        school: schoolId,
        assignment: assignment._id,
        status: { $in: REVIEW_STATUSES },
        ...(studentId ? { student: studentId } : {}),
    };
    const attempts = await PracticeAttempt.find(filter)
        .sort({ attemptNumber: 1, createdAt: 1 })
        .lean();
    const studentIds = [...new Set(attempts.map((attempt) => toId(attempt.student)))];
    const [students, entries, numbers] = await Promise.all([
        Student.find({ school: schoolId, _id: { $in: studentIds } })
            .select("firstName lastName studentId")
            .lean(),
        StandardsGradebookEntry.find({ school: schoolId, assignment: assignment._id, student: { $in: studentIds } })
            .select("student status submittedAt releasedAt")
            .lean(),
        loadQuestionNumbers(schoolId, assignment._id),
    ]);
    const overrideIds = [...new Set(attempts
        .map((attempt) => toId(attempt.teacherOverride?.overriddenBy))
        .filter(Boolean))];
    const overriders = overrideIds.length > 0
        ? await User.find({ _id: { $in: overrideIds } }).select("firstName lastName").lean()
        : [];
    const overriderName = new Map(overriders.map((user) => [
        toId(user._id),
        [user.firstName, user.lastName].filter(Boolean).join(" "),
    ]));
    const studentById = new Map(students.map((student) => [toId(student._id), student]));
    const entryById = new Map(entries.map((entry) => [toId(entry.student), entry]));
    const config = getAssessmentConfig(assignment);

    const numberOf = (attempt) => numbers.byId.get(toId(attempt.questionId))
        || numbers.byText.get(text(attempt.questionText))
        || null;

    const byStudent = new Map();
    for (const attempt of attempts) {
        const key = toId(attempt.student);
        if (!byStudent.has(key)) byStudent.set(key, []);
        byStudent.get(key).push(attempt);
    }

    const questions = new Map();
    const items = [];
    for (const [key, list] of byStudent.entries()) {
        const answers = list
            .map((attempt, index) => buildAttemptView(attempt, {
                number: numberOf(attempt) || index + 1,
                overriddenByName: overriderName.get(toId(attempt.teacherOverride?.overriddenBy)) || "",
            }))
            .sort((left, right) => left.number - right.number);
        answers.forEach((answer) => {
            if (questions.has(answer.questionKey)) return;
            questions.set(answer.questionKey, {
                key: answer.questionKey,
                number: answer.number,
                kind: answer.kind,
                type: answer.type,
                text: answer.questionText,
                points: 1,
                modelAnswer: answer.modelAnswer,
                acceptedAnswers: answer.acceptedAnswers,
                rubric: answer.rubric,
            });
        });
        const student = studentById.get(key);
        const entry = entryById.get(key);
        const status = studentStatusOf(answers);
        const counts = { pending: 0, suggested: 0, approved: 0, stale: 0, failed: 0, auto: 0 };
        answers.filter((answer) => answer.kind === "short").forEach((answer) => {
            counts[answer.reviewStatus] += 1;
        });
        items.push({
            id: key,
            student: {
                id: key,
                name: [student?.firstName, student?.lastName].filter(Boolean).join(" "),
                studentId: student?.studentId || "",
            },
            submittedAt: entry?.submittedAt || list.reduce((latest, attempt) => {
                const at = attempt.answeredAt || attempt.createdAt;
                return at && (!latest || new Date(at) > new Date(latest)) ? at : latest;
            }, null),
            released: entry?.status === "released",
            status,
            needsReview: NEEDS_REVIEW.has(status),
            counts,
            answers,
            totals: buildTotals(answers, config.maxMarks),
        });
    }
    items.sort((left, right) => left.student.name.localeCompare(right.student.name));

    const questionList = [...questions.values()].sort((left, right) => left.number - right.number);
    return {
        assignment: {
            id: toId(assignment._id),
            title: assignment.title || "",
            className: assignment.class?.name || "",
            subjectName: assignment.subject?.name || "",
            maxMarks: config.maxMarks,
            resultsVisibility: config.resultsVisibility,
            questionCount: questionList.length,
            shortAnswerCount: questionList.filter((question) => question.kind === "short").length,
        },
        questions: questionList,
        items,
    };
};

const shortAnswerAttemptsOf = (schoolId, assignment, studentId) => PracticeAttempt.find({
    school: schoolId,
    assignment: assignment._id,
    student: studentId,
    status: { $in: REVIEW_STATUSES },
    ...SHORT_ANSWER_FILTER,
}).sort({ createdAt: 1 });

/**
 * Suggests a score for one student's typed answers. An answer that equals the
 * key is suggested full marks with no AI call; an empty one gets zero; the
 * rest go to the model. Answers already suggested or approved are skipped
 * unless the teacher asks for a re-grade. Nothing here changes a score that
 * counts: a suggestion only counts once the teacher approves it.
 */
export const gradeInAppQuizStudent = async ({ schoolId, assignment, studentId, regrade = false }) => {
    const key = `${schoolId}:${assignment._id}:${studentId}`;
    if (inFlight.has(key)) fail("Grading is already running for this student.", 409, "GRADING_IN_PROGRESS");
    inFlight.add(key);
    try {
        const attempts = await shortAnswerAttemptsOf(schoolId, assignment, studentId);
        if (attempts.length === 0) fail("No typed answers were found for this student.", 404);
        // A teacher asking for one student can also pull an AI suggestion for an
        // old auto-marked answer; the bulk run leaves those alone so it never
        // bills a whole class for work that already has a score.
        const targets = regrade
            ? attempts
            : attempts.filter((attempt) => needsSuggestion(attempt) || shortAnswerReviewStatus(attempt) === "auto");
        if (targets.length === 0) return { skipped: true, graded: 0, failed: 0 };

        const empty = targets.filter((attempt) => !text(attempt.studentAnswer));
        const matched = targets.filter((attempt) => text(attempt.studentAnswer)
            && matchesAnswerKey(attempt.studentAnswer, attempt.acceptableAnswers));
        const toGrade = targets.filter((attempt) => !empty.includes(attempt) && !matched.includes(attempt));

        // Rule-based suggestions are saved first so an AI failure never loses them.
        empty.forEach((attempt) => setSuggestion(attempt, { score: 0, source: "" }));
        matched.forEach((attempt) => setSuggestion(attempt, { score: 1, source: "answer_key" }));
        await Promise.all([...empty, ...matched].map((attempt) => attempt.save()));
        if (toGrade.length === 0) {
            return { skipped: false, graded: empty.length + matched.length, failed: 0, aiGraded: 0 };
        }

        const { roster, names } = await classRoster(assignment, toGrade);
        const scrub = (attempt, value) => scrubForPrompt(String(value || "").slice(0, MAX_GRADING_ANSWER_CHARS), {
            name: names.get(String(attempt.student)) || "",
            roster,
            placeholder: "[student]",
            rosterPlaceholder: "[classmate]",
        });
        const items = toGrade.map((attempt) => ({
            questionId: String(attempt._id),
            question: scrub(attempt, attempt.questionText),
            points: 1,
            modelAnswer: scrub(attempt, referenceAnswer(attempt)),
            rubric: scrub(attempt, attempt.rubric),
            answer: scrub(attempt, attempt.studentAnswer),
            feedbackLanguage: feedbackLanguage(attempt),
        }));
        let suggestions;
        try {
            const parsed = await requestGrades({ prompt: buildGradingPrompt(items), usage, items });
            suggestions = normalizeGrades(parsed, items);
            assertLanguage(suggestions, toGrade);
            assertUniqueScores(suggestions, toGrade);
        } catch (error) {
            logger.warn("in_app_quiz_grading_failed", {
                assignmentId: assignment._id,
                studentId,
                message: error?.message,
            });
            // Whatever went wrong, the answers show as failed (never as a zero),
            // so the panel can offer a retry and bulk approval skips them.
            for (const attempt of toGrade) {
                attempt.rubricReview = { ...reviewOf(attempt), error: "AI grading failed. Try again." };
                await attempt.save();
            }
            if (error.statusCode) throw error;
            throw Object.assign(new Error("AI grading failed. Try again."), { statusCode: 502 });
        }
        for (const attempt of toGrade) {
            const suggestion = suggestions.find((entry) => entry.questionId === String(attempt._id));
            setSuggestion(attempt, {
                score: suggestion.suggestedScore,
                feedback: suggestion.suggestedFeedback.slice(0, MAX_GRADING_FEEDBACK_CHARS),
                source: "ai",
            });
            await attempt.save();
        }
        return {
            skipped: false,
            graded: empty.length + matched.length + toGrade.length,
            failed: 0,
            aiGraded: toGrade.length,
        };
    } finally {
        inFlight.delete(key);
    }
};

/**
 * Suggests grades for every student who still needs one, a few at a time.
 * One student's failure never stops the run, a student already being graded
 * is skipped, and a second run on the same quiz is refused, so a double click
 * cannot bill twice.
 */
export const gradeAllInAppQuizStudents = async ({
    schoolId,
    assignment,
    concurrency = 3,
    gradeOne = gradeInAppQuizStudent,
} = {}) => {
    const runKey = `${schoolId}:${assignment._id}`;
    if (gradeAllInFlight.has(runKey)) fail("Grading is already running for this quiz.", 409, "GRADING_IN_PROGRESS");
    gradeAllInFlight.add(runKey);
    try {
        const attempts = await PracticeAttempt.find({
            school: schoolId,
            assignment: assignment._id,
            status: { $in: REVIEW_STATUSES },
            ...SHORT_ANSWER_FILTER,
        }).lean();
        if (attempts.length === 0) fail("This quiz has no typed answers to grade.", 400, "NO_SHORT_ANSWERS");

        const byStudent = new Map();
        attempts.forEach((attempt) => {
            const id = toId(attempt.student);
            if (!byStudent.has(id)) byStudent.set(id, []);
            byStudent.get(id).push(attempt);
        });
        const pending = [...byStudent.entries()]
            .filter(([, list]) => list.some(needsSuggestion))
            .map(([id]) => id);
        const summary = {
            total: byStudent.size,
            graded: 0,
            skipped: byStudent.size - pending.length,
            failed: 0,
            failures: [],
        };

        const queue = [...pending];
        const workers = Array.from(
            { length: Math.max(1, Math.min(concurrency, queue.length)) },
            async () => {
                while (queue.length > 0) {
                    const studentId = queue.shift();
                    try {
                        const result = await gradeOne({ schoolId, assignment, studentId });
                        if (result?.skipped) summary.skipped += 1;
                        else if (Number(result?.graded) > 0) summary.graded += 1;
                        else {
                            summary.failed += 1;
                            summary.failures.push({ studentId, code: "GRADING_FAILED", message: "AI grading did not return usable scores." });
                        }
                    } catch (error) {
                        if (error?.code === "GRADING_IN_PROGRESS") {
                            summary.skipped += 1;
                            continue;
                        }
                        summary.failed += 1;
                        summary.failures.push({
                            studentId,
                            code: error?.code || "GRADING_FAILED",
                            message: error?.message || "AI grading failed. Try again.",
                        });
                    }
                }
            },
        );
        await Promise.all(workers);
        logger.info("in_app_quiz_grading_bulk_finished", {
            assignmentId: String(assignment._id),
            total: summary.total,
            graded: summary.graded,
            skipped: summary.skipped,
            failed: summary.failed,
        });
        return summary;
    } finally {
        gradeAllInFlight.delete(runKey);
    }
};

const writeApproval = (attempt, { score, feedback }, actorId) => {
    attempt.rubricReview = {
        ...reviewOf(attempt),
        approvedScore: score,
        approvedFeedback: feedback,
        reviewedBy: actorId,
        reviewedAt: new Date(),
        error: "",
    };
    attempt.status = "answered";
    attempt.score = score;
    attempt.isCorrect = score === 1;
    attempt.feedback = feedback;
};

/**
 * Approves (or updates the approval of) one student's typed answers. Every
 * score is checked before anything is saved, and an answer whose suggestion
 * was made for an older answer must be graded again first.
 */
export const approveInAppQuizStudent = async ({ schoolId, assignment, studentId, actorId, questions }) => {
    const attempts = await PracticeAttempt.find({
        school: schoolId,
        assignment: assignment._id,
        student: studentId,
        status: { $in: REVIEW_STATUSES },
        ...SHORT_ANSWER_FILTER,
    });
    if (attempts.length === 0) fail("No typed answers were found for this student.", 404);
    if (attempts.some((attempt) => shortAnswerReviewStatus(attempt) === "stale")) {
        fail("An answer changed after it was graded. Grade it again before approving.", 409, "GRADING_STALE");
    }
    const input = new Map((Array.isArray(questions) ? questions : []).map((entry) => [String(entry?.attemptId), entry]));
    const approvedById = new Map();
    for (const attempt of attempts) {
        const review = input.get(String(attempt._id));
        const rawScore = review?.score;
        const score = rawScore === "" || rawScore === null || rawScore === undefined ? Number.NaN : Number(rawScore);
        if (!review || !Number.isFinite(score) || score < 0 || score > 1) {
            fail(`Question "${text(attempt.questionText).slice(0, 60)}" needs a score between 0 and 1.`);
        }
        approvedById.set(String(attempt._id), {
            score: round2(score),
            feedback: String(review.feedback || "").trim().slice(0, MAX_GRADING_FEEDBACK_CHARS),
        });
    }
    for (const attempt of attempts) {
        writeApproval(attempt, approvedById.get(String(attempt._id)), actorId);
        await attempt.save();
    }
    return { approved: true, count: attempts.length };
};

/**
 * Approves every student whose waiting typed answers all carry a usable
 * suggestion, at the suggested scores. A student with an error, a stale or a
 * missing suggestion is skipped and reported, never approved blindly.
 */
export const approveSuggestedInAppQuizStudents = async ({ schoolId, assignment, actorId }) => {
    const attempts = await PracticeAttempt.find({
        school: schoolId,
        assignment: assignment._id,
        status: "pending_review",
        ...SHORT_ANSWER_FILTER,
    }).sort({ createdAt: 1 });
    const byStudent = new Map();
    attempts.forEach((attempt) => {
        const id = toId(attempt.student);
        if (!byStudent.has(id)) byStudent.set(id, []);
        byStudent.get(id).push(attempt);
    });
    const studentIds = [];
    const skipped = [];
    let answers = 0;
    for (const [studentId, list] of byStudent.entries()) {
        const blocker = list.map(shortAnswerReviewStatus).find((status) => status !== "suggested");
        if (blocker) {
            skipped.push({ studentId, reason: blocker });
            continue;
        }
        list.forEach((attempt) => {
            writeApproval(attempt, {
                score: round2(Number(attempt.rubricReview.suggestedScore)),
                feedback: text(attempt.rubricReview.suggestedFeedback).slice(0, MAX_GRADING_FEEDBACK_CHARS),
            }, actorId);
        });
        for (const attempt of list) await attempt.save();
        studentIds.push(studentId);
        answers += list.length;
    }
    return { approved: studentIds.length, answers, skipped, studentIds };
};
