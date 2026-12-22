/**
 * What a student (or their parent) may see of a synced Google Form quiz.
 * Teacher-only material never passes through here: AI suggestions, rubrics and
 * model answers are left out, and a typed answer shows a score and feedback
 * only once the teacher approved it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const AWAITING_REVIEW = new Set(["pending", "suggested", "failed"]);

const idOf = (value) => String(value?._id || value || "");
const text = (value) => String(value ?? "").trim();

const finiteOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/** Where one student's Google Form work stands. Only "graded" shows results. */
export const googleFormResultState = ({ submission, grading, grade }) => {
  if (!submission) return "awaiting_sync";
  if (grading?.status === "stale") return "changed";
  if (AWAITING_REVIEW.has(grading?.status)) return "awaiting_review";
  return grade ? "graded" : "submitted";
};

/**
 * Google Forms has no release setting, so the answer key stays hidden while
 * classmates can still be working: until the assignment is closed or its due
 * day has ended.
 */
export const canShowFormAnswerKey = (assignment, now = new Date()) => {
  if (["closed", "archived"].includes(assignment?.status)) return true;
  const due = assignment?.dueDate ? new Date(assignment.dueDate).getTime() : Number.NaN;
  return Number.isFinite(due) && now.getTime() >= due + DAY_MS;
};

const markOf = ({ question, answer, graded }) => {
  const maxScore = finiteOrNull(question.points);
  if (question.type === "short_answer") {
    const score = finiteOrNull(graded?.approvedScore);
    return {
      score,
      maxScore,
      isCorrect: score === null || maxScore === null ? null : score >= maxScore,
      feedback: score === null ? "" : text(graded?.approvedFeedback),
    };
  }
  const isCorrect = typeof answer?.correct === "boolean" ? answer.correct : null;
  const stored = finiteOrNull(answer?.score);
  const derived = isCorrect === null ? null : isCorrect ? maxScore : 0;
  return { score: stored ?? derived, maxScore, isCorrect, feedback: "" };
};

export const buildStudentFormResult = ({ assignment, submission, grading = null, now = new Date() }) => {
  const showKey = canShowFormAnswerKey(assignment, now);
  const answers = Array.isArray(submission?.answers) ? submission.answers : [];
  const stored = assignment?.metadata?.googleForm?.questions || [];
  const questions = stored.length > 0
    ? stored
    : answers.map((answer) => ({ questionId: answer.questionId, title: answer.question }));
  const answerById = new Map(answers.map((answer) => [idOf(answer.questionId), answer]));
  const gradedById = new Map(
    (grading?.status === "approved" ? grading.questions || [] : [])
      .map((entry) => [idOf(entry.questionId), entry]),
  );

  return {
    submittedAt: submission?.submittedAt || null,
    answerKeyHidden: !showKey && questions.some((question) => text(question.correctAnswer)),
    questions: questions.map((question) => {
      const key = idOf(question.questionId);
      const answer = answerById.get(key) || null;
      const isShort = question.type === "short_answer";
      return {
        id: key,
        questionText: text(question.title),
        questionType: question.type || "",
        studentAnswer: (answer?.values || []).map(text).filter(Boolean).join(", "),
        correctAnswer: showKey && !isShort
          ? text(question.correctAnswer).split("|").map(text).filter(Boolean).join(", ")
          : "",
        ...markOf({ question, answer, graded: gradedById.get(key) }),
      };
    }),
  };
};
