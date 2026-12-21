export const attemptOverrideVerdict = (attempt) => {
  const override = attempt?.teacherOverride?.isCorrect;
  if (override !== null && override !== undefined) return Boolean(override);
  if (attempt?.isCorrect === null || attempt?.isCorrect === undefined) return null;
  return Boolean(attempt.isCorrect);
};

/**
 * Writes a teacher's accept/override verdict onto an attempt. A pending-review
 * answer becomes an answered one, with rubric fields settled the same way the
 * existing single-attempt override did. Returns the verdict before the change.
 */
export const applyAttemptOverride = (
  attempt,
  { isCorrect, reason = "", userId = null, at = new Date() } = {},
) => {
  const previousIsCorrect = attemptOverrideVerdict(attempt);
  const verdict = Boolean(isCorrect);

  attempt.teacherOverride = {
    isCorrect: verdict,
    overriddenBy: userId,
    overriddenAt: at,
    reason: String(reason || ""),
  };
  if (attempt.status === "pending_review") {
    attempt.isCorrect = verdict;
    attempt.status = "answered";
    if (attempt.gradingMode === "rubric" || attempt.questionType === "short_answer") {
      const currentReview = typeof attempt.rubricReview?.toObject === "function"
        ? attempt.rubricReview.toObject()
        : attempt.rubricReview;
      attempt.score = verdict ? 1 : 0;
      attempt.rubricReview = {
        ...currentReview,
        approvedScore: attempt.score,
        approvedFeedback: String(reason || "").trim(),
        reviewedBy: userId,
        reviewedAt: at,
        error: "",
      };
      attempt.feedback = attempt.rubricReview.approvedFeedback;
    }
  }

  return previousIsCorrect;
};
