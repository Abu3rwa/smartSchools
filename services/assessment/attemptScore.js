/**
 * One rule for what a practice attempt is worth, used by the gradebook totals,
 * the gradebook screen, the printed result report and Academic Excellence
 * evidence, so a partly right short answer can never count differently in two
 * places.
 *
 * - A pending-review answer is worth nothing yet and is counted as pending.
 * - A teacher-approved score (0..1) wins: it is how partial marks are stored.
 * - A rubric-graded answer with no approved score is worth 0.
 * - Everything else is right (1) or wrong (0), honouring a teacher override.
 */

export const ATTEMPT_SCORE_FIELDS = "isCorrect teacherOverride status gradingMode score rubricReview";

const clampUnit = (value) => Math.max(0, Math.min(1, value));

const finiteOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export const attemptNeedsReview = (attempt) => attempt?.status === "pending_review";

// Right or wrong once a teacher override is applied; null when not yet judged.
export const attemptVerdict = (attempt) => {
  const override = attempt?.teacherOverride?.isCorrect;
  if (override !== null && override !== undefined) return Boolean(override);
  if (attempt?.isCorrect === null || attempt?.isCorrect === undefined) return null;
  return Boolean(attempt.isCorrect);
};

/** Points earned on the attempt's 0..1 scale, or null while it awaits review. */
export const attemptEarnedScore = (attempt) => {
  if (!attempt || attemptNeedsReview(attempt)) return null;
  const approved = finiteOrNull(attempt.rubricReview?.approvedScore);
  if (approved !== null) return clampUnit(approved);
  if (attempt.gradingMode === "rubric") return 0;
  return attemptVerdict(attempt) === true ? 1 : 0;
};

/** Fields a student's own result may load: never the review, its suggestions or its key. */
export const STUDENT_MARK_FIELDS = "isCorrect teacherOverride status gradingMode score feedback";

/**
 * The mark and note a student sees. Approving a typed answer copies the
 * teacher's score and feedback onto the attempt, so the review is not needed.
 */
export const studentAttemptMark = (attempt) => {
  if (!attempt || attemptNeedsReview(attempt)) return { score: null, teacherFeedback: "" };
  const isTyped = attempt.gradingMode === "rubric" || attempt.questionType === "short_answer";
  const stored = finiteOrNull(attempt.score);
  const isPartial = isTyped && stored > 0 && stored < 1;
  return {
    score: isPartial ? stored : attemptVerdict(attempt) === true ? 1 : 0,
    teacherFeedback: attempt.gradingMode === "rubric" ? String(attempt.feedback || "") : "",
  };
};

/** Counts and earned points for one student's attempts of one assessment. */
export const summarizeAttemptScores = (attempts = []) => {
  const totals = { totalAnswered: 0, correctCount: 0, pendingReviewCount: 0, earnedScore: 0 };
  for (const attempt of attempts) {
    if (attemptNeedsReview(attempt)) {
      totals.pendingReviewCount += 1;
      continue;
    }
    totals.totalAnswered += 1;
    if (attemptVerdict(attempt) === true) totals.correctCount += 1;
    totals.earnedScore += attemptEarnedScore(attempt) ?? 0;
  }
  return totals;
};
