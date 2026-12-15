import PracticeAttempt from "../../models/PracticeAttempt.js";
import StandardsGradebookEntry from "../../models/StandardsGradebookEntry.js";
import { syncGeneralTestGrade } from "../generalTestGradebookService.js";

export const DEFAULT_ASSESSMENT_CONFIG = {
  maxMarks: 100,
  passMarks: 50,
  resultsVisibility: "immediate",
  resultsReleaseAt: null,
};

export const getAssessmentConfig = (assignment) => {
  const cfg = assignment?.assessmentConfig || {};
  return {
    maxMarks: Number(cfg.maxMarks || DEFAULT_ASSESSMENT_CONFIG.maxMarks),
    passMarks: Number(cfg.passMarks || DEFAULT_ASSESSMENT_CONFIG.passMarks),
    resultsVisibility:
      cfg.resultsVisibility || DEFAULT_ASSESSMENT_CONFIG.resultsVisibility,
    resultsReleaseAt: cfg.resultsReleaseAt || null,
  };
};

export const buildAssessmentScore = ({ correctCount, totalAnswered, maxMarks, earnedScore = null }) => {
  const safeAnswered = Math.max(0, Number(totalAnswered || 0));
  const safeCorrect = Math.max(0, Number(correctCount || 0));
  const earned = earnedScore == null ? null : Number(earnedScore);
  const earnedPoints = Number.isFinite(earned)
    ? Math.max(0, Math.min(safeAnswered, earned))
    : safeCorrect;
  const safeMaxMarks = Math.max(
    1,
    Number(maxMarks || DEFAULT_ASSESSMENT_CONFIG.maxMarks),
  );
  const percentage =
    safeAnswered > 0
      ? Number(((earnedPoints / safeAnswered) * 100).toFixed(2))
      : 0;
  const score = Number(((percentage / 100) * safeMaxMarks).toFixed(2));
  return { score, percentage };
};

export const percentageToScale4 = (percentageValue) => {
  const pct = Number(percentageValue);
  if (!Number.isFinite(pct)) return 0;

  const clamped = Math.max(0, Math.min(100, pct));

  // Precise conversion for assessment views:
  // map 0-100% directly to 0-4 with two-decimal precision.
  return Number(((clamped / 100) * 4).toFixed(2));
};

// One counting rule for every gradebook write: same session scope, same
// teacher-override semantics, and pending-review answers tracked separately so
// a provisional total is never mistaken for a final one.
export const countAssessmentAttempts = async ({
  schoolId,
  assignmentId,
  studentId,
  sessionId = null,
}) => {
  const attempts = await PracticeAttempt.find({
    school: schoolId,
    student: studentId,
    assignment: assignmentId,
    status: { $in: ["answered", "pending_review"] },
    ...(sessionId ? { session: sessionId } : {}),
  })
    .select("isCorrect teacherOverride status gradingMode score rubricReview")
    .lean();

  const answered = attempts.filter((attempt) => attempt.status === "answered");
  const totalAnswered = answered.length;
  const correctCount = answered.filter(
    (attempt) =>
      (attempt.teacherOverride?.isCorrect != null
        ? attempt.teacherOverride.isCorrect
        : attempt.isCorrect) === true,
  ).length;
  const rubricAttempts = answered.filter((attempt) => attempt.gradingMode === "rubric");
  const earnedScore = rubricAttempts.length > 0
    ? correctCount - rubricAttempts.filter((attempt) => (
        attempt.teacherOverride?.isCorrect != null
          ? attempt.teacherOverride.isCorrect
          : attempt.isCorrect
      ) === true).length
      + rubricAttempts.reduce((sum, attempt) => {
          const approved = attempt.rubricReview?.approvedScore;
          return sum + (Number.isFinite(Number(approved)) ? Number(approved) : 0);
        }, 0)
    : null;
  return {
    totalAnswered,
    correctCount,
    earnedScore,
    pendingReviewCount: attempts.length - totalAnswered,
  };
};

// Reviewing a pending short answer turns it into an answered attempt, so the gradebook row has
// to be recounted or the book (and the printed sheet) keeps the pre-review total.
export const refreshAssessmentGradebookTotals = async ({
  schoolId,
  assignment,
  studentId,
}) => {
  const assignmentId = assignment?._id || assignment;
  const entry = await StandardsGradebookEntry.findOne({
    school: schoolId,
    assignment: assignmentId,
    student: studentId,
  })
    .select("maxScore manualScore isManualEntry session")
    .lean();
  if (!entry) return null;

  // Recount with the same scope the original total used (the recorded session,
  // when there is one) so a review never silently widens or narrows the result.
  const { totalAnswered, correctCount, pendingReviewCount, earnedScore } =
    await countAssessmentAttempts({
      schoolId,
      assignmentId,
      studentId,
      sessionId: entry.session || null,
    });
  const maxScore =
    Number(entry.maxScore) || getAssessmentConfig(assignment).maxMarks;
  const { score, percentage } = buildAssessmentScore({
    correctCount,
    totalAnswered,
    earnedScore,
    maxMarks: maxScore,
  });

  const updatedEntry = await StandardsGradebookEntry.findByIdAndUpdate(
    entry._id,
    {
      $set: {
        totalAnswered,
        correctCount,
        score,
        percentage,
        "metadata.pendingReviewCount": pendingReviewCount,
        effectiveScore:
          entry.isManualEntry && entry.manualScore != null
            ? entry.manualScore
            : percentageToScale4(percentage),
      },
    },
    { new: true },
  );

  await syncGeneralTestGrade({
    schoolId,
    assignment,
    entry: updatedEntry,
  });

  return updatedEntry;
};
