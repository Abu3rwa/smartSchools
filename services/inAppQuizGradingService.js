import PracticeAttempt from "../models/PracticeAttempt.js";
import Student from "../models/Student.js";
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

const usage = { feature: "in_app_quiz_grading" };
const inFlight = new Set();

const fail = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
};

const round2 = (value) => Math.round(value * 100) / 100;

const feedbackLanguage = (attempt) => getLanguageLabel(resolveContentLanguageCode({
    question: attempt.questionText,
    modelAnswer: attempt.modelAnswer,
    rubric: attempt.rubric,
}));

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

export const listInAppQuizReviews = async ({ schoolId, assignmentId, studentId = null }) => {
    const filter = {
        school: schoolId,
        assignment: assignmentId,
        gradingMode: "rubric",
        status: { $in: ["pending_review", "answered"] },
        ...(studentId ? { student: studentId } : {}),
    };
    const attempts = await PracticeAttempt.find(filter)
        .sort({ createdAt: 1 })
        .select("student questionText studentAnswer modelAnswer rubric status score isCorrect feedback rubricReview")
        .lean();
    const students = await Student.find({
        school: schoolId,
        _id: { $in: attempts.map((attempt) => attempt.student) },
    }).select("firstName lastName studentId").lean();
    const byId = new Map(students.map((student) => [String(student._id), student]));
    const rows = new Map();
    attempts.forEach((attempt) => {
        const key = String(attempt.student);
        if (!rows.has(key)) rows.set(key, {
            student: byId.get(key) || null,
            attempts: [],
            pendingReviewCount: 0,
        });
        const row = rows.get(key);
        row.attempts.push(attempt);
        if (attempt.status === "pending_review") row.pendingReviewCount += 1;
    });
    return Array.from(rows.values());
};

export const gradeInAppQuizStudent = async ({ schoolId, assignment, studentId }) => {
    const key = `${schoolId}:${assignment._id}:${studentId}`;
    if (inFlight.has(key)) fail("Grading is already running for this student.", 409);
    inFlight.add(key);
    try {
        const attempts = await PracticeAttempt.find({
            school: schoolId,
            assignment: assignment._id,
            student: studentId,
            gradingMode: "rubric",
            status: { $in: ["pending_review", "answered"] },
        }).sort({ createdAt: 1 });
        if (attempts.length === 0) fail("No rubric answers were found for this student.", 404);
        const pending = attempts.filter((attempt) => (
            attempt.status === "pending_review"
            || attempt.rubricReview?.approvedScore == null
        ));
        if (pending.length === 0) return { skipped: true, graded: 0, failed: 0 };
        const { roster, names } = await classRoster(assignment, pending);
        const scrub = (attempt, value) => scrubForPrompt(String(value || "").slice(0, MAX_GRADING_ANSWER_CHARS), {
            name: names.get(String(attempt.student)) || "",
            roster,
            placeholder: "[student]",
            rosterPlaceholder: "[classmate]",
        });
        const empty = pending.filter((attempt) => !String(attempt.studentAnswer || "").trim());
        const toGrade = pending.filter((attempt) => String(attempt.studentAnswer || "").trim());
        empty.forEach((attempt) => {
            attempt.rubricReview = {
                ...(attempt.rubricReview?.toObject?.() || attempt.rubricReview),
                suggestedScore: 0,
                suggestedFeedback: "",
                error: "",
            };
        });
        if (toGrade.length === 0) {
            await Promise.all(empty.map((attempt) => attempt.save()));
            return { skipped: false, graded: empty.length, failed: 0 };
        }
        const items = toGrade.map((attempt) => ({
            questionId: String(attempt._id),
            question: scrub(attempt, attempt.questionText),
            points: 1,
            modelAnswer: scrub(attempt, attempt.modelAnswer),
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
            if (error.statusCode) throw error;
            logger.warn("in_app_quiz_grading_failed", {
                assignmentId: assignment._id,
                studentId,
                message: error?.message,
            });
            for (const attempt of pending) {
                attempt.rubricReview = {
                    ...(attempt.rubricReview?.toObject?.() || attempt.rubricReview),
                    suggestedScore: null,
                    suggestedFeedback: "",
                    error: "AI grading failed. Try again.",
                };
                await attempt.save();
            }
            throw Object.assign(new Error("AI grading failed. Try again."), { statusCode: 502 });
        }
        for (const attempt of pending) {
            const suggestion = suggestions.find((entry) => entry.questionId === String(attempt._id));
            attempt.rubricReview = {
                ...(attempt.rubricReview?.toObject?.() || attempt.rubricReview),
                suggestedScore: suggestion.suggestedScore,
                suggestedFeedback: suggestion.suggestedFeedback.slice(0, MAX_GRADING_FEEDBACK_CHARS),
                error: "",
            };
            await attempt.save();
        }
        return { skipped: false, graded: pending.length, failed: 0 };
    } finally {
        inFlight.delete(key);
    }
};

export const approveInAppQuizStudent = async ({ schoolId, assignment, studentId, actorId, questions }) => {
    const attempts = await PracticeAttempt.find({
        school: schoolId,
        assignment: assignment._id,
        student: studentId,
        gradingMode: "rubric",
        status: { $in: ["pending_review", "answered"] },
    });
    if (attempts.length === 0) fail("No rubric answers were found for this student.", 404);
    const input = new Map((Array.isArray(questions) ? questions : []).map((entry) => [String(entry?.attemptId), entry]));
    const approvedById = new Map();
    for (const attempt of attempts) {
        const review = input.get(String(attempt._id));
        const score = Number(review?.score);
        if (!review || !Number.isFinite(score) || score < 0 || score > 1) {
            fail(`Question "${attempt.questionText.slice(0, 60)}" needs a score between 0 and 1.`);
        }
        approvedById.set(String(attempt._id), {
            score: round2(score),
            feedback: String(review.feedback || "").trim().slice(0, MAX_GRADING_FEEDBACK_CHARS),
        });
    }
    for (const attempt of attempts) {
        const approved = approvedById.get(String(attempt._id));
        const approvedScore = approved.score;
        attempt.rubricReview = {
            ...(attempt.rubricReview?.toObject?.() || attempt.rubricReview),
            approvedScore,
            approvedFeedback: approved.feedback,
            reviewedBy: actorId,
            reviewedAt: new Date(),
            error: "",
        };
        attempt.status = "answered";
        attempt.score = approvedScore;
        attempt.isCorrect = approvedScore === 1;
        attempt.feedback = attempt.rubricReview.approvedFeedback;
        await attempt.save();
    }
    return { approved: true, count: attempts.length };
};
