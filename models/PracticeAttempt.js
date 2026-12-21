import mongoose from "mongoose";
import { PRACTICE_QUESTION_TYPES } from "../constants/practiceQuestionTypes.js";
import { tenantIsolationPlugin } from "../middleware/tenantIsolation.js";
import { objectiveAnswerDefinitionSchemas } from "./questionAnswerDefinitions.js";

const practiceAttemptSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: [true, "Student is required"],
    },
    standard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Standard",
      required: [true, "Standard is required"],
    },
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StandardAssignment",
      required: [true, "Assignment is required"],
    },
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PracticeSession",
      default: null,
    },
    // The pool question a served attempt came from. Optional so attempts written
    // before this field existed still fall back to matching by question text.
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    // Question details
    instruction: {
      type: String,
      default: null,
    },
    questionText: {
      type: String,
      required: true,
    },
    questionType: {
      type: String,
      enum: PRACTICE_QUESTION_TYPES,
      required: true,
    },
    sessionType: {
      type: String,
      enum: ["assessment", "homework", "classwork", "practice"],
      default: "practice",
    },
    options: [
      {
        label: { type: String }, // A, B, C, D
        text: { type: String },
      },
    ],
    // The authored definitions and the passage a student saw are frozen on the attempt, so a
    // later pool edit or a lost connection can never change what is graded.
    ...objectiveAnswerDefinitionSchemas,
    passageSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    correctAnswer: {
      type: String,
      required: true,
    },
    // Student response
    studentAnswer: {
      type: String,
      default: null,
    },
    // Structured responses cannot live in a String field, and a typed answer must never
    // become a Mongo document key, so the raw payload is kept beside the readable text.
    studentResponse: { type: mongoose.Schema.Types.Mixed, default: null },
    gradingDetail: { type: mongoose.Schema.Types.Mixed, default: null },
    score: { type: Number, default: null, min: 0, max: 1 },
    isCorrect: {
      type: Boolean,
      default: null,
    },
    // Automated or teacher-review feedback
    explanation: {
      type: String,
    },
    feedback: {
      type: String,
    },
    feedbackParts: {
      headline: { type: String },
      personalGreeting: { type: String },
      whatYouDidWell: { type: String },
      correctionOrConfirmation: { type: String },
      nextStep: { type: String },
      encouragement: { type: String },
      displayAnswer: { type: String },
      explanation: { type: String },
      reviewTag: { type: String },
      confidenceLevel: {
        type: String,
        enum: ["low", "medium", "high"],
      },
      reasonSummary: { type: String },
      conceptChecks: {
        matched: [{ type: String }],
        missing: [{ type: String }],
      },
    },
    // Difficulty & sequencing
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "medium",
    },
    grammarLevel: {
      type: String,
      enum: [
        "beginner",
        "elementary",
        "pre_intermediate",
        "intermediate",
        "upper_intermediate",
        "advanced",
      ],
      default: null,
    },
    skill: {
      type: String,
      default: null,
    },
    subskill: {
      type: String,
      default: null,
    },
    gradingMode: {
      type: String,
      enum: ["exact_match", "normalized_match", "conceptual", "rubric"],
      default: "conceptual",
    },
    acceptableAnswers: {
      type: [String],
      default: [],
    },
    modelAnswer: { type: String, default: "" },
    rubric: { type: String, default: "" },
    rubricReview: {
      suggestedScore: { type: Number, default: null, min: 0, max: 1 },
      suggestedFeedback: { type: String, default: "" },
      // Where the suggestion came from, when it was made, and the answer it was
      // made for. A later change to the answer makes the suggestion stale.
      suggestedSource: { type: String, enum: ["", "ai", "answer_key"], default: "" },
      suggestedAt: { type: Date, default: null },
      suggestedFor: { type: String, default: "" },
      approvedScore: { type: Number, default: null, min: 0, max: 1 },
      approvedFeedback: { type: String, default: "" },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      reviewedAt: { type: Date, default: null },
      error: { type: String, default: "" },
    },
    evaluationCriteria: {
      type: String,
      default: "",
    },
    // Teacher override — allows teachers to score manually reviewed responses
    teacherOverride: {
      isCorrect: { type: Boolean, default: null },
      overriddenBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      overriddenAt: { type: Date },
      reason: { type: String, default: "" },
    },
    hintsUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    attemptNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    // Timing
    answeredAt: {
      type: Date,
    },
    timeSpentSeconds: {
      type: Number,
      default: 0,
    },
    // Status
    status: {
      type: String,
      enum: ["pending", "pending_review", "answered", "skipped"],
      default: "pending",
    },
  },
  {
    timestamps: true,
  },
);

// Indexes for efficient queries
practiceAttemptSchema.index({ school: 1, student: 1, standard: 1 });
practiceAttemptSchema.index({ school: 1, student: 1, assignment: 1 });
practiceAttemptSchema.index({ school: 1, standard: 1, isCorrect: 1 });
practiceAttemptSchema.index({ student: 1, standard: 1, createdAt: -1 });
practiceAttemptSchema.index({ school: 1, session: 1, createdAt: -1 });

// Difficulty weights for weighted scoring (easy: 1x, medium: 1.5x, hard: 2x)
const DIFFICULTY_WEIGHTS = { easy: 1, medium: 1.5, hard: 2 };
const DEFAULT_STREAK_REQUIRED = 3;
const DECAY_DAYS = 14; // After this many days without practice, mastered standards get needsReview

function getWeight(difficulty) {
  return DIFFICULTY_WEIGHTS[difficulty] ?? 1;
}

/**
 * Compute current streak (consecutive correct from most recent) from sorted attempts (newest first).
 */
function computeCurrentStreak(attempts) {
  let streak = 0;
  for (const a of attempts) {
    if (a.isCorrect) streak++;
    else break;
  }
  return streak;
}

/**
 * Compute best streak (max consecutive correct) in attempts (newest first).
 */
function computeBestStreak(attempts) {
  let best = 0;
  let current = 0;
  for (const a of attempts) {
    if (a.isCorrect) current++;
    else {
      best = Math.max(best, current);
      current = 0;
    }
  }
  return Math.max(best, current);
}

/**
 * Static: Calculate mastery with lifetime stats, rolling window, weighted scoring, and consistency.
 * Returns { lifetimeStats, rollingWindowStats, masteryStatus, isMastered, masteredAt, needsReview, confidenceScore, needsMore }
 * Plus backward-compat: totalAttempts (lifetime), correctCount (rolling), percentage (rolling weighted %).
 */
practiceAttemptSchema.statics.calculateMastery = async function (
  studentId,
  standardId,
  threshold = 80,
  minQuestions = 5,
  streakRequired = DEFAULT_STREAK_REQUIRED,
  schoolId = null,
  assignmentIds = null,
) {
  const MasteryRecord = (await import("./MasteryRecord.js")).default;

  const scopedAssignmentIds = Array.isArray(assignmentIds)
    ? assignmentIds.filter(Boolean)
    : [];
  const hasAssignmentScope = scopedAssignmentIds.length > 0;

  const attemptQuery = {
    student: studentId,
    standard: standardId,
    status: "answered",
  };
  if (schoolId) attemptQuery.school = schoolId;
  if (hasAssignmentScope) attemptQuery.assignment = { $in: scopedAssignmentIds };

  const allAnswered = await this.find(attemptQuery)
    .sort({ createdAt: -1 })
    .select("isCorrect difficulty createdAt")
    .lean();

  const windowSize = Math.max(minQuestions, 10);
  const windowAttempts = allAnswered.slice(0, windowSize);

  // Lifetime stats
  const totalAttemptsAllTime = allAnswered.length;
  const totalCorrectAllTime = allAnswered.filter((a) => a.isCorrect).length;
  const lifetimeStats = {
    totalAttempts: totalAttemptsAllTime,
    correctCount: totalCorrectAllTime,
    percentage:
      totalAttemptsAllTime > 0
        ? Math.round((totalCorrectAllTime / totalAttemptsAllTime) * 100)
        : 0,
  };

  // Rolling window: weighted score
  let windowWeightedScore = 0;
  let windowWeightedMax = 0;
  windowAttempts.forEach((a) => {
    const w = getWeight(a.difficulty);
    windowWeightedMax += w;
    if (a.isCorrect) windowWeightedScore += w;
  });
  const windowCorrect = windowAttempts.filter((a) => a.isCorrect).length;
  const weightedPercentage =
    windowWeightedMax > 0
      ? Math.round((windowWeightedScore / windowWeightedMax) * 100)
      : 0;
  const simplePercentage =
    windowAttempts.length > 0
      ? Math.round((windowCorrect / windowAttempts.length) * 100)
      : 0;
  const currentStreak = computeCurrentStreak(windowAttempts);
  const bestStreak = computeBestStreak(allAnswered);
  const meetsStreak = currentStreak >= streakRequired;

  const rollingWindowStats = {
    windowAttempts: windowAttempts.length,
    windowCorrect,
    percentage: simplePercentage,
    weightedScore: Math.round(windowWeightedScore * 10) / 10,
    weightedMax: Math.round(windowWeightedMax * 10) / 10,
    weightedPercentage,
    currentStreak,
    bestStreak,
    meetsStreak,
  };

  // Persisted record (for sticky mastery and decay)
  let record = null;
  if (!hasAssignmentScope) {
    const recordQuery = { student: studentId, standard: standardId };
    if (schoolId) recordQuery.school = schoolId;
    record = await MasteryRecord.findOne(recordQuery).lean();
  }
  const now = new Date();
  const lastPracticed = record?.lastPracticedAt
    ? new Date(record.lastPracticedAt)
    : null;
  const decayCutoff = new Date(
    now.getTime() - DECAY_DAYS * 24 * 60 * 60 * 1000,
  );
  const isDecayed =
    record?.isMastered &&
    !record?.needsReview &&
    lastPracticed &&
    lastPracticed < decayCutoff;

  let masteryStatus = "not_started";
  let isMastered = false;
  let masteredAt = record?.masteredAt || null;
  let needsReview = !!record?.needsReview || isDecayed;

  if (totalAttemptsAllTime === 0) {
    masteryStatus = "not_started";
  } else if (record?.isMastered && !needsReview) {
    masteryStatus = "mastered";
    isMastered = true;
  } else if (record?.isMastered && needsReview) {
    masteryStatus = "needs_review";
    isMastered = false; // treat as "needs practice" for UI actions
  } else {
    // Not yet mastered (or was and now in review): check if they qualify
    const meetsThreshold =
      windowAttempts.length >= minQuestions &&
      weightedPercentage >= threshold &&
      meetsStreak;
    if (meetsThreshold) {
      masteryStatus = "mastered";
      isMastered = true;
      // Caller will persist; we don't write here
    } else {
      masteryStatus = "in_progress";
    }
  }

  // Significant drop: if they had been mastered and rolling drops below 50%, mark needsReview (caller will persist)
  if (
    record?.isMastered &&
    !record?.needsReview &&
    !isDecayed &&
    windowAttempts.length >= 3 &&
    weightedPercentage < 50
  ) {
    needsReview = true;
    masteryStatus = "needs_review";
    isMastered = false;
  }

  // Confidence score 0–100 for UI progress bar (based on rolling performance and streak)
  let confidenceScore = 0;
  if (windowAttempts.length >= minQuestions) {
    confidenceScore = Math.min(
      100,
      Math.round(weightedPercentage * 0.85 + (meetsStreak ? 15 : 0)),
    );
  } else {
    confidenceScore = Math.round(
      (windowAttempts.length / minQuestions) * (weightedPercentage / 100) * 70,
    );
  }
  if (isMastered) confidenceScore = 100;

  const needsMore =
    windowAttempts.length < minQuestions
      ? minQuestions - windowAttempts.length
      : 0;

  return {
    lifetimeStats,
    rollingWindowStats,
    masteryStatus,
    isMastered,
    masteredAt,
    needsReview,
    confidenceScore,
    needsMore,
    bestStreak,
    // Backward compatibility and concise display
    totalAttempts: lifetimeStats.totalAttempts,
    correctCount: rollingWindowStats.windowCorrect,
    percentage: rollingWindowStats.weightedPercentage,
  };
};

/**
 * Static: Get overall progress for a student across all standards
 */
practiceAttemptSchema.statics.getStudentProgress = async function (
  studentId,
  assignmentIds = [],
) {
  const match = {
    student: new mongoose.Types.ObjectId(studentId),
    status: "answered",
  };
  if (assignmentIds.length > 0) {
    match.assignment = {
      $in: assignmentIds.map((id) => new mongoose.Types.ObjectId(id)),
    };
  }

  const result = await this.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$standard",
        totalAttempts: { $sum: 1 },
        correctCount: { $sum: { $cond: ["$isCorrect", 1, 0] } },
        lastAttemptDate: { $max: "$createdAt" },
      },
    },
    {
      $project: {
        standard: "$_id",
        totalAttempts: 1,
        correctCount: 1,
        percentage: {
          $round: [
            {
              $multiply: [
                { $divide: ["$correctCount", "$totalAttempts"] },
                100,
              ],
            },
            0,
          ],
        },
        lastAttemptDate: 1,
      },
    },
  ]);

  return result;
};

// Apply tenant isolation plugin
practiceAttemptSchema.plugin(tenantIsolationPlugin);

const PracticeAttempt = mongoose.model(
  "PracticeAttempt",
  practiceAttemptSchema,
);
export default PracticeAttempt;
