import mongoose from "mongoose";
import PracticeAttempt from "../models/PracticeAttempt.js";
import School from "../models/School.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import StandardAssignment from "../models/StandardAssignment.js";
import Student from "../models/Student.js";
import { classRosterFilter, classRostersFilter } from "../helpers/classRoster.js";
import PracticeSession from "../models/PracticeSession.js";
import PracticeIntegrityEvent from "../models/PracticeIntegrityEvent.js";
import MasteryRecord from "../models/MasteryRecord.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import standardsPracticeAIService from "../services/standardsPracticeAiService.js";
import {
  buildStandardsUpdateEmail,
  buildStandardsUpdateRow,
  resolveStandardsUpdateLanguage,
  selectStandardsUpdateEntries,
  standardsUpdateAveragePercentage,
} from "../services/standardsUpdateEmailService.js";
import { teacherSenderPolicy } from "../services/senderPolicy.js";
import { sendTransactionalEmail } from "../services/transactionalEmailService.js";
import {
  generateGrammarQuestion,
  normalizeGrammarLevels,
} from "../services/grammarAssessmentService.js";
import { scheduleFromAttempt } from "../services/reviewSchedulerService.js";
import { upsertInterventionCase } from "../services/interventionQueueService.js";
import notificationService from "../services/notificationService.js";
import { fillMissingPassages } from "../services/assessment/passageService.js";
import { gradePracticeAnswer } from "../services/practiceAnswerGrading.js";
import { renderStudentResultReportHtml } from "../services/studentResultReportService.js";
import {
  buildServedQuestion,
  buildUpNext,
  presentQuestion,
  repairOptions,
} from "../services/practiceServing.js";
import { describeAnswerParts, describeObjectiveAnswer } from "../services/assessment/answerFormat.js";
import {
  buildAssessmentScore,
  countAssessmentAttempts,
  getAssessmentConfig,
  percentageToScale4,
  refreshAssessmentGradebookTotals,
} from "../services/assessment/gradebookTotals.js";
import { applyAttemptOverride, attemptOverrideVerdict } from "../services/assessment/attemptOverride.js";
import {
  ATTEMPT_SCORE_FIELDS,
  attemptEarnedScore,
  attemptVerdict,
  STUDENT_MARK_FIELDS,
  studentAttemptMark,
  summarizeAttemptScores,
} from "../services/assessment/attemptScore.js";
import { describeChoiceAnswer } from "../services/assessment/attemptReviewView.js";
import { isAssessmentResultVisible } from "../services/assessment/resultVisibility.js";
import { syncGeneralTestGrade } from "../services/generalTestGradebookService.js";
import { loadSupportLocks } from "../services/curriculumLoop/supportRecheckLock.js";
import { supportSettleService } from "../services/curriculumLoop/supportSettleService.js";
import {
  approveInAppQuizStudent,
  approveSuggestedInAppQuizStudents,
  gradeAllInAppQuizStudents,
  gradeInAppQuizStudent,
  listInAppQuizReviews,
} from "../services/inAppQuizGradingService.js";
import { getCategories, resolveCurrentSemester } from "../services/gradebookConfigService.js";
import { getParentLinkedStudents } from "../services/parentDashboardService.js";
import { describeStudentResponse } from "../services/assessment/studentPresentationService.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import logger from "../utils/logger.js";
import {
  percentageToScaleLevel,
  isValidManualScore,
  computeEffectiveScore,
  SCALE_LEVELS,
} from "../utils/sbrScaleUtils.js";
import {
  getClassIdsForAcademicYear,
  isClassInAcademicYear,
  resolveAcademicYearForRequest,
} from "../helpers/academicYearScope.js";
import {
  getTeacherAssignments,
  getTeacherClassIds,
  isTeacherAuthorizedForClassSubject,
  resolveTeacherProfile,
} from "../helpers/teacherScoping.js";
import {
  QUESTION_TYPES,
  DIFFICULTIES,
  GRAMMAR_LEVELS,
  generateQuestionResponseSchema,
  submitAnswerResponseSchema,
  integrityEventSchema,
} from "../schemas/practiceSchemas.js";
import { AI_GENERATED_QUESTION_TYPES } from "../constants/practiceQuestionTypes.js";
import {
  buildPracticePlan,
  loadConsumedAttempts,
  loadPracticeProgress,
  loadPracticeSessions,
  matchLocksToPractice,
  nextAssessmentQuestion,
  summarizePracticeSessions,
} from "../services/practicePlan.js";
import { wasAskedIn } from "../utils/questionIdentity.js";
import { findQuestionProblem, withoutCode } from "../utils/questionQuality.js";
import {
  ASSESSMENT_KIND,
  deriveAssessmentKind,
} from "../utils/assessmentKind.js";
import { normalizeGradebookCategoryKey } from "../utils/gradebookCategories.js";
import { isWithinAvailability } from "../utils/practiceAvailability.js";

const DEFAULT_PRACTICE_CONFIG = {
  sessionType: "practice",
  questionLimit: null,
  timeLimitSeconds: null,
  allowedQuestionTypes: QUESTION_TYPES,
  allowedDifficulties: DIFFICULTIES,
  enableGrammarLeveling: false,
  grammarLevels: [],
  availability: { startAt: null, endAt: null },
  lockStudentOptions: false,
};

// The taking screen shows where the assessment counts, so the header travels
// with the question response instead of costing an extra read per question.
const buildSessionAssignmentHeader = (assignment, practiceConfig = {}) => ({
  title:
    withoutCode(assignment.title, assignment.standard?.code) ||
    withoutCode(assignment.standard?.name, assignment.standard?.code) ||
    null,
  assessmentKind: deriveAssessmentKind(assignment, assignment.standard),
  gradebookCategory:
    normalizeGradebookCategoryKey(assignment.gradebookCategory) || null,
  gradebookMarks:
    practiceConfig.sessionType === "assessment"
      ? Number(assignment.assessmentConfig?.maxMarks) || null
      : null,
  academicYear: assignment.academicYear || assignment.class?.academicYear || null,
  sessionType: practiceConfig.sessionType || null,
});

/** The final mark, only when the student may see it. */
const readResult = (entry, isVisible) =>
  isVisible && Number.isFinite(entry?.score) && Number.isFinite(entry?.maxScore)
    ? { score: entry.score, maxScore: entry.maxScore }
    : null;

const normalizeSemester = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  const semester = Math.trunc(parsed);
  return [1, 2].includes(semester) ? semester : null;
};

const resolveSemesterForRequest = async (req) => {
  if (req?.query?.period === "full_year" || req?.body?.period === "full_year")
    return null;
  const fromQuery = normalizeSemester(req?.query?.semester);
  if (fromQuery) return fromQuery;
  const fromBody = normalizeSemester(req?.body?.semester);
  if (fromBody) return fromBody;
  const fromHeader = normalizeSemester(req?.headers?.["x-semester"]);
  if (fromHeader) return fromHeader;
  return resolveCurrentSemester(req.schoolId, req.school);
};

const DIFFICULTY_RANK = {
  easy: 1,
  medium: 2,
  hard: 3,
};

const getAssignmentPracticeConfig = (assignment) => {
  const cfg = assignment?.practiceConfig || {};
  const sanitizeAllowedValues = (values, allowed) => {
    if (!Array.isArray(values)) return [];
    const unique = [...new Set(values.map((value) => String(value || "")))];
    return unique.filter((value) => allowed.includes(value));
  };

  const allowedQuestionTypes = sanitizeAllowedValues(
    cfg.allowedQuestionTypes,
    QUESTION_TYPES,
  );
  const allowedDifficulties = sanitizeAllowedValues(
    cfg.allowedDifficulties,
    DIFFICULTIES,
  );
  const allowedGrammarLevels = sanitizeAllowedValues(
    cfg.grammarLevels,
    GRAMMAR_LEVELS,
  );
  const enableGrammarLeveling = Boolean(cfg.enableGrammarLeveling);

  return {
    sessionType: cfg.sessionType || DEFAULT_PRACTICE_CONFIG.sessionType,
    questionLimit: cfg.questionLimit ?? DEFAULT_PRACTICE_CONFIG.questionLimit,
    timeLimitSeconds:
      cfg.timeLimitSeconds ?? DEFAULT_PRACTICE_CONFIG.timeLimitSeconds,
    allowedQuestionTypes:
      allowedQuestionTypes.length > 0
        ? allowedQuestionTypes
        : DEFAULT_PRACTICE_CONFIG.allowedQuestionTypes,
    allowedDifficulties:
      allowedDifficulties.length > 0
        ? allowedDifficulties
        : DEFAULT_PRACTICE_CONFIG.allowedDifficulties,
    enableGrammarLeveling,
    grammarLevels: enableGrammarLeveling
      ? allowedGrammarLevels.length > 0
        ? allowedGrammarLevels
        : [...GRAMMAR_LEVELS]
      : [],
    availability: {
      startAt: cfg.availability?.startAt || null,
      endAt: cfg.availability?.endAt || null,
    },
    lockStudentOptions:
      cfg.lockStudentOptions ?? DEFAULT_PRACTICE_CONFIG.lockStudentOptions,
  };
};

const getAssignmentScopedMasteryMinQuestions = (assignment) => {
  const questionLimit = Number(
    getAssignmentPracticeConfig(assignment)?.questionLimit,
  );
  if (Number.isFinite(questionLimit) && questionLimit > 0) {
    return Math.max(1, Math.trunc(questionLimit));
  }

  const standardMinQuestions = Number(
    assignment?.standard?.masteryMinQuestions,
  );
  if (Number.isFinite(standardMinQuestions) && standardMinQuestions > 0) {
    return Math.max(1, Math.trunc(standardMinQuestions));
  }

  return 5;
};

const calculateTimeRemaining = (session) => {
  if (!session?.timeLimitSeconds) return null;
  const elapsedSeconds = Math.floor(
    (Date.now() - new Date(session.startedAt).getTime()) / 1000,
  );
  return Math.max(session.timeLimitSeconds - elapsedSeconds, 0);
};

const buildSessionInfo = (session, { hideCorrectness = false } = {}) => {
  if (!session) return null;
  const timeRemainingSeconds = calculateTimeRemaining(session);
  return {
    id: session._id.toString(),
    sessionType: session.sessionType,
    questionLimit: session.questionLimit ?? null,
    timeLimitSeconds: session.timeLimitSeconds ?? null,
    timeRemainingSeconds,
    status: session.status,
    questionsAnswered: session.questionsAnswered || 0,
    correctCount: hideCorrectness ? null : session.correctCount || 0,
  };
};

const normalizeTrueFalseAnswer = (value) => {
  const raw = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (!raw) return null;
  if (
    raw === "true" ||
    raw === "t" ||
    raw === "yes" ||
    raw === "y" ||
    raw === "1"
  ) {
    return "True";
  }
  if (
    raw === "false" ||
    raw === "f" ||
    raw === "no" ||
    raw === "n" ||
    raw === "0"
  ) {
    return "False";
  }
  return null;
};

const resolveDisplayAnswer = (correctAnswer, questionOptions = []) => {
  const directTrueFalse = normalizeTrueFalseAnswer(correctAnswer);
  if (directTrueFalse) return directTrueFalse;

  const normalized = (correctAnswer || "").trim().toUpperCase();
  const option =
    Array.isArray(questionOptions) &&
    questionOptions.find(
      (item) => (item?.label || "").trim().toUpperCase() === normalized,
    );

  if (option?.text) {
    const optionTextTrueFalse = normalizeTrueFalseAnswer(option.text);
    if (optionTextTrueFalse) return optionTextTrueFalse;
    const normalizedLabel = String(option.label || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const normalizedText = String(option.text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    if (normalizedLabel && normalizedLabel === normalizedText) {
      return option.text;
    }
    return `${option.label}. ${option.text}`;
  }
  return correctAnswer;
};

const computeRecentPerformance = (attempts = []) => {
  let correctStreak = 0;
  let incorrectStreak = 0;

  for (const attempt of attempts) {
    if (attempt.isCorrect) correctStreak += 1;
    else break;
  }

  for (const attempt of attempts) {
    if (!attempt.isCorrect) incorrectStreak += 1;
    else break;
  }

  return {
    correctStreak,
    incorrectStreak,
    lastWasCorrect: attempts.length > 0 ? attempts[0].isCorrect : null,
  };
};

const CONTEXT_STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "for",
  "with",
  "this",
  "that",
  "which",
  "what",
  "when",
  "where",
  "why",
  "how",
  "from",
  "your",
  "you",
  "student",
]);

const normalizeFingerprintSource = (text = "") =>
  String(text || "")
    .toLowerCase()
    .replace(/[`*_#>\-~]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const buildQuestionFingerprint = (text = "") =>
  normalizeFingerprintSource(text)
    .split(" ")
    .filter((token) => token && !CONTEXT_STOP_WORDS.has(token))
    .slice(0, 40)
    .join(" ");

const tokenizeForSemanticCheck = (text = "") =>
  normalizeFingerprintSource(text)
    .split(" ")
    .filter((token) => token && !CONTEXT_STOP_WORDS.has(token));

const semanticSimilarity = (leftText = "", rightText = "") => {
  const leftSet = new Set(tokenizeForSemanticCheck(leftText));
  const rightSet = new Set(tokenizeForSemanticCheck(rightText));
  if (leftSet.size === 0 || rightSet.size === 0) return 0;
  let intersection = 0;
  leftSet.forEach((token) => {
    if (rightSet.has(token)) intersection += 1;
  });
  const union = leftSet.size + rightSet.size - intersection;
  return union > 0 ? intersection / union : 0;
};

const extractTopicFromQuestion = (text = "") => {
  const tokens = tokenizeForSemanticCheck(text).slice(0, 6);
  return tokens.length > 0 ? tokens.join(" ") : null;
};

const dedupeStrings = (items = [], limit = 5) => {
  const seen = new Set();
  const result = [];
  items.forEach((item) => {
    const clean = String(item || "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    if (result.length < limit) result.push(clean);
  });
  return result;
};

const parseCommaList = (value = "") =>
  String(value || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

const normalizeSortOrder = (value = "desc") =>
  String(value || "desc").toLowerCase() === "asc" ? "asc" : "desc";

const parsePositiveInt = (value, fallback) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.trunc(parsed));
};

const toTimeOrNull = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};

const resolveSbRowStatus = ({
  totalAttempts,
  masteryPercentage,
  threshold,
  minQuestions,
  submittedCount,
  releasedCount,
}) => {
  if (releasedCount > 0) return "released";
  if (submittedCount > 0) return "submitted";
  if (!totalAttempts) return "not_started";

  if (totalAttempts >= minQuestions && masteryPercentage >= threshold) {
    return "mastered";
  }

  if (totalAttempts >= minQuestions && masteryPercentage < threshold) {
    return "needs_review";
  }

  return "in_progress";
};

const buildSessionContextHints = (attempts = []) => {
  const previousQuestions = [];
  attempts.forEach((attempt) => {
    const questionText = String(attempt?.questionText || "").trim();
    if (!questionText) return;
    const isNearDuplicate = previousQuestions.some(
      (existing) => semanticSimilarity(existing, questionText) >= 0.9,
    );
    if (!isNearDuplicate) {
      previousQuestions.push(questionText);
    }
  });
  const previousQuestionFingerprints = dedupeStrings(
    previousQuestions.map((q) => buildQuestionFingerprint(q)).filter(Boolean),
    40,
  );
  const recentTopics = dedupeStrings(
    attempts
      .map(
        (attempt) =>
          attempt?.feedbackParts?.reviewTag ||
          extractTopicFromQuestion(attempt?.questionText || ""),
      )
      .filter(Boolean),
    5,
  );
  const recentMistakes = dedupeStrings(
    attempts
      .filter(
        (attempt) => attempt?.status === "answered" && !attempt?.isCorrect,
      )
      .flatMap((attempt) => {
        const missingConcepts = attempt?.feedbackParts?.conceptChecks?.missing;
        if (Array.isArray(missingConcepts) && missingConcepts.length > 0) {
          return missingConcepts;
        }
        const tag =
          attempt?.feedbackParts?.reviewTag ||
          extractTopicFromQuestion(attempt?.questionText || "");
        return tag ? [tag] : [];
      }),
    4,
  );

  const answeredAttempts = attempts.filter(
    (attempt) => attempt?.status === "answered",
  );
  const recentPerformance = computeRecentPerformance(
    answeredAttempts.map((attempt) => ({
      isCorrect: Boolean(attempt?.isCorrect),
    })),
  );
  const recentWindow = answeredAttempts.slice(0, 5);
  const recentCorrect = recentWindow.filter(
    (attempt) => attempt?.isCorrect,
  ).length;
  const recentAccuracy =
    recentWindow.length > 0
      ? Math.round((recentCorrect / recentWindow.length) * 100)
      : 0;
  const confidenceHint =
    recentWindow.length === 0
      ? "Build momentum with your first question."
      : recentAccuracy >= 80
        ? "You are showing strong confidence."
        : recentAccuracy >= 50
          ? "You are building confidence with practice."
          : "Focus on one key step at a time.";

  return {
    previousQuestions,
    previousQuestionFingerprints,
    recentTopics,
    recentMistakes,
    recentAccuracy,
    confidenceHint,
    correctStreak: recentPerformance.correctStreak,
    incorrectStreak: recentPerformance.incorrectStreak,
  };
};

const resolveHighestDifficulty = (current, incoming) => {
  if (!incoming || !DIFFICULTY_RANK[incoming]) return current || null;
  if (!current || !DIFFICULTY_RANK[current]) return incoming;
  return DIFFICULTY_RANK[incoming] > DIFFICULTY_RANK[current]
    ? incoming
    : current;
};

const resolveProgressStatus = (mastery) => {
  if (!mastery) return "not_started";
  if (mastery?.masteryStatus === "needs_review" || mastery?.needsReview)
    return "needs_review";
  if (mastery?.isMastered) return "mastered";
  if ((mastery?.totalAttempts || 0) > 0) return "in_progress";
  return "not_started";
};

const getProgressSummaryFromRows = (rows = [], accessor) => {
  const summary = {
    total: rows.length,
    mastered: 0,
    inProgress: 0,
    notStarted: 0,
    needsReview: 0,
    unavailable: 0,
  };
  rows.forEach((row) => {
    const status = accessor(row);
    if (status === "mastered") summary.mastered += 1;
    else if (status === "needs_review") summary.needsReview += 1;
    else if (status === "in_progress") summary.inProgress += 1;
    else if (status === "unavailable") summary.unavailable += 1;
    else summary.notStarted += 1;
  });
  return summary;
};

const getPublishedQuestionPool = async ({ schoolId, assignmentId }) => {
  const pool = await StandardQuestionPool.findOne({
    school: schoolId,
    assignment: assignmentId,
    status: "published",
    isActive: true,
  })
    .select("questions generatedQuestionCount currentVersion status")
    .lean();
  if (!pool) return pool;
  return {
    ...pool,
    questions: await fillMissingPassages({
      schoolId,
      assignmentId,
      questions: pool.questions || [],
    }),
  };
};

// Grammar practice without a stored pool draws from a small built-in bank, so
// look through it for a question this student has not answered yet.
const GRAMMAR_BANK_LOOKUPS = 60;
const generateUnseenGrammarQuestion = ({ consumedAttempts, levels, seed, ...options }) => {
  for (let step = 0; step < GRAMMAR_BANK_LOOKUPS; step += 1) {
    const index = consumedAttempts.length + step;
    const question = generateGrammarQuestion({
      ...options,
      levels,
      preferredLevel: levels.length > 0 ? levels[index % levels.length] : null,
      index,
      seed: `${seed}|${index + 1}|runtime`,
    });
    if (
      question &&
      !consumedAttempts.some((attempt) => wasAskedIn(question, attempt))
    ) {
      return question;
    }
  }
  return null;
};

/** An opened question that must not be shown again: filler, or already answered. */
const isStalePracticeAttempt = (attempt, { consumedAttempts, standardCode }) =>
  Boolean(findQuestionProblem(attempt, { standardCode })) ||
  consumedAttempts.some((answered) =>
    wasAskedIn({ ...attempt.toObject(), _id: attempt.questionId }, answered),
  );

// What a student's screen may know about the session so far. Topics and
// mistakes stay on the server, where teachers' interventions use them.
const buildStudentSessionContext = (sessionContext) => ({
  confidenceHint: sessionContext.confidenceHint,
  recentAccuracy: sessionContext.recentAccuracy,
  correctStreak: sessionContext.correctStreak,
  incorrectStreak: sessionContext.incorrectStreak,
});

const upsertAssessmentGradebookProgress = async ({
  schoolId,
  assignment,
  studentId,
  sessionId = null,
  status = "in_progress",
  submittedAt = null,
  releasedAt = null,
}) => {
  const { totalAnswered, correctCount, pendingReviewCount, earnedScore } =
    await countAssessmentAttempts({
      schoolId,
      assignmentId: assignment._id,
      studentId,
      sessionId,
    });
  const assessmentConfig = getAssessmentConfig(assignment);
  const { score, percentage } = buildAssessmentScore({
    correctCount,
    totalAnswered,
    earnedScore,
    maxMarks: assessmentConfig.maxMarks,
  });

  const update = {
    standard: assignment.standard?._id || assignment.standard,
    class: assignment.class?._id || assignment.class,
    subject: assignment.subject?._id || assignment.subject,
    academicYear: assignment.academicYear || null,
    semester: assignment.semester || null,
    session: sessionId || null,
    status,
    totalAnswered,
    correctCount,
    score,
    maxScore: assessmentConfig.maxMarks,
    percentage,
    effectiveScore: Number.isFinite(percentage)
      ? percentageToScale4(percentage)
      : null,
    metadata: {
      passMarks: assessmentConfig.passMarks,
      resultsVisibility: assessmentConfig.resultsVisibility,
      resultsReleaseAt: assessmentConfig.resultsReleaseAt || null,
      pendingReviewCount,
      tabSwitchCount: await PracticeSession.findOne({
        school: schoolId,
        student: studentId,
        assignment: assignment._id,
        ...(sessionId ? { _id: sessionId } : {}),
      })
        .sort({ createdAt: -1 })
        .select("tabSwitchCount")
        .lean()
        .then((s) => s?.tabSwitchCount || 0),
    },
  };
  if (submittedAt) {
    update.submittedAt = submittedAt;
  }
  if (releasedAt) {
    update.releasedAt = releasedAt;
  }

  // If a manual score already exists, preserve it as effective score
  const existingEntry = await StandardsGradebookEntry.findOne({
    school: schoolId,
    assignment: assignment._id,
    student: studentId,
  })
    .select("manualScore isManualEntry")
    .lean();

  if (existingEntry?.isManualEntry && existingEntry.manualScore != null) {
    update.effectiveScore = existingEntry.manualScore;
  }

  const savedEntry = await StandardsGradebookEntry.findOneAndUpdate(
    { school: schoolId, assignment: assignment._id, student: studentId },
    { $set: update },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  // A released General test also lands in its gradebook category, from the same
  // row that feeds the standards gradebook, so the two never disagree.
  await syncGeneralTestGrade({
    schoolId,
    assignment,
    entry: savedEntry,
  });

  return savedEntry;
};

// A result that counts on the report card can finish a student's support. It
// never throws: the result itself is already saved. A student does not wait
// for it; a teacher does, so their next page is up to date.
const settleSupport = (req, assignmentId) =>
  supportSettleService.settleAfterQuiz({
    schoolId: req.schoolId,
    school: req.school,
    assignmentId,
    actorId: req.user?._id,
  });

const finalizeAssessmentSessionProgress = async ({
  schoolId,
  assignment,
  studentId,
  session,
  closedAt = new Date(),
}) => {
  if (!assignment || !studentId || !session) return null;

  const assessmentConfig = getAssessmentConfig(assignment);
  const shouldReleaseNow = assessmentConfig.resultsVisibility === "immediate";
  const targetStatus = shouldReleaseNow ? "released" : "submitted";

  const existingEntry = await StandardsGradebookEntry.findOne({
    school: schoolId,
    assignment: assignment._id,
    student: studentId,
  })
    .select("status submittedAt releasedAt")
    .lean();

  const submittedAt = existingEntry?.submittedAt || closedAt;
  const releasedAt = shouldReleaseNow
    ? existingEntry?.releasedAt || submittedAt
    : null;

  const entry = await upsertAssessmentGradebookProgress({
    schoolId,
    assignment,
    studentId,
    sessionId: session._id,
    status: targetStatus,
    submittedAt: existingEntry?.submittedAt ? null : submittedAt,
    releasedAt:
      shouldReleaseNow && !existingEntry?.releasedAt ? releasedAt : null,
  });
  if (entry.metadata?.pendingReviewCount > 0 && entry.status === "released") {
    return StandardsGradebookEntry.findByIdAndUpdate(
      entry._id,
      { $set: { status: "submitted", releasedAt: null } },
      { new: true },
    );
  }
  return entry;
};

const getYearScopedClassIds = async (req, candidateClassIds = null) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const classIds = await getClassIdsForAcademicYear({
    schoolId: req.schoolId,
    academicYear: effectiveAcademicYear,
    candidateClassIds,
  });
  return {
    effectiveAcademicYear,
    classIds,
  };
};

const ensureTeacherCanAccessAssignment = async (req, assignment) => {
  if (req.user?.role !== "teacher") return true;
  const teacher = await resolveTeacherProfile(req);
  if (!teacher) return false;

  if (
    assignment?.teacher &&
    assignment.teacher.toString() === teacher._id.toString()
  ) {
    return true;
  }

  const classId = assignment?.class?._id || assignment?.class;
  const subjectId = assignment?.subject?._id || assignment?.subject;
  if (!classId || !subjectId) return false;

  return isTeacherAuthorizedForClassSubject(teacher._id, classId, subjectId);
};

const ensureTeacherCanAccessClass = async (req, classId) => {
  if (req.user?.role !== "teacher") return true;
  const teacher = await resolveTeacherProfile(req);
  if (!teacher) return false;
  const teacherClassIds = await getTeacherClassIds(teacher._id);
  const classIdSet = new Set(teacherClassIds.map((id) => id.toString()));
  return classIdSet.has(String(classId || ""));
};

const ensureTeacherCanAccessClassSubject = async (req, classId, subjectId) => {
  if (req.user?.role !== "teacher") return true;
  const teacher = await resolveTeacherProfile(req);
  if (!teacher) return false;
  return isTeacherAuthorizedForClassSubject(teacher._id, classId, subjectId);
};

const getYearScopedAssignmentIds = async ({
  schoolId,
  classIds = [],
  standardId = null,
  semester = null,
}) => {
  if (!Array.isArray(classIds) || classIds.length === 0) return [];

  const query = {
    school: schoolId,
    isActive: true,
    class: { $in: classIds },
  };
  if (standardId) query.standard = standardId;
  const normalizedSemester = normalizeSemester(semester);
  if (normalizedSemester) {
    query.$or = [
      { semester: normalizedSemester },
      { semester: { $exists: false } },
      { semester: null },
    ];
  }

  const assignments = await StandardAssignment.find(query).select("_id").lean();
  return assignments.map((item) => item._id);
};

const upsertMasteryRecord = async (
  query,
  existing,
  mastery,
  recentDifficulty,
) => {
  const now = new Date();

  const isMastered = Boolean(mastery?.isMastered);
  const needsReview = Boolean(mastery?.needsReview);
  const lifetimeStats = mastery?.lifetimeStats || {};
  const rollingStats = mastery?.rollingWindowStats || {};
  const masteredAt = isMastered
    ? mastery?.masteredAt || existing?.masteredAt || now
    : existing?.masteredAt || null;
  const highestDifficultyPassed = resolveHighestDifficulty(
    existing?.highestDifficultyPassed,
    isMastered ? recentDifficulty : null,
  );

  await MasteryRecord.findOneAndUpdate(
    query,
    {
      $set: {
        isMastered,
        masteredAt,
        totalAttemptsAllTime:
          lifetimeStats.totalAttempts ?? mastery?.totalAttempts ?? 0,
        totalCorrectAllTime:
          lifetimeStats.correctCount ?? mastery?.correctCount ?? 0,
        currentStreak: rollingStats.currentStreak ?? 0,
        bestStreak: rollingStats.bestStreak ?? mastery?.bestStreak ?? 0,
        highestDifficultyPassed,
        lastPracticedAt: now,
        needsReview,
        reviewSuggestedAt: needsReview ? now : null,
      },
      $setOnInsert: query,
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );
};

/** Accuracy threshold to progress to next difficulty; below this on current level = remediate */
const ACCURACY_TO_PROGRESS = 80;
const ACCURACY_REMEDIATE_BELOW = 50;
const ACCURACY_WINDOW = 15;

/**
 * Adaptive difficulty: >80% on current level → move up; <50% → move down (remediation).
 * Falls back to recent 3 correct/incorrect for small samples.
 */
const getNextDifficulty = (current, allowed, recentAttempts) => {
  const order = DIFFICULTIES.filter((d) => allowed.includes(d));
  if (order.length === 0) return current || "medium";

  const recent = recentAttempts.slice(0, ACCURACY_WINDOW);
  const byDifficulty = {
    easy: { total: 0, correct: 0 },
    medium: { total: 0, correct: 0 },
    hard: { total: 0, correct: 0 },
  };
  recent.forEach((a) => {
    if (byDifficulty[a.difficulty]) {
      byDifficulty[a.difficulty].total += 1;
      if (a.isCorrect) byDifficulty[a.difficulty].correct += 1;
    }
  });

  let index = order.indexOf(current);
  if (index === -1) index = Math.floor(order.length / 2);
  const level = order[index];
  const stats = byDifficulty[level];
  const accuracy =
    stats.total >= 3 ? (stats.correct / stats.total) * 100 : null;

  if (stats.total >= 3 && accuracy !== null) {
    if (accuracy >= ACCURACY_TO_PROGRESS && index < order.length - 1) {
      return order[index + 1];
    }
    if (accuracy < ACCURACY_REMEDIATE_BELOW && index > 0) {
      return order[index - 1];
    }
  }

  const fallbackRecent = recentAttempts.slice(0, 3);
  const correctCount = fallbackRecent.filter((a) => a.isCorrect).length;
  const incorrectCount = fallbackRecent.length - correctCount;
  if (correctCount >= 2 && index < order.length - 1) return order[index + 1];
  if (incorrectCount >= 2 && index > 0) return order[index - 1];
  return order[index];
};

const pickQuestionType = (allowed, recentAttempts) => {
  if (allowed.length === 1) return allowed[0];
  const stats = allowed.reduce((acc, type) => {
    acc[type] = { total: 0, correct: 0 };
    return acc;
  }, {});

  recentAttempts.forEach((attempt) => {
    if (stats[attempt.questionType]) {
      stats[attempt.questionType].total += 1;
      if (attempt.isCorrect) stats[attempt.questionType].correct += 1;
    }
  });

  const recentTypeCounts = recentAttempts.slice(0, 4).reduce((acc, attempt) => {
    if (attempt?.questionType) {
      acc[attempt.questionType] = (acc[attempt.questionType] || 0) + 1;
    }
    return acc;
  }, {});

  let chosen = allowed[0];
  let lowestScore = Number.POSITIVE_INFINITY;
  allowed.forEach((type) => {
    const total = stats[type].total;
    const accuracy = total > 0 ? (stats[type].correct / total) * 100 : 0;
    const repetitionPenalty = (recentTypeCounts[type] || 0) * 8;
    const score = accuracy + repetitionPenalty;
    if (score < lowestScore) {
      lowestScore = score;
      chosen = type;
    }
  });

  return chosen;
};

const resolveQuestionSettings = ({
  requestedDifficulty,
  requestedQuestionType,
  config,
  recentAttempts,
}) => {
  const allowedTypes = (() => {
    const configured =
      Array.isArray(config.allowedQuestionTypes) &&
      config.allowedQuestionTypes.length > 0
        ? config.allowedQuestionTypes
        : DEFAULT_PRACTICE_CONFIG.allowedQuestionTypes;
    // A live student question is generated here, so only ask for the types an authoring
    // path can actually produce. Teacher-published pool questions carry the other types.
    const generationSafe = configured.filter((type) =>
      AI_GENERATED_QUESTION_TYPES.includes(type),
    );
    return generationSafe.length > 0
      ? generationSafe
      : AI_GENERATED_QUESTION_TYPES;
  })();
  const allowedDifficulties =
    Array.isArray(config.allowedDifficulties) &&
    config.allowedDifficulties.length > 0
      ? config.allowedDifficulties
      : DEFAULT_PRACTICE_CONFIG.allowedDifficulties;

  // Prefer student's chosen question type when options are not locked and type is allowed.
  let questionType = allowedTypes[0];
  if (
    !config.lockStudentOptions &&
    requestedQuestionType &&
    allowedTypes.includes(requestedQuestionType)
  ) {
    questionType = requestedQuestionType;
  } else {
    questionType = pickQuestionType(allowedTypes, recentAttempts);
  }

  let baseDifficulty = "medium";
  if (
    !config.lockStudentOptions &&
    requestedDifficulty &&
    allowedDifficulties.includes(requestedDifficulty)
  ) {
    baseDifficulty = requestedDifficulty;
  } else if (allowedDifficulties.includes("medium")) {
    baseDifficulty = "medium";
  } else {
    baseDifficulty = allowedDifficulties[0] || "medium";
  }

  const difficulty = getNextDifficulty(
    baseDifficulty,
    allowedDifficulties,
    recentAttempts,
  );
  const order = DIFFICULTIES.filter((d) => allowedDifficulties.includes(d));
  const wasRemediated =
    order.indexOf(difficulty) < order.indexOf(baseDifficulty);
  return { questionType, difficulty, suggestRemediation: wasRemediated };
};

const resolvePreferredTrueFalseAnswer = (
  recentAttempts = [],
  attemptNumber = 1,
) => {
  const trueFalseAttempts = recentAttempts.filter(
    (attempt) => attempt?.questionType === "true_false",
  );
  const trueCount = trueFalseAttempts.filter(
    (attempt) => normalizeTrueFalseAnswer(attempt?.correctAnswer) === "True",
  ).length;
  const falseCount = trueFalseAttempts.filter(
    (attempt) => normalizeTrueFalseAnswer(attempt?.correctAnswer) === "False",
  ).length;

  if (trueCount > falseCount) return "False";
  if (falseCount > trueCount) return "True";
  return Number(attemptNumber) % 2 === 0 ? "False" : "True";
};

const resolveActiveSession = async ({
  studentId,
  assignment,
  config,
  schoolId,
  plan = null,
  existing: knownSession = null,
}) => {
  const existing =
    knownSession ||
    (await PracticeSession.findOne({
      student: studentId,
      assignment: assignment._id,
      status: "active",
    }).sort({ createdAt: -1 }));

  const now = new Date();
  if (existing) {
    const timeRemaining = calculateTimeRemaining(existing);
    if (existing.timeLimitSeconds && timeRemaining === 0) {
      existing.status = "expired";
      existing.endedAt = now;
      await existing.save();
      return existing;
    }

    // Keep the length true when the teacher edits the questions, so the last
    // answer closes the session and opens the quick check behind it.
    const plannedLimit = plan
      ? (existing.questionsAnswered || 0) + plan.remaining
      : null;
    if (plannedLimit && plannedLimit !== existing.questionLimit) {
      existing.questionLimit = plannedLimit;
      if (plan.remaining > 0) await existing.save();
    }

    if (
      plan?.remaining === 0 ||
      (existing.questionLimit &&
        existing.questionsAnswered >= existing.questionLimit)
    ) {
      existing.status = "completed";
      existing.endedAt = now;
      await existing.save();
      return existing;
    }

    return existing;
  }

  // Time ran out earlier and nothing new is left to answer: that run is the
  // finished practice, so close it instead of opening an empty one.
  if (plan?.remaining === 0) {
    const expired = await PracticeSession.findOneAndUpdate(
      { school: schoolId, student: studentId, assignment: assignment._id, status: "expired" },
      { $set: { status: "completed" } },
      { new: true, sort: { createdAt: -1 } },
    );
    if (expired) return expired;
  }

  return PracticeSession.create({
    school: schoolId,
    student: studentId,
    assignment: assignment._id,
    standard: standardOf(assignment, assignment.standard)._id,
    sessionType: config.sessionType,
    questionLimit: plan ? plan.remaining || null : config.questionLimit,
    timeLimitSeconds: config.timeLimitSeconds,
    allowedQuestionTypes: config.allowedQuestionTypes,
    allowedDifficulties: config.allowedDifficulties,
    startedAt: now,
    lastActivityAt: now,
    ...(plan?.remaining === 0
      ? {
          status: "completed",
          endedAt: now,
          questionsAnswered: plan.answered,
          correctCount: plan.correct,
        }
      : {}),
  });
};

/**
 * @desc    Get student's assigned standards (for student practice dashboard)
 * @route   GET /api/practice/my-assignments
 * @access  Private (Student)
 */
export const getMyAssignments = asyncHandler(async (req, res) => {
  // Find the student record linked to this user
  const student = await Student.findOne({
    user: req.user._id,
    status: "active",
  }).populate("currentClass", "name grade section academicYear");
  if (!student) {
    return res.status(404).json({
      success: false,
      message: "Student profile not found",
    });
  }

  const { effectiveAcademicYear, classIds: yearClassIds } =
    await getYearScopedClassIds(req);
  const effectiveSemester = await resolveSemesterForRequest(req);

  if (yearClassIds.length === 0) {
    return res.json({
      success: true,
      data: {
        studentId: student._id,
        studentClass: student.currentClass,
        assignments: [],
        academicYear: effectiveAcademicYear,
      },
    });
  }

  // Find assignments where student is specifically listed OR assigned to the whole class.
  // Note: for older records, `students` might be missing/null; treat that as "whole class".
  const classId = student.currentClass?._id || student.currentClass;
  const normalizedClassId = classId ? classId.toString() : null;
  const isStudentClassInYear = normalizedClassId
    ? yearClassIds.some((id) => id === normalizedClassId)
    : false;

  const orConditions = [{ students: student._id }];
  if (classId && isStudentClassInYear) {
    orConditions.push({
      class: classId,
      $or: [
        { students: { $size: 0 } },
        { students: { $exists: false } },
        { students: null },
      ],
    });
  }

  const assignments = await StandardAssignment.find({
    isActive: true,
    class: { $in: yearClassIds },
    $or: orConditions,
    $and: [
      {
        $or: [
          { semester: effectiveSemester },
          { semester: { $exists: false } },
          { semester: null },
        ],
      },
    ],
  })
    .populate({
      path: "standard",
      select:
        "code name description gradeLevel category masteryThreshold masteryMinQuestions",
    })
    .populate("subject", "name code")
    .populate("class", "name grade section")
    .sort({ createdAt: -1 });

  // An assignment that points at a deleted standard populates to null, and there
  // is nothing for a student to practise against it. Drop those rows rather than
  // letting one broken reference blank the dashboard for the whole class.
  const practiceableAssignments = assignments.filter((assignment) =>
    Boolean(assignment.standard?._id),
  );
  const orphanedAssignmentIds = assignments
    .filter((assignment) => !assignment.standard?._id)
    .map((assignment) => String(assignment._id));
  if (orphanedAssignmentIds.length > 0) {
    logger.warn("practice_assignment_standard_missing", {
      schoolId: req.schoolId,
      assignmentIds: orphanedAssignmentIds,
    });
  }

  const assessmentAssignments = practiceableAssignments.filter(
    (assignment) =>
      getAssignmentPracticeConfig(assignment).sessionType === "assessment",
  );
  const assessmentAssignmentIds = assessmentAssignments.map(
    (assignment) => assignment._id,
  );
  let assessmentEntriesByAssignment = new Map();
  if (assessmentAssignmentIds.length > 0) {
    const assessmentEntries = await StandardsGradebookEntry.find({
      school: req.schoolId,
      student: student._id,
      assignment: { $in: assessmentAssignmentIds },
    })
      .select("assignment status totalAnswered submittedAt releasedAt")
      .lean();

    assessmentEntriesByAssignment = new Map(
      assessmentEntries.map((entry) => [entry.assignment.toString(), entry]),
    );
  }

  // A support-pack re-check is listed but not openable until the student
  // finishes the practice it points at. One batched read for the whole page.
  const supportLocks = await loadSupportLocks({
    schoolId: req.schoolId,
    student,
    assignments: practiceableAssignments,
  });

  const practices = practiceableAssignments
    .map((a) => ({ a, config: getAssignmentPracticeConfig(a) }))
    .filter(({ config }) => config.sessionType !== "assessment")
    .map(({ a, config }) => ({
      id: a._id,
      questionLimit: config.questionLimit,
      standardCode: a.standard.code,
    }));
  const practiceProgress = await loadPracticeProgress({
    schoolId: req.schoolId,
    studentId: student._id,
    practices,
  });

  await matchLocksToPractice({
    schoolId: req.schoolId,
    studentId: student._id,
    locks: supportLocks,
    practices,
    progress: practiceProgress,
  });

  // Calculate mastery for each assignment
  const assignmentsWithProgress = await Promise.all(
    practiceableAssignments.map(async (a) => {
      const practiceConfig = getAssignmentPracticeConfig(a);
      const mastery = await PracticeAttempt.calculateMastery(
        student._id,
        a.standard._id,
        a.standard.masteryThreshold,
        getAssignmentScopedMasteryMinQuestions(a),
        3,
        req.schoolId,
        [a._id],
      );

      const assessmentEntry = assessmentEntriesByAssignment.get(
        a._id.toString(),
      );
      const isAssessment = practiceConfig.sessionType === "assessment";
      const assessmentIsComplete =
        isAssessment &&
        ["submitted", "released"].includes(assessmentEntry?.status);
      const assessmentResultsVisible = isAssessment
        ? isAssessmentResultVisible(getAssessmentConfig(a), assessmentEntry)
        : true;

      const assessmentKind = deriveAssessmentKind(a, a.standard);
      const hidesStandard =
        assessmentKind === ASSESSMENT_KIND.GENERAL_TEST ||
        assessmentKind === ASSESSMENT_KIND.GRAMMAR_TEST;
      const base = a.toObject();

      return {
        ...base,
        standard:
          hidesStandard && base.standard
            ? { ...base.standard, code: "", name: "", description: "" }
            : base.standard,
        assessmentKind,
        mastery: isAssessment && !assessmentResultsVisible ? null : mastery,
        // Completing an assessment is not the same as mastering the standard;
        // the label must not claim mastery the attempts never established.
        progressStatus: assessmentIsComplete
          ? "completed"
          : isAssessment
            ? assessmentEntry
              ? "in_progress"
              : "not_started"
            : resolveProgressStatus(mastery),
        assessmentProgress: isAssessment
          ? {
              status: assessmentEntry?.status || "not_started",
              // An answer waiting for the teacher is done for the student.
              totalAnswered:
                (assessmentEntry?.totalAnswered || 0) +
                (assessmentEntry?.metadata?.pendingReviewCount || 0),
              submittedAt: assessmentEntry?.submittedAt || null,
              releasedAt: assessmentEntry?.releasedAt || null,
              isComplete: assessmentIsComplete,
              resultsVisible: assessmentResultsVisible,
            }
          : null,
        // Finished is not the same as mastered: progressStatus and mastery above
        // keep telling teachers and students whether the skill was reached.
        practiceProgress: practiceProgress.get(a._id.toString()) || null,
        supportLock: supportLocks.get(a._id.toString()) || null,
      };
    }),
  );

  res.json({
    success: true,
    data: {
      studentId: student._id,
      studentClass: student.currentClass,
      assignments: assignmentsWithProgress,
      academicYear: effectiveAcademicYear,
      semester: effectiveSemester,
    },
  });
});

const list = (value) => (Array.isArray(value) ? value : []);

const refuse = (statusCode, body) => ({
  statusCode,
  body: { success: false, ...body },
});

/**
 * The standard behind a practice. A standard can be deleted while its practices
 * are still open, and the student must be able to finish them: the id stays on
 * the assignment, and the usual mastery settings are used.
 */
const standardOf = (owner, standard) =>
  standard || {
    _id: owner.populated?.("standard") || null,
    code: "",
    name: "",
    masteryThreshold: 80,
    masteryMinQuestions: 5,
  };

/** Counts answers waiting for the teacher now, not when the entry was saved. */
const withPendingReviews = (entry, attempts) => {
  const pendingReviewCount = attempts.filter(
    (attempt) => attempt.status === "pending_review",
  ).length;
  if (pendingReviewCount === 0) return entry;
  return { ...entry, metadata: { ...entry?.metadata, pendingReviewCount } };
};

const loadSessionAttempts = ({ schoolId, studentId, assignmentId, sessionId }) =>
  PracticeAttempt.find({
    school: schoolId,
    student: studentId,
    assignment: assignmentId,
    ...(sessionId ? { session: sessionId } : {}),
  })
    .select(
      "questionText questionType difficulty isCorrect status feedbackParts correctAnswer",
    )
    .sort({ createdAt: -1 })
    .limit(Math.max(ACCURACY_WINDOW, 25))
    .lean();

/** A preview only makes the next page faster, so it may never stop this one. */
const readUpNext = (input) => {
  try {
    return buildUpNext(input);
  } catch (error) {
    logger.error("practice_up_next_failed", {
      assignmentId: String(input.assignmentId),
      error: error?.message || String(error),
    });
    return null;
  }
};

/** Why this student may not open the practice now, or null when they may. */
const checkPracticeAccess = async ({
  schoolId,
  effectiveAcademicYear,
  student,
  assignment,
}) => {
  if (!student) {
    return refuse(404, { message: "Student profile not found" });
  }

  if (assignment && !assignment.isActive) {
    return refuse(404, {
      code: "PRACTICE_WITHDRAWN",
      message: "Your teacher took this practice back.",
    });
  }
  if (!assignment) {
    return refuse(404, { message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
    return refuse(404, {
      message: `Assignment is not available in academic year ${effectiveAcademicYear}`,
    });
  }

  // Verify student is part of this assignment
  const assignmentStudents = Array.isArray(assignment.students)
    ? assignment.students
    : [];
  const assignmentClassId = assignment.class?._id || assignment.class;
  const isAssigned =
    assignmentStudents.length === 0
      ? student.currentClass?.toString() === assignmentClassId?.toString()
      : assignmentStudents.some((s) => s.toString() === student._id.toString());

  if (!isAssigned) {
    const hadStarted = await PracticeSession.exists({
      school: schoolId,
      assignment: assignment._id,
      student: student._id,
    });
    if (hadStarted) {
      return refuse(404, {
        code: "PRACTICE_WITHDRAWN",
        message: "Your teacher took this practice back.",
      });
    }
    return refuse(403, {
      message: "You are not assigned to this standard",
    });
  }

  const practiceConfig = getAssignmentPracticeConfig(assignment);
  if (!isWithinAvailability(practiceConfig.availability)) {
    return refuse(403, {
      code: "PRACTICE_CLOSED",
      message: "This practice window is currently closed",
    });
  }

  // A support-pack re-check opens only after the practice is finished. This
  // covers both starting the session and opening an item in it.
  const supportLocks = await loadSupportLocks({
    schoolId: schoolId,
    student,
    assignments: [assignment],
  });
  const supportLock = supportLocks.get(assignment._id.toString());
  if (supportLock?.locked) {
    await matchLocksToPractice({
      schoolId: schoolId,
      studentId: student._id,
      locks: supportLocks,
    });
    return refuse(403, {
      code: "SUPPORT_RECHECK_LOCKED",
      message: "Opens after your practice",
      data: { supportLock },
    });
  }
  return null;
};

/**
 * Opens the student's question: the one already served, or the next unseen
 * one. Answering uses it too, and passes what it has just read as `known`.
 */
const openQuestion = async ({
  schoolId,
  student,
  assignment,
  difficulty,
  questionType,
  startPage = false,
  known = null,
}) => {
  const practiceConfig = getAssignmentPracticeConfig(assignment);
  const isFormalAssessment = practiceConfig.sessionType === "assessment";
  const requiresPublishedPool = isFormalAssessment;

  // The pool, the gradebook entry and the mastery calculation are independent
  // reads off the same assignment/student; run them together. The early-exit
  // checks below stay in their original order so responses are unchanged.
  const studentWork = {
    schoolId,
    studentId: student._id,
    assignmentIds: [assignment._id],
  };
  const standard = standardOf(assignment, assignment.standard);
  const [
    publishedQuestionPool,
    assessmentEntry,
    mastery,
    practiceSessions,
    consumedAttempts,
  ] = await Promise.all([
    known?.pool ??
      getPublishedQuestionPool({
        schoolId,
        assignmentId: assignment._id,
      }),
    isFormalAssessment && !known
      ? StandardsGradebookEntry.findOne({
          school: schoolId,
          assignment: assignment._id,
          student: student._id,
        })
          .select("status score maxScore percentage")
          .lean()
      : known?.assessmentEntry || null,
    known?.mastery ??
      PracticeAttempt.calculateMastery(
        student._id,
        standard._id,
        standard.masteryThreshold,
        getAssignmentScopedMasteryMinQuestions(assignment),
        3,
        schoolId,
        [assignment._id],
      ),
    // An answer was just counted in an open session, so none is finished.
    isFormalAssessment || known ? [] : loadPracticeSessions(studentWork),
    known?.consumedAttempts ?? loadConsumedAttempts(studentWork),
  ]);
  const poolQuestions = publishedQuestionPool?.questions || [];
  const standardCode = standard.code || "";

  if (
    requiresPublishedPool &&
    (!publishedQuestionPool ||
      !Array.isArray(publishedQuestionPool.questions) ||
      publishedQuestionPool.questions.length === 0)
  ) {
    return refuse(403, {
      message:
        "This assessment is not released yet. Your teacher must publish the reviewed question pool.",
    });
  }

  // Withheld assessment results must not leak through correctness hints, the
  // mastery object or the session's running correct count either.
  const assessmentResultsHidden =
    isFormalAssessment &&
    !isAssessmentResultVisible(
      getAssessmentConfig(assignment),
      withPendingReviews(assessmentEntry, consumedAttempts),
    );

  if (
    isFormalAssessment &&
    ["submitted", "released"].includes(assessmentEntry?.status)
  ) {
    const payload = generateQuestionResponseSchema.parse({
      status: "session_complete",
      message:
        "Assessment already completed and submitted. You cannot continue this assessment.",
      studentFirstName: student.firstName || null,
      assignmentInstructions: assignment.instructions || null,
      assignment: buildSessionAssignmentHeader(assignment, practiceConfig),
      question: null,
      session: null,
      resultsVisible: !assessmentResultsHidden,
      result: readResult(assessmentEntry, !assessmentResultsHidden),
    });
    return { statusCode: 200, body: { success: true, data: payload } };
  }

  const sendWithoutQuestion = (fields) =>
    ({
      statusCode: 200,
      body: {
      success: true,
      data: generateQuestionResponseSchema.parse({
        message: null,
        studentFirstName: student.firstName || null,
        assignmentInstructions: assignment.instructions || null,
        assignment: buildSessionAssignmentHeader(assignment, practiceConfig),
        question: null,
        session: null,
        ...fields,
      }),
      },
    });

  // A finished practice stays finished, whatever the score. The page shows its
  // own translated message, so none is sent.
  const finished = summarizePracticeSessions(practiceSessions);
  if (finished.isComplete) {
    return sendWithoutQuestion({
      status: "session_complete",
      session: buildSessionInfo({
        ...finished.session,
        questionLimit: finished.answered || null,
        questionsAnswered: finished.answered,
        correctCount: finished.correct,
      }),
    });
  }

  // Formal assessments complete by their configured rules (question limit,
  // expiry or explicit finalize), never by the practice mastery shortcut —
  // returning "mastered" here would leave the assessment unfinalized.
  if (mastery.isMastered && !isFormalAssessment) {
    const payload = generateQuestionResponseSchema.parse({
      status: "mastered",
      mastery,
      message: "You have already mastered this standard!",
      studentFirstName: student.firstName || null,
      assignmentInstructions: assignment.instructions || null,
      assignment: buildSessionAssignmentHeader(assignment, practiceConfig),
      question: null,
      session: null,
    });
    return { statusCode: 200, body: { success: true, data: payload } };
  }

  const practicePlan =
    !isFormalAssessment && poolQuestions.length > 0
      ? buildPracticePlan({
          questions: poolQuestions,
          attempts: consumedAttempts,
          questionLimit: practiceConfig.questionLimit,
          standardCode,
        })
      : null;
  if (practicePlan && !practicePlan.hasUsable) {
    logger.warn("practice_pool_has_no_usable_question", {
      schoolId,
      assignmentId: String(assignment._id),
    });
    return sendWithoutQuestion({
      status: "practice_updating",
      message: "Your teacher is updating this practice.",
    });
  }

  // The clock starts with the session, so a timed quiz first shows its length.
  if (startPage && practiceConfig.timeLimitSeconds) {
    const started = await PracticeSession.findOne({
      student: student._id,
      assignment: assignment._id,
      status: "active",
    });
    if (!started) {
      const available = practicePlan?.remaining || poolQuestions.length || null;
      return sendWithoutQuestion({
        status: "ready",
        start: {
          questions:
            Math.min(...[practiceConfig.questionLimit, available].filter(Boolean)) || null,
          seconds: practiceConfig.timeLimitSeconds,
        },
      });
    }
  }

  const session = await resolveActiveSession({
    studentId: student._id,
    assignment,
    config: practiceConfig,
    schoolId,
    plan: practicePlan,
    existing: known?.session,
  });

  const timeRemainingSeconds = calculateTimeRemaining(session);
  let sessionClosedReason = null;

  if (session.status === "active") {
    const now = new Date();
    if (session.timeLimitSeconds && timeRemainingSeconds === 0) {
      session.status = "expired";
      session.endedAt = now;
      sessionClosedReason = "expired";
      await session.save();
    } else if (
      session.questionLimit &&
      session.questionsAnswered >= session.questionLimit
    ) {
      session.status = "completed";
      session.endedAt = now;
      sessionClosedReason = "question_limit";
      await session.save();
    }
  }

  const sendSessionComplete = async () => {
    let finalEntry = null;
    if (practiceConfig.sessionType === "assessment") {
      finalEntry = await finalizeAssessmentSessionProgress({
        schoolId,
        assignment,
        studentId: student._id,
        session,
      });
      settleSupport({ schoolId }, assignment._id);
    }

    const statusMessage =
      practiceConfig.sessionType === "assessment"
        ? session.status === "expired" || sessionClosedReason === "expired"
          ? "Assessment time ended. Your assessment has been closed and submitted."
          : sessionClosedReason === "no_questions_left"
            ? "Assessment complete. You answered every question and the assessment has been closed."
            : "Assessment complete. You reached the question limit and the assessment has been closed."
        : session.status === "expired" || sessionClosedReason === "expired"
          ? "This practice session has expired."
          : null;

    return sendWithoutQuestion({
      status: "session_complete",
      message: statusMessage,
      session: buildSessionInfo(session, {
        hideCorrectness: assessmentResultsHidden,
      }),
      resultsVisible: !assessmentResultsHidden,
      result: readResult(finalEntry, !assessmentResultsHidden),
    });
  };
  // Nothing unseen is left, so the session ends here instead of starting again
  // from question 1.
  const finishWithoutRepeating = async () => {
    session.status = "completed";
    session.endedAt = new Date();
    sessionClosedReason = "no_questions_left";
    await session.save();
    return sendSessionComplete();
  };

  if (session.status !== "active") return sendSessionComplete();

  // A refresh, retry or double click must reuse the question already served
  // for this session instead of minting a new pending attempt and advancing
  // through the pool without answering.
  let [attempt, sessionAttempts] = await Promise.all([
    PracticeAttempt.findOne({
      school: schoolId,
      student: student._id,
      assignment: assignment._id,
      session: session._id,
      status: "pending",
    }).sort({ createdAt: -1 }),
    known?.sessionAttempts ??
      loadSessionAttempts({
        schoolId,
        studentId: student._id,
        assignmentId: assignment._id,
        sessionId: session._id,
      }),
  ]);
  if (
    attempt &&
    !isFormalAssessment &&
    isStalePracticeAttempt(attempt, { consumedAttempts, standardCode })
  ) {
    // Skipped, so it never counts as answered or wrong.
    await PracticeAttempt.updateOne(
      { _id: attempt._id, school: schoolId, status: "pending" },
      { $set: { status: "skipped" } },
    );
    attempt = null;
  }

  const sessionContext = buildSessionContextHints(sessionAttempts);

  // Only answered questions count; an abandoned pending row must not use up a
  // question the student never answered.
  const attemptCount = consumedAttempts.length;

  let recentAttempts = sessionAttempts.filter(
    (attempt) => attempt.status === "answered",
  );
  if (recentAttempts.length === 0 && consumedAttempts.length > 0) {
    recentAttempts = await PracticeAttempt.find({
      school: schoolId,
      student: student._id,
      assignment: assignment._id,
      status: "answered",
    })
      .select("questionType difficulty isCorrect status correctAnswer")
      .sort({ createdAt: -1 })
      .limit(ACCURACY_WINDOW)
      .lean();
  }

  const {
    questionType: effectiveQuestionType,
    difficulty: effectiveDifficulty,
    suggestRemediation,
  } = resolveQuestionSettings({
    requestedDifficulty: difficulty,
    requestedQuestionType: questionType,
    config: practiceConfig,
    // While results are withheld, nothing may depend on earlier answers.
    recentAttempts: assessmentResultsHidden
      ? []
      : recentAttempts.slice(0, ACCURACY_WINDOW),
  });

  const grammarLevelingEnabled = Boolean(practiceConfig.enableGrammarLeveling);
  const grammarLevels = grammarLevelingEnabled
    ? normalizeGrammarLevels(practiceConfig.grammarLevels, {
        fallbackAll: true,
      })
    : [];
  if (!attempt) {
    let stored = null;
    if (poolQuestions.length > 0) {
      stored = isFormalAssessment
        ? nextAssessmentQuestion({
            questions: poolQuestions,
            attempts: consumedAttempts,
          })
        : practicePlan.nextQuestion;
      if (!stored) return finishWithoutRepeating();
    } else {
      if (grammarLevelingEnabled) {
        stored = generateUnseenGrammarQuestion({
          consumedAttempts,
          levels: grammarLevels,
          questionType: effectiveQuestionType,
          difficulty: effectiveDifficulty,
          seed: `${assignment._id}|${student._id}`,
        });
        if (!stored) return finishWithoutRepeating();
      } else {
        return refuse(403, {
          message: "This practice requires a teacher-published question pool.",
        });
      }
    }

    const question = buildServedQuestion({
      stored,
      assignmentId: assignment._id,
      standard,
      number: attemptCount + 1,
      fallbackDifficulty: effectiveDifficulty,
      inPool: poolQuestions.length > 0,
    });
    if (!question.hadInstruction) {
      logger.warn("question_instruction_synthesized", {
        schoolId,
        assignmentId: assignment._id?.toString(),
        studentId: student._id?.toString(),
        questionType: question.questionType,
        difficulty: question.difficulty,
      });
    }

    // Save the attempt (pending answer)
    attempt = await PracticeAttempt.create({
      school: schoolId,
      student: student._id,
      standard: standard._id,
      assignment: assignment._id,
      questionId: question.sourceQuestionId,
      instruction: question.instruction || null,
      questionText: question.questionText,
      questionType: question.questionType,
      options: question.options,
      matchingPairs: question.matchingPairs || [],
      orderingItems: question.orderingItems || [],
      blanks: question.blanks || [],
      numericRule: question.numericRule || null,
      passageSnapshot: question.passageSnapshot,
      correctAnswer: question.correctAnswer,
      explanation: question.explanation,
      difficulty: question.difficulty,
      grammarLevel: question.grammarLevel || null,
      skill: question.skill || null,
      subskill: question.subskill || null,
      gradingMode: question.gradingMode || "conceptual",
      acceptableAnswers: question.acceptableAnswers || [],
      evaluationCriteria: question.evaluationCriteria || "",
      attemptNumber: attemptCount + 1,
      status: "pending",
      session: session._id,
      sessionType: session.sessionType,
    });
  }

  // A question saved before its choices had letters is put right on the way
  // out, so the answer the student picks is the one that is graded.
  const options = repairOptions(attempt.options, attempt.questionType);
  if (
    (options.length > list(attempt.options).length ||
      list(attempt.options).some((option) => !option?.label)) &&
    attempt.status === "pending"
  ) {
    await PracticeAttempt.updateOne(
      { _id: attempt._id, school: schoolId, status: "pending" },
      { $set: { options } },
    );
  }
  const served = attempt.toObject();
  const upNext = readUpNext({
    attempt: served,
    consumedAttempts,
    poolQuestions,
    isFormalAssessment,
    session,
    timeRemainingSeconds: calculateTimeRemaining(session),
    mastery,
    minQuestions: getAssignmentScopedMasteryMinQuestions(assignment),
    questionLimit: practiceConfig.questionLimit,
    assignmentId: assignment._id,
    studentId: student._id,
    standard,
  });

  const payload = generateQuestionResponseSchema.parse({
    status: "question",
    mastery: assessmentResultsHidden ? undefined : mastery,
    message: null,
    studentFirstName: student.firstName || null,
    assignmentInstructions: assignment.instructions || null,
    assignment: buildSessionAssignmentHeader(assignment, practiceConfig),
    ...(assessmentResultsHidden
      ? {}
      : { suggestRemediation: suggestRemediation ?? false }),
    sessionContext: assessmentResultsHidden
      ? {}
      : buildStudentSessionContext(sessionContext),
    question: {
      attemptId: attempt._id.toString(),
      ...presentQuestion(served, {
        assignmentId: assignment._id,
        studentId: student._id,
        number: attemptCount + 1,
        standardCode,
      }),
    },
    upNext,
    session: buildSessionInfo(session, {
      hideCorrectness: assessmentResultsHidden,
    }),
    resultsVisible: !assessmentResultsHidden,
  });

  return { statusCode: 200, body: { success: true, data: payload } };
};


/**
 * @desc    Generate a new practice question for a standard
 * @route   POST /api/practice/generate
 * @access  Private (Student)
 */
export const generateQuestion = asyncHandler(async (req, res) => {
  const { assignmentId, difficulty, questionType, startPage } = req.body;

  // Student and assignment are independent reads; fetch them together so the
  // two Atlas round-trips overlap instead of stacking on every question.
  const [student, assignment] = await Promise.all([
    Student.findOne({
      user: req.user._id,
      status: "active",
    }),
    StandardAssignment.findById(assignmentId)
      .populate("standard")
      .populate("class", "academicYear")
      .populate("subject", "name code"),
  ]);
  const { statusCode, body } =
    (await checkPracticeAccess({
      schoolId: req.schoolId,
      effectiveAcademicYear: resolveAcademicYearForRequest(req),
      student,
      assignment,
    })) ||
    (await openQuestion({
      schoolId: req.schoolId,
      student,
      assignment,
      difficulty,
      questionType,
      startPage: startPage === true,
    }));
  return res.status(statusCode).json(body);
});

/**
 * The next question for the reply to an answer. The answer is already saved, so
 * a problem here never fails it: the page asks for the question itself instead.
 */
const openNextQuestion = async ({ schoolId, student, assignment, known }) => {
  if (!assignment?.isActive) return null;
  if (!isWithinAvailability(getAssignmentPracticeConfig(assignment).availability)) {
    return null;
  }
  try {
    const { statusCode, body } = await openQuestion({
      schoolId,
      student,
      assignment,
      known,
    });
    return statusCode === 200 ? body.data : null;
  } catch (error) {
    logger.error("practice_next_question_failed", {
      assignmentId: String(assignment._id),
      studentId: String(student._id),
      error: error?.message || String(error),
    });
    return null;
  }
};

const runAfterReply = (tasks, context) =>
  Promise.all(
    tasks.map(async ([name, task]) => {
      try {
        await task();
      } catch (error) {
        logger.error(name, {
          ...context,
          error: error?.message || String(error),
        });
      }
    }),
  );

/**
 * @desc    Submit answer for a practice question
 * @route   POST /api/practice/submit
 * @access  Private (Student)
 */
export const submitAnswer = asyncHandler(async (req, res) => {
  const { attemptId, answer, timeSpentSeconds, hintsUsed } = req.body;
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  // Work the student does not have to wait for: [name to log, what to do].
  const afterReply = [];

  if (!attemptId || answer === undefined || answer === null) {
    return res
      .status(400)
      .json({ success: false, message: "attemptId and answer are required" });
  }

  // The attempt and the student are independent reads, so they run together.
  const [attempt, student] = await Promise.all([
    PracticeAttempt.findById(attemptId)
    .populate(
      "standard",
      "code name description gradeLevel masteryThreshold masteryMinQuestions category",
    )
    .populate({
      path: "assignment",
      select: "subject class questionWorkflow practiceConfig",
      populate: [
        {
          path: "subject",
          select: "name code",
        },
        {
          path: "class",
          select: "academicYear",
        },
      ],
    }),
    Student.findOne({ user: req.user._id }),
  ]);
  if (!attempt) {
    return res
      .status(404)
      .json({ success: false, message: "Practice attempt not found" });
  }

  if (attempt.status !== "pending") {
    return res.status(400).json({
      success: false,
      code: "ALREADY_ANSWERED",
      message: "This question has already been answered",
    });
  }
  const assignmentClassYear = attempt.assignment?.class?.academicYear || null;
  if (assignmentClassYear && assignmentClassYear !== effectiveAcademicYear) {
    return res.status(400).json({
      success: false,
      message: `This attempt belongs to academic year ${assignmentClassYear} and cannot be submitted in ${effectiveAcademicYear}.`,
    });
  }

  // Verify ownership
  if (!student || attempt.student.toString() !== student._id.toString()) {
    return res.status(403).json({ success: false, message: "Not authorized" });
  }

  // The session state is authoritative: an answer must never be graded into a
  // session that already closed (expired, completed or finalized), even if the
  // pending attempt was created while it was still active.
  const assignmentId = attempt.assignment?._id || attempt.assignment;
  const isAssessment = attempt.sessionType === "assessment";
  let [session, assignment, pool, entryBefore] = await Promise.all([
    attempt.session ? PracticeSession.findById(attempt.session) : null,
    StandardAssignment.findById(assignmentId),
    getPublishedQuestionPool({ schoolId: req.schoolId, assignmentId }),
    isAssessment
      ? StandardsGradebookEntry.findOne({
          school: req.schoolId,
          assignment: assignmentId,
          student: student._id,
        })
          .select("status score maxScore percentage metadata")
          .lean()
      : null,
  ]);
  if (attempt.session) {
    if (!session || session.status !== "active") {
      return res.status(400).json({
        success: false,
        code: "SESSION_CLOSED",
        message:
          "This session has closed, so the answer can no longer be submitted.",
      });
    }
  }

  if (attempt.questionType === "true_false") {
    const resolvedCorrectAnswer =
      standardsPracticeAIService.resolveTrueFalseCorrectAnswer(
        attempt.questionText,
        attempt.correctAnswer,
      );
    if (
      resolvedCorrectAnswer &&
      resolvedCorrectAnswer !== attempt.correctAnswer
    ) {
      attempt.correctAnswer = resolvedCorrectAnswer;
    }
  }

  // In-app quizzes (general tests) send every typed answer to the teacher; an
  // answer that equals the key arrives with an instant full-mark suggestion.
  const reviewShortAnswers =
    attempt.sessionType === "assessment" &&
    deriveAssessmentKind(attempt.assignment, attempt.standard) ===
      ASSESSMENT_KIND.GENERAL_TEST;
  const evaluation = gradePracticeAnswer({
    questionType: attempt.questionType,
    studentAnswer: answer,
    correctAnswer: attempt.correctAnswer,
    questionOptions: attempt.options || [],
    gradingMode: attempt.gradingMode || "conceptual",
    acceptableAnswers: attempt.acceptableAnswers || [],
    matchingPairs: attempt.matchingPairs || [],
    orderingItems: attempt.orderingItems || [],
    blanks: attempt.blanks || [],
    numericRule: attempt.numericRule || null,
    reviewShortAnswers,
  });
  const requiresTeacherReview = evaluation.requiresTeacherReview;

  // Structured payloads stay beside the readable text: gradebook and history render the
  // words a student chose, and an object must never be written into a String field.
  const isStructuredResponse = answer !== null && typeof answer === "object";
  attempt.studentAnswer = isStructuredResponse
    ? describeStudentResponse({
        questionType: attempt.questionType,
        response: answer,
        question: attempt.toObject(),
      })
    : answer;
  attempt.studentResponse = isStructuredResponse ? answer : null;
  attempt.gradingDetail = evaluation.gradingDetail || null;
  attempt.score = evaluation.score ?? null;
  attempt.isCorrect = evaluation.isCorrect;
  // History and review read the answer from feedbackParts.displayAnswer first, so the readable
  // key of an objective question is frozen there rather than left as an opaque id string.
  const objectiveAnswerDisplay = evaluation.gradingDetail
    ? describeObjectiveAnswer({ detail: evaluation.gradingDetail })
    : "";
  const feedbackParts = objectiveAnswerDisplay
    ? {
        ...(evaluation.feedbackParts || {}),
        displayAnswer: objectiveAnswerDisplay,
      }
    : evaluation.feedbackParts || null;
  attempt.feedback = evaluation.feedback;
  attempt.feedbackParts = feedbackParts || undefined;
  attempt.answeredAt = new Date();
  const safeTimeSpent = Number(timeSpentSeconds);
  attempt.timeSpentSeconds = Number.isFinite(safeTimeSpent) && safeTimeSpent > 0
    ? Math.min(Math.round(safeTimeSpent), 24 * 60 * 60)
    : 0;
  const safeHints = Number(hintsUsed);
  attempt.hintsUsed = Number.isFinite(safeHints) && safeHints > 0 ? Math.min(Math.floor(safeHints), 100) : 0;
  attempt.status = requiresTeacherReview ? "pending_review" : "answered";
  if (requiresTeacherReview && evaluation.answerKeyMatch === true) {
    // A suggestion only: nothing counts until the teacher approves it.
    attempt.rubricReview = {
      suggestedScore: 1,
      suggestedFeedback: "",
      suggestedSource: "answer_key",
      suggestedAt: new Date(),
      suggestedFor: String(attempt.studentAnswer ?? "").trim(),
      error: "",
    };
  }
  // Save only if the attempt is still pending, so two quick taps (or two tabs)
  // can never grade the same question twice or count it twice.
  attempt.$where = { status: "pending" };
  try {
    await attempt.save();
  } catch (error) {
    if (error?.name === "DocumentNotFoundError") {
      return res.status(409).json({
        success: false,
        code: "ALREADY_ANSWERED",
        message: "This question has already been answered.",
      });
    }
    throw error;
  }

  const standard = standardOf(attempt, attempt.standard);
  const masteryKey = {
    school: req.schoolId,
    student: student._id,
    standard: standard._id,
  };
  const studentWork = {
    schoolId: req.schoolId,
    studentId: student._id,
    assignmentIds: [assignmentId],
  };
  const [countedSession, mastery, recordBefore, consumedAttempts, sessionAttempts] =
    await Promise.all([
      // Count the answer atomically so answers that arrive together are all
      // counted, then decide below whether the session is now finished.
      session
        ? PracticeSession.findOneAndUpdate(
            { _id: session._id, status: "active" },
            {
              $inc: {
                questionsAnswered: 1,
                correctCount: evaluation.isCorrect ? 1 : 0,
              },
              $set: { lastActivityAt: new Date() },
            },
            { new: true },
          )
        : null,
      PracticeAttempt.calculateMastery(
        student._id,
        standard._id,
        standard.masteryThreshold,
        getAssignmentScopedMasteryMinQuestions({
          practiceConfig: attempt.assignment?.practiceConfig,
          standard,
        }),
        3,
        req.schoolId,
        [assignmentId],
      ),
      MasteryRecord.findOne(masteryKey)
        .select("isMastered masteredAt highestDifficultyPassed")
        .lean(),
      loadConsumedAttempts(studentWork),
      loadSessionAttempts({
        schoolId: req.schoolId,
        studentId: student._id,
        assignmentId,
        sessionId: attempt.session,
      }),
    ]);
  const newlyMastered = mastery.isMastered && !recordBefore?.isMastered;
  // If the session closed in the meantime, work from its stored state.
  if (session) {
    session = countedSession || (await PracticeSession.findById(session._id));
  }

  if (session && session.status === "active") {
    const timeRemaining = calculateTimeRemaining(session);
    if (session.timeLimitSeconds && timeRemaining === 0) {
      session.status = "expired";
      session.endedAt = new Date();
    }

    if (
      session.questionLimit &&
      session.questionsAnswered >= session.questionLimit
    ) {
      session.status = "completed";
      session.endedAt = new Date();
    }

    if (session.status !== "active") await session.save();
  }
  const isLastAnswer = Boolean(session) && session.status !== "active";

  // The last answer waits for the final hand-in. Before that the gradebook row
  // is only a running total that recounts every answer, so it is saved after
  // the reply and the next answer repairs a missed one.
  let assessmentEntry = entryBefore;
  if (isAssessment && assignment) {
    if (isLastAnswer) {
      assessmentEntry = await finalizeAssessmentSessionProgress({
        schoolId: req.schoolId,
        assignment,
        studentId: student._id,
        session,
        closedAt: session.endedAt || new Date(),
      });
      settleSupport(req, assignment._id);
    } else {
      afterReply.push([
        "assessment_progress_update_failed",
        () =>
          upsertAssessmentGradebookProgress({
            schoolId: req.schoolId,
            assignment,
            studentId: student._id,
            sessionId: attempt.session || session?._id || null,
            status: "in_progress",
          }),
      ]);
    }
  }
  const assessmentResultsHidden =
    isAssessment &&
    Boolean(assignment) &&
    !isAssessmentResultVisible(
      getAssessmentConfig(assignment),
      withPendingReviews(assessmentEntry, [
        ...consumedAttempts,
        { status: attempt.status },
      ]),
    );

  const correctAnswerDisplay =
    objectiveAnswerDisplay ||
    resolveDisplayAnswer(attempt.correctAnswer, attempt.options || []);
  const sessionContext = buildSessionContextHints(
    sessionAttempts.slice(0, Math.max(10, ACCURACY_WINDOW)),
  );

  if (process.env.REVIEW_QUEUE_ENABLED !== "false") {
    afterReply.push([
      "review_task_schedule_failed",
      () => scheduleFromAttempt({ attempt }),
    ]);
  }
  if (process.env.INTERVENTION_QUEUE_ENABLED !== "false") {
    afterReply.push([
      "intervention_case_upsert_failed",
      () =>
        upsertInterventionCase({
          schoolId: req.schoolId,
          studentId: student._id,
          standardId: standard._id,
          assignmentId: assignmentId || null,
          classId:
            attempt.assignment?.class?._id || attempt.assignment?.class || null,
          subjectId:
            attempt.assignment?.subject?._id ||
            attempt.assignment?.subject ||
            null,
          sessionContext: {
            recentTopics: sessionContext.recentTopics,
            recentMistakes: sessionContext.recentMistakes,
            recentAccuracy: sessionContext.recentAccuracy,
            correctStreak: sessionContext.correctStreak,
            incorrectStreak: sessionContext.incorrectStreak,
          },
        }),
    ]);
  }

  const [next] = await Promise.all([
    !session || isLastAnswer
      ? null
      : openNextQuestion({
          schoolId: req.schoolId,
          student,
          assignment: assignment && {
            ...(assignment.toObject?.() ?? assignment),
            standard,
            class: attempt.assignment?.class,
            subject: attempt.assignment?.subject,
          },
          known: {
            pool,
            session,
            mastery,
            consumedAttempts,
            sessionAttempts,
            assessmentEntry,
          },
        }),
    upsertMasteryRecord(masteryKey, recordBefore, mastery, attempt.difficulty),
  ]);

  // While an assessment's results are withheld the response is a plain
  // acknowledgement: no correctness, answer key, explanation, accuracy hints
  // or mastery — any of those would reveal the score the teacher has not
  // released yet.
  const payload = submitAnswerResponseSchema.parse({
    isCorrect: assessmentResultsHidden ? null : evaluation.isCorrect,
    partlyRight:
      !assessmentResultsHidden &&
      !requiresTeacherReview &&
      !evaluation.isCorrect &&
      Number(evaluation.score) > 0,
    requiresTeacherReview,
    correctAnswer: assessmentResultsHidden ? "" : attempt.correctAnswer,
    correctAnswerDisplay: assessmentResultsHidden ? null : correctAnswerDisplay,
    answerParts:
      assessmentResultsHidden || requiresTeacherReview
        ? []
        : describeAnswerParts({ detail: evaluation.gradingDetail }),
    explanation: assessmentResultsHidden ? null : attempt.explanation || null,
    feedback: assessmentResultsHidden ? null : evaluation.feedback || null,
    feedbackParts: assessmentResultsHidden ? null : feedbackParts,
    studentFirstName: student.firstName || null,
    sessionContext: assessmentResultsHidden
      ? {}
      : buildStudentSessionContext(sessionContext),
    mastery: assessmentResultsHidden ? undefined : mastery,
    newlyMastered: assessmentResultsHidden ? false : newlyMastered,
    sessionComplete: isLastAnswer,
    next,
    session: buildSessionInfo(session, {
      hideCorrectness: assessmentResultsHidden,
    }),
    resultsVisible: !assessmentResultsHidden,
    result: isLastAnswer
      ? readResult(assessmentEntry, isAssessment && !assessmentResultsHidden)
      : null,
  });

  res.json({ success: true, data: payload });
  await runAfterReply(afterReply, {
    attemptId: String(attempt._id),
    studentId: String(student._id),
  });
});

const HISTORY_FIELDS =
  "questionText questionType studentAnswer correctAnswer options isCorrect explanation feedback feedbackParts difficulty attemptNumber answeredAt timeSpentSeconds status";

/** One answer for the history page. An answer the teacher has not read yet shows no key. */
const toHistoryItem = (attempt) => {
  const item = attempt.toObject ? attempt.toObject() : attempt;
  if (item.status === "pending_review") {
    const open = { ...item, isCorrect: null };
    for (const field of ["correctAnswer", "explanation", "feedback", "feedbackParts"]) delete open[field];
    return open;
  }
  return {
    ...item,
    correctAnswerDisplay:
      item.feedbackParts?.displayAnswer ||
      resolveDisplayAnswer(item.correctAnswer, item.options),
  };
};

/**
 * Every answer of one practice. My work counts a practice for the whole year,
 * so this must not leave answers out for the chosen semester, the class, or a
 * standard that the teacher changed later.
 */
const readAssignmentHistory = async ({ schoolId, studentId, assignmentId, page, limit }) => {
  const [assignment, entry] = await Promise.all([
    StandardAssignment.findOne({ _id: assignmentId, school: schoolId })
      .select("practiceConfig assessmentConfig standard")
      .lean(),
    StandardsGradebookEntry.findOne({
      school: schoolId,
      assignment: assignmentId,
      student: studentId,
    })
      .select("status metadata.pendingReviewCount")
      .lean(),
  ]);
  if (!assignment) return { attempts: [], total: 0, mastery: null, resultsVisible: true };

  const config = getAssignmentPracticeConfig(assignment);
  const resultsVisible =
    config.sessionType !== "assessment" ||
    isAssessmentResultVisible(getAssessmentConfig(assignment), entry);
  if (!resultsVisible) return { attempts: [], total: 0, mastery: null, resultsVisible };

  const query = {
    school: schoolId,
    student: studentId,
    assignment: assignment._id,
    status: { $in: ["answered", "pending_review"] },
  };
  const [attempts, total, mastery] = await Promise.all([
    PracticeAttempt.find(query)
      .select(HISTORY_FIELDS)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    PracticeAttempt.countDocuments(query),
    PracticeAttempt.calculateMastery(
      studentId,
      assignment.standard,
      80,
      5,
      3,
      schoolId,
      [assignment._id],
    ),
  ]);
  return { attempts: attempts.map(toHistoryItem), total, mastery, resultsVisible };
};

const EMPTY_HISTORY_MASTERY = {
  totalAttempts: 0,
  correctCount: 0,
  percentage: 0,
  masteryStatus: "not_started",
  isMastered: false,
  needsReview: false,
  confidenceScore: 0,
};

/**
 * @desc    Get student's practice history for a standard
 * @route   GET /api/practice/history/:standardId
 * @access  Private (Student)
 */
export const getPracticeHistory = asyncHandler(async (req, res) => {
  const onlyAssignmentId = String(req.query.assignmentId || "");
  if (mongoose.isValidObjectId(onlyAssignmentId)) {
    const student = await Student.findOne({ user: req.user._id });
    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student profile not found" });
    }
    const page = parsePositiveInt(req.query.page, 1);
    const limit = Math.min(parsePositiveInt(req.query.limit, 100), 200);
    const { attempts, total, mastery, resultsVisible } =
      await readAssignmentHistory({
        schoolId: req.schoolId,
        studentId: student._id,
        assignmentId: onlyAssignmentId,
        page,
        limit,
      });
    return res.json({
      success: true,
      data: {
        attempts,
        mastery: mastery || EMPTY_HISTORY_MASTERY,
        resultsVisible,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        academicYear: resolveAcademicYearForRequest(req),
        semester: null,
      },
    });
  }

  const effectiveSemester = await resolveSemesterForRequest(req);
  const { effectiveAcademicYear, classIds: yearClassIds } =
    await getYearScopedClassIds(req);
  const student = await Student.findOne({ user: req.user._id });
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student profile not found" });
  }

  const { page = 1, limit = 20 } = req.query;
  const yearAssignmentIds = await getYearScopedAssignmentIds({
    schoolId: req.schoolId,
    classIds: yearClassIds,
    standardId: req.params.standardId,
    semester: effectiveSemester,
  });

  // History serves answer keys and correctness, so attempts belonging to an
  // assessment whose results are still withheld stay out until release.
  const scopedAssignments =
    yearAssignmentIds.length > 0
      ? await StandardAssignment.find({
          school: req.schoolId,
          _id: { $in: yearAssignmentIds },
        })
          .select("practiceConfig assessmentConfig")
          .lean()
      : [];
  const hiddenAssessmentIds = new Set(
    scopedAssignments
      .filter(
        (assignment) =>
          getAssignmentPracticeConfig(assignment).sessionType ===
            "assessment" &&
          !isAssessmentResultVisible(getAssessmentConfig(assignment)),
      )
      .map((assignment) => String(assignment._id)),
  );
  const visibleAssignmentIds = yearAssignmentIds.filter(
    (id) => !hiddenAssessmentIds.has(String(id)),
  );

  if (visibleAssignmentIds.length === 0) {
    return res.json({
      success: true,
      data: {
        attempts: [],
        mastery: EMPTY_HISTORY_MASTERY,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: 0,
          pages: 0,
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const query = {
    school: req.schoolId,
    student: student._id,
    standard: req.params.standardId,
    assignment: { $in: visibleAssignmentIds },
    status: "answered",
  };

  const attemptsRaw = await PracticeAttempt.find(query)
    .select(HISTORY_FIELDS)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(parseInt(limit));
  const attempts = attemptsRaw.map(toHistoryItem);

  const total = await PracticeAttempt.countDocuments(query);

  const mastery = await PracticeAttempt.calculateMastery(
    student._id,
    req.params.standardId,
    80,
    5,
    3,
    req.schoolId,
    visibleAssignmentIds,
  );

  res.json({
    success: true,
    data: {
      attempts,
      mastery,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
      academicYear: effectiveAcademicYear,
      semester: effectiveSemester,
    },
  });
});

/**
 * @desc    Get progress overview for a student (teacher/admin view)
 * @route   GET /api/practice/student/:studentId/progress
 * @access  Private (Admin, Teacher)
 */
export const getStudentProgress = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const effectiveSemester = await resolveSemesterForRequest(req);
  const { effectiveAcademicYear, classIds: yearClassIds } =
    await getYearScopedClassIds(req);

  const student = await Student.findById(studentId).select(
    "firstName lastName studentId currentClass",
  );
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student not found" });
  }
  if (req.user?.role === "teacher") {
    const teacherCanAccess = await ensureTeacherCanAccessClass(
      req,
      student.currentClass,
    );
    if (!teacherCanAccess) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
    }
  }
  if (yearClassIds.length === 0) {
    return res.json({
      success: true,
      data: {
        student,
        progress: [],
        summary: {
          totalAssigned: 0,
          mastered: 0,
          inProgress: 0,
          notStarted: 0,
        },
        academicYear: effectiveAcademicYear,
      },
    });
  }

  // Get all assignments for this student
  const studentClassId = student.currentClass?.toString();
  const isStudentClassInYear = studentClassId
    ? yearClassIds.some((id) => id === studentClassId)
    : false;
  const assignmentOrConditions = [{ students: studentId }];
  if (isStudentClassInYear) {
    assignmentOrConditions.push({
      class: student.currentClass,
      students: { $size: 0 },
    });
  }

  const assignments = await StandardAssignment.find({
    isActive: true,
    class: { $in: yearClassIds },
    $or: assignmentOrConditions,
    $and: [
      {
        $or: [
          { semester: effectiveSemester },
          { semester: { $exists: false } },
          { semester: null },
        ],
      },
    ],
  })
    .populate(
      "standard",
      "code name description masteryThreshold masteryMinQuestions",
    )
    .populate("subject", "name code")
    .populate("class", "name grade section academicYear");

  const progressData = await Promise.all(
    assignments.map(async (a) => {
      const mastery = await PracticeAttempt.calculateMastery(
        studentId,
        a.standard._id,
        a.standard.masteryThreshold,
        getAssignmentScopedMasteryMinQuestions(a),
        3,
        req.schoolId,
        [a._id],
      );

      // Get total attempts count
      const totalAllAttempts = await PracticeAttempt.countDocuments({
        student: studentId,
        assignment: a._id,
        status: "answered",
      });
      const progressStatus = resolveProgressStatus(mastery);

      return {
        assignment: {
          _id: a._id,
          title: a.title || null,
          standard: a.standard,
          subject: a.subject,
          class: a.class,
          assignedDate: a.assignedDate,
          dueDate: a.dueDate,
        },
        mastery,
        progressStatus,
        totalAllAttempts,
      };
    }),
  );

  const summaryCounts = getProgressSummaryFromRows(
    progressData,
    (item) => item.progressStatus,
  );

  res.json({
    success: true,
    data: {
      student,
      progress: progressData,
      summary: {
        totalAssigned: progressData.length,
        mastered: summaryCounts.mastered,
        inProgress: summaryCounts.inProgress,
        notStarted: summaryCounts.notStarted,
        needsReview: summaryCounts.needsReview,
      },
      academicYear: effectiveAcademicYear,
      semester: effectiveSemester,
    },
  });
});

/**
 * @desc    Get class-wide progress on an assignment (teacher view)
 * @route   GET /api/practice/assignment/:assignmentId/progress
 * @access  Private (Admin, Teacher)
 */
export const getAssignmentProgress = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const assignment = await StandardAssignment.findById(req.params.assignmentId)
    .populate("standard")
    .populate("class", "name grade section academicYear")
    .populate("subject", "name code");

  if (!assignment) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
    return res.status(404).json({
      success: false,
      message: `Assignment not found for academic year ${effectiveAcademicYear}`,
    });
  }
  const teacherCanAccessAssignment = await ensureTeacherCanAccessAssignment(
    req,
    assignment,
  );
  if (!teacherCanAccessAssignment) {
    return res.status(403).json({ success: false, message: "Not authorized" });
  }

  const standardMissing = !assignment.standard;
  const standardId =
    assignment.standard?._id || assignment.populated("standard");
  if (!standardId) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment standard not found" });
  }

  // Get students
  let students;
  const assignmentStudents = Array.isArray(assignment.students)
    ? assignment.students
    : [];
  if (assignmentStudents.length > 0) {
    students = await Student.find({
      _id: { $in: assignmentStudents },
      status: "active",
      academicYear: effectiveAcademicYear,
    }).select("firstName lastName studentId");
  } else {
    students = await Student.find({
      school: req.schoolId,
      ...(await classRosterFilter({
        schoolId: req.schoolId,
        classId: assignment.class._id,
      })),
    }).select("firstName lastName studentId");
  }

  const practiceConfig = getAssignmentPracticeConfig(assignment);
  const isAssessmentAssignment = practiceConfig.sessionType === "assessment";
  let assessmentEntryByStudent = new Map();
  if (isAssessmentAssignment && students.length > 0) {
    const assessmentEntries = await StandardsGradebookEntry.find({
      school: req.schoolId,
      assignment: assignment._id,
      student: { $in: students.map((student) => student._id) },
    })
      .select(
        "student status totalAnswered correctCount percentage score maxScore submittedAt releasedAt",
      )
      .lean();

    assessmentEntryByStudent = new Map(
      assessmentEntries.map((entry) => [entry.student.toString(), entry]),
    );
  }

  const studentsProgress = await Promise.all(
    students.map(async (student) => {
      const mastery = await PracticeAttempt.calculateMastery(
        student._id,
        standardId,
        assignment.standard?.masteryThreshold,
        getAssignmentScopedMasteryMinQuestions(assignment),
        3,
        req.schoolId,
        [assignment._id],
      );
      const totalAttempts = await PracticeAttempt.countDocuments({
        student: student._id,
        assignment: assignment._id,
        status: "answered",
      });

      let effectiveMastery = standardMissing
        ? {
            ...mastery,
            isMastered: null,
            needsReview: null,
            masteryStatus: "unavailable",
            confidenceScore: null,
            needsMore: null,
          }
        : mastery;
      let effectiveTotalAttempts = totalAttempts;
      let progressStatus = standardMissing
        ? "unavailable"
        : resolveProgressStatus(mastery);
      let assessmentProgress = null;

      if (isAssessmentAssignment) {
        const assessmentEntry = assessmentEntryByStudent.get(
          student._id.toString(),
        );

        if (assessmentEntry) {
          const answered = Number(assessmentEntry.totalAnswered || 0);
          const correct = Number(assessmentEntry.correctCount || 0);
          const percentage = Number.isFinite(assessmentEntry.percentage)
            ? Number(assessmentEntry.percentage)
            : answered > 0
              ? Number(((correct / answered) * 100).toFixed(2))
              : 0;
          const isComplete = ["submitted", "released"].includes(
            assessmentEntry.status,
          );

          effectiveMastery = {
            ...effectiveMastery,
            totalAttempts: answered,
            correctCount: correct,
            percentage,
            isMastered: isComplete || effectiveMastery?.isMastered,
            needsReview: false,
            masteryStatus: isComplete
              ? "mastered"
              : answered > 0
                ? "in_progress"
                : "not_started",
          };
          effectiveTotalAttempts = answered;
          progressStatus = isComplete
            ? "mastered"
            : answered > 0
              ? "in_progress"
              : "not_started";

          assessmentProgress = {
            status: assessmentEntry.status || "not_started",
            totalAnswered: answered,
            correctCount: correct,
            percentage,
            score: Number.isFinite(assessmentEntry.score)
              ? assessmentEntry.score
              : null,
            maxScore: Number.isFinite(assessmentEntry.maxScore)
              ? assessmentEntry.maxScore
              : null,
            submittedAt: assessmentEntry.submittedAt || null,
            releasedAt: assessmentEntry.releasedAt || null,
            isComplete,
          };
        } else {
          const fallbackAnswered = Number(effectiveTotalAttempts || 0);
          const fallbackCorrect = Number(mastery?.correctCount || 0);
          const fallbackPercentage =
            fallbackAnswered > 0
              ? Number(((fallbackCorrect / fallbackAnswered) * 100).toFixed(2))
              : 0;

          progressStatus = fallbackAnswered > 0 ? "in_progress" : "not_started";
          effectiveMastery = {
            ...effectiveMastery,
            totalAttempts: fallbackAnswered,
            correctCount: fallbackCorrect,
            percentage: fallbackPercentage,
            masteryStatus: progressStatus,
          };
        }
      }

      if (standardMissing) {
        effectiveMastery = {
          ...effectiveMastery,
          isMastered: null,
          needsReview: null,
          masteryStatus: "unavailable",
          confidenceScore: null,
          needsMore: null,
        };
        progressStatus = "unavailable";
      }

      return {
        student: student.toObject(),
        mastery: effectiveMastery,
        progressStatus,
        totalAttempts: effectiveTotalAttempts,
        assessmentProgress,
      };
    }),
  );

  const summaryCounts = getProgressSummaryFromRows(
    studentsProgress,
    (item) => item.progressStatus,
  );

  res.json({
    success: true,
    data: {
      assignment,
      standardMissing,
      studentsProgress,
      summary: {
        totalStudents: studentsProgress.length,
        mastered: summaryCounts.mastered,
        inProgress: summaryCounts.inProgress,
        notStarted: summaryCounts.notStarted,
        needsReview: summaryCounts.needsReview,
        unavailable: summaryCounts.unavailable,
        masteryRate: standardMissing
          ? null
          : studentsProgress.length > 0
            ? Math.round(
                (summaryCounts.mastered / studentsProgress.length) * 100,
              )
            : 0,
      },
      academicYear: effectiveAcademicYear,
      semester: assignment.semester || null,
    },
  });
});

/**
 * @desc    Finalize standards assessment and write to SB gradebook
 * @route   POST /api/practice/assessment/finalize
 * @access  Private (Student)
 */
export const finalizeAssessment = asyncHandler(async (req, res) => {
  const { assignmentId } = req.body || {};
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  if (!assignmentId) {
    return res.status(400).json({
      success: false,
      message: "assignmentId is required",
    });
  }

  const student = await Student.findOne({
    user: req.user._id,
    status: "active",
  });
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student profile not found" });
  }

  const assignment = await StandardAssignment.findById(assignmentId)
    .populate("class", "academicYear")
    .populate("subject", "name code")
    .populate("standard", "code name");
  if (!assignment || !assignment.isActive) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
    return res.status(404).json({
      success: false,
      message: `Assignment is not available in academic year ${effectiveAcademicYear}`,
    });
  }

  const practiceConfig = getAssignmentPracticeConfig(assignment);
  if (practiceConfig.sessionType !== "assessment") {
    return res.status(400).json({
      success: false,
      message: "This assignment is not configured as an assessment",
    });
  }

  const assignmentStudents = Array.isArray(assignment.students)
    ? assignment.students
    : [];
  const assignmentClassId = assignment.class?._id || assignment.class;
  const isAssigned =
    assignmentStudents.length === 0
      ? student.currentClass?.toString() === assignmentClassId?.toString()
      : assignmentStudents.some((s) => s.toString() === student._id.toString());
  if (!isAssigned) {
    return res.status(403).json({
      success: false,
      message: "You are not assigned to this assessment",
    });
  }

  const session = await PracticeSession.findOne({
    school: req.schoolId,
    student: student._id,
    assignment: assignment._id,
    status: { $in: ["active", "completed", "expired"] },
  }).sort({ createdAt: -1 });

  if (!session) {
    return res.status(400).json({
      success: false,
      message: "No assessment session found to finalize",
    });
  }

  if (session.status === "active") {
    session.status = "completed";
    session.endedAt = new Date();
    await session.save();
  }

  const assessmentConfig = getAssessmentConfig(assignment);
  const submittedAt = new Date();
  const releaseNow = assessmentConfig.resultsVisibility === "immediate";
  const entry = await upsertAssessmentGradebookProgress({
    schoolId: req.schoolId,
    assignment,
    studentId: student._id,
    sessionId: session._id,
    status: releaseNow ? "released" : "submitted",
    submittedAt,
    releasedAt: releaseNow ? submittedAt : null,
  });
  if (releaseNow && entry.metadata?.pendingReviewCount > 0) {
    entry.status = "submitted";
    entry.releasedAt = null;
    await entry.save();
  }
  settleSupport(req, assignment._id);

  const canViewResult = isAssessmentResultVisible(assessmentConfig, entry);

  // Notify parents of completion (fire-and-forget). The score travels with the
  // email only when the release policy already allows the family to see it.
  if (assignment.notifyParents !== false) {
    notificationService
      .sendStandardAssignmentCompletedNotification({
        studentId: student._id,
        assignment,
        score: canViewResult ? (entry.score ?? null) : null,
        maxScore: canViewResult ? (entry.maxScore ?? null) : null,
      })
      .catch((err) =>
        logger.error("finalize_assessment_notif_failed", {
          error: err?.message,
        }),
      );
  }

  res.json({
    success: true,
    data: {
      assignmentId: assignment._id,
      sessionId: session._id,
      status: entry.status,
      submittedAt: entry.submittedAt,
      resultsVisible: canViewResult,
      result: canViewResult
        ? {
            score: entry.score,
            maxScore: entry.maxScore,
            percentage: entry.percentage,
            passMarks: assessmentConfig.passMarks,
            isPassed: entry.score >= assessmentConfig.passMarks,
          }
        : null,
    },
  });
});

const buildGrammarProgressDocument = ({
  student,
  items = [],
  summary = {},
  academicYear,
  semester,
}) => {
  const studentName =
    [student?.firstName, student?.lastName].filter(Boolean).join(" ").trim() ||
    "Student";
  const generatedAt = new Date().toISOString();
  const lines = [
    "# Grammar Progress Report",
    `Generated: ${generatedAt}`,
    `Student: ${studentName}`,
    `Academic Year: ${academicYear || "N/A"}`,
    `Semester: ${semester || "N/A"}`,
    "",
    "## Summary",
    `- Total assessments: ${summary?.totalAssessments || 0}`,
    `- Graded assessments: ${summary?.gradedCount || 0}`,
    `- Average percentage: ${summary?.averagePercentage ?? 0}%`,
    `- Average scale (4.0): ${summary?.averageScale4 ?? 0}`,
    "",
    "## Assessment Timeline",
  ];

  if (!Array.isArray(items) || items.length === 0) {
    lines.push("- No grammar assessment attempts yet.");
  } else {
    items.forEach((item) => {
      const levels =
        Array.isArray(item?.grammarLevels) && item.grammarLevels.length > 0
          ? item.grammarLevels.join(", ")
          : "N/A";
      const score = Number.isFinite(item?.score)
        ? `${item.score}/${item.maxScore || 0}`
        : "Pending";
      const percentage = Number.isFinite(item?.percentage)
        ? `${item.percentage}%`
        : "Pending";
      lines.push(
        `- ${item?.title || "Assessment"} | Status: ${item?.status || "not_started"} | Score: ${score} | Percentage: ${percentage} | Levels: ${levels}`,
      );
    });
  }

  return {
    title: `Grammar Progress Report - ${studentName}`,
    generatedAt,
    contentType: "text/markdown",
    markdown: lines.join("\n"),
  };
};

/**
 * @desc    Get student's SB assessment results (semester scoped)
 * @route   GET /api/practice/assessment/my-results
 * @access  Private (Student)
 */
export const getMyAssessmentResults = asyncHandler(async (req, res) => {
  const effectiveSemester = await resolveSemesterForRequest(req);
  const { effectiveAcademicYear, classIds: yearClassIds } =
    await getYearScopedClassIds(req);

  const student = await Student.findOne({
    user: req.user._id,
    status: "active",
  }).populate("currentClass", "name grade section academicYear");
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student profile not found" });
  }

  if (!Array.isArray(yearClassIds) || yearClassIds.length === 0) {
    return res.json({
      success: true,
      data: {
        items: [],
        standardAverages: [],
        summary: {
          totalAssessments: 0,
          gradedCount: 0,
          averagePercentage: 0,
          averageScale4: 0,
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const classId = student.currentClass?._id || student.currentClass;
  const normalizedClassId = classId ? classId.toString() : null;
  const isStudentClassInYear = normalizedClassId
    ? yearClassIds.some((id) => id === normalizedClassId)
    : false;
  const assignmentOrConditions = [{ students: student._id }];
  if (classId && isStudentClassInYear) {
    assignmentOrConditions.push({
      class: classId,
      $or: [
        { students: { $size: 0 } },
        { students: { $exists: false } },
        { students: null },
      ],
    });
  }

  const assignments = await StandardAssignment.find({
    isActive: true,
    class: { $in: yearClassIds },
    $or: assignmentOrConditions,
    $and: [
      {
        $or: [
          { semester: effectiveSemester },
          { semester: { $exists: false } },
          { semester: null },
        ],
      },
    ],
  })
    .populate("standard", "code name category")
    .populate("subject", "name code")
    .populate("class", "name grade section academicYear")
    .sort({ createdAt: -1 })
    .lean();

  if (assignments.length === 0) {
    return res.json({
      success: true,
      data: {
        items: [],
        standardAverages: [],
        summary: {
          totalAssessments: 0,
          gradedCount: 0,
          averagePercentage: 0,
          averageScale4: 0,
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const assessmentAssignments = assignments.filter(
    (assignment) =>
      getAssignmentPracticeConfig(assignment).sessionType === "assessment",
  );
  if (assessmentAssignments.length === 0) {
    return res.json({
      success: true,
      data: {
        items: [],
        standardAverages: [],
        summary: {
          totalAssessments: 0,
          gradedCount: 0,
          averagePercentage: 0,
          averageScale4: 0,
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const assignmentMap = new Map(
    assessmentAssignments.map((assignment) => [
      assignment._id.toString(),
      assignment,
    ]),
  );
  const assignmentIds = assessmentAssignments.map(
    (assignment) => assignment._id,
  );

  const entries = await StandardsGradebookEntry.find({
    school: req.schoolId,
    student: student._id,
    assignment: { $in: assignmentIds },
  })
    .select(
      "assignment status score maxScore percentage submittedAt releasedAt totalAnswered correctCount metadata",
    )
    .lean();
  const entryMap = new Map(
    entries.map((entry) => [entry.assignment.toString(), entry]),
  );

  const now = new Date();
  const items = [];
  for (const assignment of assessmentAssignments) {
    const assignmentId = assignment._id.toString();
    const entry = entryMap.get(assignmentId) || null;
    const assessmentConfig = getAssessmentConfig(assignment);
    const isVisible = isAssessmentResultVisible(assessmentConfig, entry, now);

    const score = isVisible ? (entry?.score ?? null) : null;
    const maxScore = isVisible
      ? (entry?.maxScore ?? assessmentConfig.maxMarks)
      : null;
    const percentage = isVisible ? (entry?.percentage ?? null) : null;
    const scale4 = Number.isFinite(percentage)
      ? percentageToScale4(percentage)
      : null;
    const assessmentKind = deriveAssessmentKind(
      assignment,
      assignment.standard,
    );
    const hidesStandard =
      assessmentKind === ASSESSMENT_KIND.GENERAL_TEST ||
      assessmentKind === ASSESSMENT_KIND.GRAMMAR_TEST;

    items.push({
      assignmentId,
      assessmentKind,
      title:
        assignment.title ||
        (hidesStandard
          ? "Assessment"
          : `${assignment.standard?.code || "STD"} Assessment`),
      standard: hidesStandard ? null : assignment.standard || null,
      subject: assignment.subject || null,
      class: assignment.class || null,
      academicYear:
        assignment.academicYear ||
        assignment.class?.academicYear ||
        effectiveAcademicYear,
      semester: assignment.semester || effectiveSemester,
      grammarLevelingEnabled: Boolean(
        assignment?.practiceConfig?.enableGrammarLeveling,
      ),
      grammarLevels: Array.isArray(assignment?.practiceConfig?.grammarLevels)
        ? assignment.practiceConfig.grammarLevels
        : [],
      status: entry?.status || "not_started",
      totalAnswered: isVisible ? (entry?.totalAnswered ?? 0) : null,
      correctCount: isVisible ? (entry?.correctCount ?? 0) : null,
      pendingReviewCount: isVisible
        ? (entry?.metadata?.pendingReviewCount ?? 0)
        : null,
      score,
      maxScore,
      percentage,
      scale4,
      isPassed:
        Number.isFinite(score) &&
        Number.isFinite(assessmentConfig.passMarks) &&
        score >= assessmentConfig.passMarks,
      passMarks: assessmentConfig.passMarks,
      submittedAt: entry?.submittedAt || null,
      releasedAt: entry?.releasedAt || null,
      resultsVisible: isVisible,
    });
  }

  const gradedItems = items.filter((item) => Number.isFinite(item.percentage));
  const averagePercentage =
    gradedItems.length > 0
      ? Number(
          (
            gradedItems.reduce(
              (sum, item) => sum + Number(item.percentage || 0),
              0,
            ) / gradedItems.length
          ).toFixed(2),
        )
      : 0;
  const averageScale4 =
    gradedItems.length > 0 ? percentageToScale4(averagePercentage) : 0;
  const summary = {
    totalAssessments: items.length,
    gradedCount: gradedItems.length,
    averagePercentage,
    averageScale4,
  };

  const progressDocument = buildGrammarProgressDocument({
    student,
    items,
    summary,
    academicYear: effectiveAcademicYear,
    semester: effectiveSemester,
  });

  const standardAccumulator = new Map();
  for (const item of gradedItems) {
    if (!item.standard) continue;
    const standardId = item.standard?._id?.toString() || "unknown";
    if (!standardAccumulator.has(standardId)) {
      standardAccumulator.set(standardId, {
        standardId,
        standardCode: item.standard?.code || "N/A",
        standardName: item.standard?.name || "Standard",
        totalAssessments: 0,
        totalPercentage: 0,
        totalScale4: 0,
      });
    }
    const aggregate = standardAccumulator.get(standardId);
    aggregate.totalAssessments += 1;
    aggregate.totalPercentage += Number(item.percentage || 0);
    aggregate.totalScale4 += Number.isFinite(item.scale4)
      ? Number(item.scale4)
      : percentageToScale4(Number(item.percentage || 0));
  }

  const standardAverages = Array.from(standardAccumulator.values()).map(
    (item) => {
      const averagePct =
        item.totalAssessments > 0
          ? Number((item.totalPercentage / item.totalAssessments).toFixed(2))
          : 0;
      return {
        standardId: item.standardId,
        standardCode: item.standardCode,
        standardName: item.standardName,
        totalAssessments: item.totalAssessments,
        averagePercentage: averagePct,
        averageScale4:
          item.totalAssessments > 0
            ? Number((item.totalScale4 / item.totalAssessments).toFixed(2))
            : 0,
      };
    },
  );

  res.json({
    success: true,
    data: {
      items,
      standardAverages,
      summary,
      progressDocument,
      academicYear: effectiveAcademicYear,
      semester: effectiveSemester,
    },
  });
});

/**
 * @desc    Get a single assessment's released result for the student or parent
 * @route   GET /api/practice/assessment/:assignmentId/my-results
 * @access  Private (Student, Parent)
 */
export const getMyAssessmentResultDetail = asyncHandler(async (req, res) => {
  const academicYear = resolveAcademicYearForRequest(req);
  const isParent = req.user?.role === "parent";

  let student = null;
  if (isParent) {
    const requestedChildId = req.query?.childId ? String(req.query.childId) : "";
    if (requestedChildId) {
      const linked = await getParentLinkedStudents({
        schoolId: req.schoolId,
        parentUser: req.user,
        academicYear,
      });
      student = linked.find((row) => String(row._id) === requestedChildId) || null;
    } else {
      const linked = await getParentLinkedStudents({
        schoolId: req.schoolId,
        parentUser: req.user,
        academicYear,
      });
      student = linked.length === 1 ? linked[0] : null;
    }
    if (!student) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to view this result",
      });
    }
  } else {
    student = await Student.findOne({
      user: req.user._id,
      status: "active",
    })
      .populate("currentClass", "name grade section academicYear")
      .lean();
    if (!student) {
      return res
        .status(404)
        .json({ success: false, message: "Student profile not found" });
    }
  }

  const assignment = await StandardAssignment.findById(req.params.assignmentId)
    .populate("standard", "code name description category")
    .populate("class", "name grade section academicYear")
    .populate("subject", "name code")
    .lean();

  if (!assignment || !assignment.isActive) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, academicYear)) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }

  const assignmentStudents = Array.isArray(assignment.students)
    ? assignment.students
    : [];
  const assignmentClassId = String(
    assignment.class?._id || assignment.class || "",
  );
  const studentClassId = String(
    student.currentClass?._id || student.currentClass || "",
  );
  const isAssigned =
    assignmentStudents.length === 0
      ? studentClassId === assignmentClassId
      : assignmentStudents.some((id) => String(id) === String(student._id));
  if (!isAssigned) {
    return res
      .status(403)
      .json({ success: false, message: "Not authorized to view this result" });
  }

  const practiceConfig = getAssignmentPracticeConfig(assignment);
  const assessmentConfig = getAssessmentConfig(assignment);
  const entry = await StandardsGradebookEntry.findOne({
    school: req.schoolId,
    student: student._id,
    assignment: assignment._id,
  })
    .select(
      "session status score maxScore percentage submittedAt releasedAt totalAnswered correctCount metadata",
    )
    .lean();

  if (!isAssessmentResultVisible(assessmentConfig, entry)) {
    return res.status(403).json({
      success: false,
      code: "RESULTS_NOT_RELEASED",
      message: "Results not yet released",
    });
  }

  const allAttempts = await PracticeAttempt.find({
    school: req.schoolId,
    student: student._id,
    assignment: assignment._id,
    status: { $in: ["answered", "pending_review"] },
  })
    .sort({ createdAt: 1 })
    .select(
      `session questionText questionType studentAnswer studentResponse correctAnswer options explanation feedbackParts answeredAt ${STUDENT_MARK_FIELDS}`,
    )
    .lean();
  // Only the sitting the recorded score came from, as in the teacher's view.
  const attempts = entry?.session
    ? allAttempts.filter(
        (attempt) => String(attempt.session || "") === String(entry.session),
      )
    : allAttempts;

  const score = entry?.score ?? null;
  const maxScore = entry?.maxScore ?? assessmentConfig.maxMarks;
  const percentage = entry?.percentage ?? null;
  const scale4 = Number.isFinite(percentage)
    ? percentageToScale4(percentage)
    : null;

  const detailAssessmentKind = deriveAssessmentKind(
    assignment,
    assignment.standard,
  );
  const detailHidesStandard =
    detailAssessmentKind === ASSESSMENT_KIND.GENERAL_TEST ||
    detailAssessmentKind === ASSESSMENT_KIND.GRAMMAR_TEST;

  // The result names its gradebook category the same way the gradebook does.
  let gradebookCategoryLabel = null;
  let gradebookCategoryLabelAr = null;
  let gradebookCategoryColor = null;
  if (assignment.gradebookCategory) {
    const categoryKey = normalizeGradebookCategoryKey(
      assignment.gradebookCategory,
    );
    const categories = await getCategories(
      req.schoolId,
      assignment.academicYear || assignment.class?.academicYear,
    ).catch(() => []);
    const matched = (categories || []).find(
      (row) => normalizeGradebookCategoryKey(row.key) === categoryKey,
    );
    gradebookCategoryLabel = matched?.label || null;
    gradebookCategoryLabelAr = matched?.labelAr || null;
    gradebookCategoryColor = matched?.color || null;
  }

  res.json({
    success: true,
    data: {
      assignmentId: String(assignment._id),
      assessmentKind: detailAssessmentKind,
      gradebookCategory: assignment.gradebookCategory || null,
      gradebookCategoryLabel,
      gradebookCategoryLabelAr,
      gradebookCategoryColor,
      title:
        assignment.title ||
        (detailHidesStandard
          ? "Assessment"
          : `${assignment.standard?.code || "STD"} Assessment`),
      standard: detailHidesStandard ? null : assignment.standard || null,
      subject: assignment.subject || null,
      class: assignment.class || null,
      submittedAt: entry?.submittedAt || null,
      releasedAt: entry?.releasedAt || null,
      score,
      maxScore,
      percentage,
      scale4,
      passMarks: assessmentConfig.passMarks,
      isPassed:
        Number.isFinite(score) &&
        Number.isFinite(assessmentConfig.passMarks) &&
        score >= assessmentConfig.passMarks,
      totalAnswered: entry?.totalAnswered ?? attempts.length,
      correctCount:
        entry?.correctCount ??
        attempts.filter((attempt) => attemptVerdict(attempt) === true).length,
      resultsVisible: true,
      questions: attempts.map((attempt) => {
        const feedback = attempt.feedbackParts || {};
        const choice = describeChoiceAnswer(attempt);
        const mark = studentAttemptMark(attempt);
        return {
          id: String(attempt._id),
          questionText: attempt.questionText || "",
          questionType: attempt.questionType,
          studentAnswer:
            choice.chosen ||
            attempt.studentAnswer ||
            describeStudentResponse({
              questionType: attempt.questionType,
              response:
                attempt.studentResponse ??
                attempt.studentAnswer ??
                null,
              question: attempt,
            }),
          correctAnswer: choice.correct || attempt.correctAnswer || "",
          // The key of a matching, ordering or fill in question in words. A choice
          // already has its words above, and here it can be only letters.
          ...(!choice.correct && feedback.displayAnswer && { correctAnswerDisplay: feedback.displayAnswer }),
          isCorrect: attemptVerdict(attempt) === true,
          score: mark.score,
          feedback:
            mark.teacherFeedback ||
            feedback.correctionOrConfirmation ||
            attempt.feedback ||
            "",
          explanation:
            feedback.explanation ||
            attempt.explanation ||
            "",
          requiresTeacherReview: attempt.status === "pending_review",
          answeredAt: attempt.answeredAt || null,
        };
      }),
      metadata: {
        sessionType: practiceConfig.sessionType,
        pendingReviewCount: entry?.metadata?.pendingReviewCount ?? 0,
      },
    },
  });
});

/**
 * @desc    Get Standards-Based gradebook for an assessment or practice assignment
 * @route   GET /api/practice/assignment/:assignmentId/gradebook
 * @access  Private (Admin, Teacher)
 */
export const getAssessmentGradebook = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const assignment = await StandardAssignment.findById(req.params.assignmentId)
    .populate("standard", "code name")
    .populate("class", "name grade section academicYear")
    .populate("subject", "name code");

  if (!assignment) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
    return res.status(404).json({
      success: false,
      message: `Assignment not found for academic year ${effectiveAcademicYear}`,
    });
  }
  const teacherCanAccessAssignment = await ensureTeacherCanAccessAssignment(
    req,
    assignment,
  );
  if (!teacherCanAccessAssignment) {
    return res.status(403).json({ success: false, message: "Not authorized" });
  }

  const practiceConfig = getAssignmentPracticeConfig(assignment);
  const isAssessment = practiceConfig.sessionType === "assessment";

  let students;
  const assignmentStudents = Array.isArray(assignment.students)
    ? assignment.students
    : [];
  if (assignmentStudents.length > 0) {
    students = await Student.find({
      _id: { $in: assignmentStudents },
      status: "active",
      academicYear: effectiveAcademicYear,
    }).select("firstName lastName studentId");
  } else {
    students = await Student.find({
      school: req.schoolId,
      ...(await classRosterFilter({
        schoolId: req.schoolId,
        classId: assignment.class._id,
      })),
    }).select("firstName lastName studentId");
  }

  // Both gradebooks count from the attempts themselves. A reviewed short answer turns into an
  // answered attempt, so a cached entry would keep showing the pre-review total forever.
  const attempts =
    students.length > 0
      ? await PracticeAttempt.find({
          school: req.schoolId,
          assignment: assignment._id,
          student: { $in: students.map((student) => student._id) },
          status: { $in: ["answered", "pending_review"] },
        })
          .select(`student ${ATTEMPT_SCORE_FIELDS}`)
          .lean()
      : [];
  const attemptsByStudent = new Map();
  const attemptListByStudent = new Map();
  attempts.forEach((attempt) => {
    const studentId = attempt.student.toString();
    if (!attemptListByStudent.has(studentId)) attemptListByStudent.set(studentId, []);
    attemptListByStudent.get(studentId).push(attempt);
  });
  attemptListByStudent.forEach((list, studentId) => {
    attemptsByStudent.set(studentId, summarizeAttemptScores(list));
  });

  let entryByStudent = new Map();
  if (isAssessment) {
    const entries = await StandardsGradebookEntry.find({
      school: req.schoolId,
      assignment: assignment._id,
    })
      .select(
        "student status totalAnswered correctCount score maxScore percentage submittedAt releasedAt academicYear semester metadata effectiveScore manualScore isManualEntry",
      )
      .lean();
    entryByStudent = new Map(
      entries.map((entry) => [entry.student.toString(), entry]),
    );
  }

  const rows = await Promise.all(
    students.map(async (student) => {
      if (!isAssessment) {
        const attemptTotals = attemptsByStudent.get(student._id.toString()) || {
          totalAnswered: 0,
          correctCount: 0,
          pendingReviewCount: 0,
        };
        const percentage =
          attemptTotals.totalAnswered > 0
            ? Number(
                (
                  (attemptTotals.correctCount / attemptTotals.totalAnswered) *
                  100
                ).toFixed(2),
              )
            : null;
        return {
          student: student.toObject(),
          status:
            attemptTotals.totalAnswered > 0 ||
            attemptTotals.pendingReviewCount > 0
              ? "in_progress"
              : "not_started",
          totalAnswered: attemptTotals.totalAnswered,
          correctCount: attemptTotals.correctCount,
          pendingReviewCount: attemptTotals.pendingReviewCount,
          score: attemptTotals.correctCount,
          maxScore: attemptTotals.totalAnswered,
          percentage,
          scale4: null,
          isManualEntry: false,
          submittedAt: null,
          releasedAt: null,
          academicYear: assignment.academicYear || null,
          semester: assignment.semester || null,
          tabSwitchCount: 0,
        };
      }

      const existing = entryByStudent.get(student._id.toString());
      if (existing) {
        const liveTotals = attemptsByStudent.get(student._id.toString()) || {
          totalAnswered: 0,
          correctCount: 0,
        };
        const maxScore =
          Number(existing.maxScore) || getAssessmentConfig(assignment).maxMarks;
        const { score, percentage } = buildAssessmentScore({
          correctCount: liveTotals.correctCount,
          totalAnswered: liveTotals.totalAnswered,
          earnedScore: liveTotals.earnedScore,
          maxMarks: maxScore,
        });
        const scale4 =
          existing.isManualEntry && existing.manualScore != null
            ? existing.manualScore
            : percentageToScale4(percentage);
        // Heal the stored row while we are here, so the SB gradebook and released results
        // show the same reviewed counts instead of keeping the pre-review total.
        if (
          liveTotals.totalAnswered !== existing.totalAnswered ||
          liveTotals.correctCount !== existing.correctCount
        ) {
          try {
            await StandardsGradebookEntry.updateOne(
              { _id: existing._id },
              {
                $set: {
                  totalAnswered: liveTotals.totalAnswered,
                  correctCount: liveTotals.correctCount,
                  score,
                  percentage,
                  ...(existing.isManualEntry && existing.manualScore != null
                    ? {}
                    : { effectiveScore: percentageToScale4(percentage) }),
                },
              },
            );
          } catch (err) {
            logger.error("gradebook_lazy_refresh_failed", {
              entryId: existing._id,
              error: err?.message || String(err),
            });
          }
          // Keep the category grade in step with the healed total.
          await syncGeneralTestGrade({
            schoolId: req.schoolId,
            assignment,
            entry: {
              student: student._id,
              status: existing.status,
              score,
              maxScore,
              submittedAt: existing.submittedAt || null,
            },
          });
        }
        return {
          student: student.toObject(),
          status: existing.status,
          totalAnswered: liveTotals.totalAnswered,
          correctCount: liveTotals.correctCount,
          score,
          maxScore,
          percentage,
          scale4,
          isManualEntry: existing.isManualEntry || false,
          submittedAt: existing.submittedAt || null,
          releasedAt: existing.releasedAt || null,
          academicYear:
            existing.academicYear || assignment.academicYear || null,
          semester: existing.semester || assignment.semester || null,
          tabSwitchCount: existing.metadata?.tabSwitchCount || 0,
        };
      }

      const answeredCount =
        attemptsByStudent.get(student._id.toString())?.totalAnswered || 0;
      return {
        student: student.toObject(),
        status: answeredCount > 0 ? "in_progress" : "not_started",
        totalAnswered: answeredCount,
        correctCount: null,
        score: null,
        maxScore: null,
        percentage: null,
        scale4: null,
        submittedAt: null,
        releasedAt: null,
        academicYear: assignment.academicYear || null,
        semester: assignment.semester || null,
        tabSwitchCount: 0,
      };
    }),
  );

  const statusSummary = rows.reduce(
    (acc, row) => {
      if (row.status === "released") acc.released += 1;
      else if (row.status === "submitted") acc.submitted += 1;
      else if (row.status === "in_progress") acc.inProgress += 1;
      else acc.notStarted += 1;
      return acc;
    },
    { released: 0, submitted: 0, inProgress: 0, notStarted: 0 },
  );

  const gradedRows = rows.filter((row) => Number.isFinite(row.percentage));
  const averagePercentage =
    gradedRows.length > 0
      ? Number(
          (
            gradedRows.reduce(
              (sum, row) => sum + Number(row.percentage || 0),
              0,
            ) / gradedRows.length
          ).toFixed(2),
        )
      : 0;
  const averageScale4 =
    gradedRows.length > 0 ? percentageToScale4(averagePercentage) : 0;

  res.json({
    success: true,
    data: {
      assignment: {
        _id: assignment._id,
        title: assignment.title || null,
        standard: assignment.standard,
        class: assignment.class,
        subject: assignment.subject,
        assessmentConfig: getAssessmentConfig(assignment),
        gradebookCategory: assignment.gradebookCategory || null,
        practiceConfig: { sessionType: practiceConfig.sessionType },
        academicYear:
          assignment.academicYear || assignment.class?.academicYear || null,
        semester: assignment.semester || null,
      },
      rows,
      summary: {
        totalStudents: rows.length,
        ...statusSummary,
        averagePercentage,
        averageScale4,
      },
      academicYear: effectiveAcademicYear,
      semester: assignment.semester || null,
    },
  });
});

/**
 * @desc    Get averaged standards gradebook across repeated formal assessments
 * @route   GET /api/practice/assessment/standard-average
 * @access  Private (Admin, Teacher)
 */
export const getStandardAverageGradebook = asyncHandler(async (req, res) => {
  const { classId, subjectId, standardId } = req.query || {};
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const effectiveSemester = await resolveSemesterForRequest(req);

  if (!classId || !subjectId || !standardId) {
    return res.status(400).json({
      success: false,
      message: "classId, subjectId and standardId are required",
    });
  }
  const teacherCanAccessClassSubject = await ensureTeacherCanAccessClassSubject(
    req,
    classId,
    subjectId,
  );
  if (!teacherCanAccessClassSubject) {
    return res.status(403).json({ success: false, message: "Not authorized" });
  }

  const assignments = await StandardAssignment.find({
    school: req.schoolId,
    isActive: true,
    class: classId,
    subject: subjectId,
    standard: standardId,
    "practiceConfig.sessionType": "assessment",
    $or: [
      { semester: effectiveSemester },
      { semester: null },
      { semester: { $exists: false } },
    ],
  })
    .select("_id title class subject standard academicYear semester")
    .lean();

  const assignmentIds = assignments.map((item) => item._id);
  const students = await Student.find({
    school: req.schoolId,
    ...(await classRosterFilter({ schoolId: req.schoolId, classId })),
  })
    .select("firstName lastName studentId")
    .lean();

  const entries =
    assignmentIds.length > 0
      ? await StandardsGradebookEntry.find({
          school: req.schoolId,
          assignment: { $in: assignmentIds },
          class: classId,
          subject: subjectId,
          standard: standardId,
        })
          .select(
            "student assignment percentage score maxScore status submittedAt releasedAt",
          )
          .lean()
      : [];

  const entriesByStudent = new Map();
  entries.forEach((entry) => {
    const key = entry.student.toString();
    if (!entriesByStudent.has(key)) {
      entriesByStudent.set(key, []);
    }
    entriesByStudent.get(key).push(entry);
  });

  const rows = students.map((student) => {
    const list = entriesByStudent.get(student._id.toString()) || [];
    const percentages = list
      .map((entry) => Number(entry.percentage))
      .filter((value) => Number.isFinite(value));
    const averagePercentage =
      percentages.length > 0
        ? Number(
            (
              percentages.reduce((sum, value) => sum + value, 0) /
              percentages.length
            ).toFixed(2),
          )
        : null;

    return {
      student,
      attemptCount: list.length,
      gradedAttemptCount: percentages.length,
      averagePercentage,
      averageScale4: Number.isFinite(averagePercentage)
        ? percentageToScale4(averagePercentage)
        : null,
      attempts: list
        .map((entry) => ({
          assignmentId: entry.assignment,
          percentage: entry.percentage,
          score: entry.score,
          maxScore: entry.maxScore,
          status: entry.status,
          submittedAt: entry.submittedAt || null,
          releasedAt: entry.releasedAt || null,
        }))
        .sort((left, right) => {
          const leftTime = left.submittedAt
            ? new Date(left.submittedAt).getTime()
            : 0;
          const rightTime = right.submittedAt
            ? new Date(right.submittedAt).getTime()
            : 0;
          return rightTime - leftTime;
        }),
    };
  });

  const gradedRows = rows.filter((row) =>
    Number.isFinite(row.averagePercentage),
  );
  const classAveragePercentage =
    gradedRows.length > 0
      ? Number(
          (
            gradedRows.reduce(
              (sum, row) => sum + Number(row.averagePercentage || 0),
              0,
            ) / gradedRows.length
          ).toFixed(2),
        )
      : 0;

  res.json({
    success: true,
    data: {
      rows,
      assignmentCount: assignments.length,
      assignments,
      summary: {
        totalStudents: rows.length,
        gradedStudents: gradedRows.length,
        classAveragePercentage,
        classAverageScale4: percentageToScale4(classAveragePercentage),
      },
      filters: {
        classId,
        subjectId,
        standardId,
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    },
  });
});

/**
 * @desc    Dedicated Standards-Based gradebook view with filters and pagination
 * @route   GET /api/practice/sb-gradebook
 * @access  Private (Admin, Teacher, Department Principal)
 */
export const getSBGradebook = asyncHandler(async (req, res) => {
  const {
    classId,
    studentId,
    subjectId,
    standardId,
    sessionType,
    fromDate,
    toDate,
    search,
    sortBy = "lastActivityAt",
    sortOrder = "desc",
    status,
  } = req.query || {};

  const page = parsePositiveInt(req.query?.page, 1);
  const limit = Math.min(parsePositiveInt(req.query?.limit, 25), 200);
  const normalizedSortOrder = normalizeSortOrder(sortOrder);
  const statusFilter = new Set(parseCommaList(status));
  const searchTerm = String(search || "")
    .trim()
    .toLowerCase();
  const fromTime = toTimeOrNull(fromDate);
  const toTime = toTimeOrNull(toDate);

  // Read scoringMode for this school
  const schoolDoc = await School.findById(req.schoolId)
    .select("settings.standardsGradebook")
    .lean();
  const scoringMode =
    schoolDoc?.settings?.standardsGradebook?.scoringMode || "average";

  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const effectiveSemester = await resolveSemesterForRequest(req);

  const { classIds: yearClassIds } = await getYearScopedClassIds(
    req,
    classId ? [classId] : null,
  );

  let allowedClassIds = yearClassIds;
  if (req.user?.role === "teacher") {
    const teacher = await resolveTeacherProfile(req);
    if (!teacher) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
    }
    const teacherClassIds = await getTeacherClassIds(teacher._id);
    const teacherClassSet = new Set(teacherClassIds.map((id) => id.toString()));
    allowedClassIds = yearClassIds.filter((id) =>
      teacherClassSet.has(String(id)),
    );
  }

  if (!allowedClassIds.length) {
    return res.json({
      success: true,
      data: {
        rows: [],
        summary: {
          totalRows: 0,
          totalStudents: 0,
          mastered: 0,
          inProgress: 0,
          notStarted: 0,
          needsReview: 0,
          submitted: 0,
          released: 0,
          averageMastery: 0,
          averagePercentage: 0,
        },
        pagination: { page, limit, total: 0, pages: 0 },
        filterOptions: {
          classes: [],
          subjects: [],
          standards: [],
          students: [],
          statuses: [],
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const assignmentQuery = {
    school: req.schoolId,
    isActive: true,
    class: { $in: allowedClassIds },
    $or: [
      { semester: effectiveSemester },
      { semester: null },
      { semester: { $exists: false } },
    ],
  };

  if (subjectId) assignmentQuery.subject = subjectId;
  if (standardId) assignmentQuery.standard = standardId;
  if (sessionType) assignmentQuery["practiceConfig.sessionType"] = sessionType;

  const assignments = await StandardAssignment.find(assignmentQuery)
    .select(
      "_id title class subject standard assignedDate dueDate practiceConfig students",
    )
    .populate("class", "name grade section")
    .populate("subject", "name code")
    .populate("standard", "code name masteryThreshold masteryMinQuestions")
    .lean();

  if (!assignments.length) {
    return res.json({
      success: true,
      data: {
        rows: [],
        summary: {
          totalRows: 0,
          totalStudents: 0,
          mastered: 0,
          inProgress: 0,
          notStarted: 0,
          needsReview: 0,
          submitted: 0,
          released: 0,
          averageMastery: 0,
          averagePercentage: 0,
        },
        pagination: { page, limit, total: 0, pages: 0 },
        filterOptions: {
          classes: [],
          subjects: [],
          standards: [],
          students: [],
          statuses: [],
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const assignmentIds = assignments.map((assignment) => assignment._id);
  const assignmentMap = new Map(
    assignments.map((assignment) => [String(assignment._id), assignment]),
  );

  const classIdSet = new Set(
    assignments
      .map((assignment) => String(assignment.class?._id || assignment.class))
      .filter(Boolean),
  );
  const generalClassIdSet = new Set();
  const targetedStudentIdSet = new Set();

  assignments.forEach((assignment) => {
    const assignmentStudentIds = Array.isArray(assignment.students)
      ? assignment.students.map((value) => String(value)).filter(Boolean)
      : [];

    if (assignmentStudentIds.length > 0) {
      assignmentStudentIds.forEach((id) => targetedStudentIdSet.add(id));
      return;
    }

    const assignmentClassId = String(
      assignment.class?._id || assignment.class || "",
    );
    if (assignmentClassId) generalClassIdSet.add(assignmentClassId);
  });

  const studentQuery = {
    school: req.schoolId,
    status: "active",
    academicYear: effectiveAcademicYear,
  };

  const studentOrFilters = [];
  if (generalClassIdSet.size > 0) {
    studentOrFilters.push({
      currentClass: { $in: Array.from(generalClassIdSet) },
    });
  }
  if (targetedStudentIdSet.size > 0) {
    studentOrFilters.push({ _id: { $in: Array.from(targetedStudentIdSet) } });
  }

  if (studentOrFilters.length > 0) {
    studentQuery.$or = studentOrFilters;
  } else {
    studentQuery.currentClass = { $in: Array.from(classIdSet) };
  }

  if (studentId) studentQuery._id = studentId;

  const students = await Student.find(studentQuery)
    .select("_id firstName lastName studentId currentClass")
    .lean();
  const studentMap = new Map(
    students.map((student) => [String(student._id), student]),
  );

  if (!students.length) {
    return res.json({
      success: true,
      data: {
        rows: [],
        summary: {
          totalRows: 0,
          totalStudents: 0,
          mastered: 0,
          inProgress: 0,
          notStarted: 0,
          needsReview: 0,
          submitted: 0,
          released: 0,
          averageMastery: 0,
          averagePercentage: 0,
        },
        pagination: { page, limit, total: 0, pages: 0 },
        filterOptions: {
          classes: [],
          subjects: [],
          standards: [],
          students: [],
          statuses: [],
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const studentIds = students.map((student) => student._id);
  const attemptQuery = {
    school: req.schoolId,
    assignment: { $in: assignmentIds },
    student: { $in: studentIds },
    status: "answered",
  };
  if (fromTime || toTime) {
    attemptQuery.answeredAt = {};
    if (fromTime) attemptQuery.answeredAt.$gte = new Date(fromTime);
    if (toTime) attemptQuery.answeredAt.$lte = new Date(toTime);
  }

  const attempts = await PracticeAttempt.find(attemptQuery)
    .select("student assignment isCorrect answeredAt createdAt")
    .lean();

  const entryQuery = {
    school: req.schoolId,
    assignment: { $in: assignmentIds },
    student: { $in: studentIds },
  };
  if (fromTime || toTime) {
    entryQuery.updatedAt = {};
    if (fromTime) entryQuery.updatedAt.$gte = new Date(fromTime);
    if (toTime) entryQuery.updatedAt.$lte = new Date(toTime);
  }

  const gradebookEntries = await StandardsGradebookEntry.find(entryQuery)
    .select(
      "student assignment status percentage submittedAt releasedAt updatedAt",
    )
    .lean();

  const bucketMap = new Map();
  const assignmentBucketById = new Map();

  assignments.forEach((assignment) => {
    const classDoc = assignment.class || {};
    const subjectDoc = assignment.subject || {};
    const standardDoc = assignment.standard || {};
    const key = [
      String(classDoc._id || assignment.class || ""),
      String(subjectDoc._id || assignment.subject || ""),
      String(standardDoc._id || assignment.standard || ""),
    ].join("|");

    if (!bucketMap.has(key)) {
      bucketMap.set(key, {
        key,
        class: {
          _id: classDoc._id || assignment.class,
          name: classDoc.name || "",
          grade: classDoc.grade || null,
          section: classDoc.section || null,
        },
        subject: {
          _id: subjectDoc._id || assignment.subject,
          name: subjectDoc.name || "",
          code: subjectDoc.code || "",
        },
        standard: {
          _id: standardDoc._id || assignment.standard,
          code: standardDoc.code || "",
          name: standardDoc.name || "",
          masteryThreshold: Number(standardDoc.masteryThreshold || 80),
          masteryMinQuestions: Number(standardDoc.masteryMinQuestions || 5),
        },
        sessionType: assignment.practiceConfig?.sessionType || "practice",
        assignments: [],
      });
    }

    bucketMap.get(key).assignments.push({
      _id: assignment._id,
      title: assignment.title || null,
      assignedDate: assignment.assignedDate || null,
      dueDate: assignment.dueDate || null,
      studentIds: Array.isArray(assignment.students)
        ? assignment.students.map((value) => String(value)).filter(Boolean)
        : [],
    });
    assignmentBucketById.set(String(assignment._id), key);
  });

  const rowMap = new Map();

  const isStudentAssignedToAssignment = ({ student, assignment, classId }) => {
    const assignmentStudentIds = Array.isArray(assignment.studentIds)
      ? assignment.studentIds
      : [];

    if (assignmentStudentIds.length > 0) {
      return assignmentStudentIds.includes(String(student._id));
    }

    return String(student.currentClass || "") === String(classId || "");
  };

  const ensureRow = (student, bucket) => {
    const assignedAssignments = bucket.assignments.filter((assignment) =>
      isStudentAssignedToAssignment({
        student,
        assignment,
        classId: bucket.class._id,
      }),
    );
    if (!assignedAssignments.length) return null;

    const rowKey = `${student._id}|${bucket.key}`;
    if (!rowMap.has(rowKey)) {
      rowMap.set(rowKey, {
        rowKey,
        student: {
          _id: student._id,
          firstName: student.firstName || "",
          lastName: student.lastName || "",
          studentId: student.studentId || "",
        },
        class: bucket.class,
        subject: bucket.subject,
        standard: bucket.standard,
        sessionType: bucket.sessionType,
        assignments: assignedAssignments,
        totalAssignments: assignedAssignments.length,
        totalAttempts: 0,
        correctCount: 0,
        masteryPercentage: 0,
        averagePercentage: null,
        submittedCount: 0,
        releasedCount: 0,
        lastActivityAt: null,
        status: "not_started",
      });
    }
    return rowMap.get(rowKey);
  };

  students.forEach((student) => {
    const classIdValue = String(student.currentClass || "");
    bucketMap.forEach((bucket) => {
      if (String(bucket.class._id || "") !== classIdValue) return;
      ensureRow(student, bucket);
    });
  });

  attempts.forEach((attempt) => {
    const student = studentMap.get(String(attempt.student));
    const assignment = assignmentMap.get(String(attempt.assignment));
    const bucketKey = assignmentBucketById.get(String(attempt.assignment));
    if (!student || !bucketKey || !bucketMap.has(bucketKey)) return;
    if (
      assignment &&
      !isStudentAssignedToAssignment({
        student,
        assignment: {
          studentIds: Array.isArray(assignment.students)
            ? assignment.students.map((value) => String(value)).filter(Boolean)
            : [],
        },
        classId: assignment.class?._id || assignment.class,
      })
    ) {
      return;
    }
    const row = ensureRow(student, bucketMap.get(bucketKey));
    if (!row) return;
    row.totalAttempts += 1;
    if (attempt.isCorrect) row.correctCount += 1;
    const activityTime = toTimeOrNull(attempt.answeredAt || attempt.createdAt);
    if (
      activityTime &&
      (!row.lastActivityAt || activityTime > row.lastActivityAt)
    ) {
      row.lastActivityAt = activityTime;
    }
  });

  const percentageTotalsByRow = new Map();
  gradebookEntries.forEach((entry) => {
    const student = studentMap.get(String(entry.student));
    const assignment = assignmentMap.get(String(entry.assignment));
    const bucketKey = assignmentBucketById.get(String(entry.assignment));
    if (!student || !bucketKey || !bucketMap.has(bucketKey)) return;
    if (
      assignment &&
      !isStudentAssignedToAssignment({
        student,
        assignment: {
          studentIds: Array.isArray(assignment.students)
            ? assignment.students.map((value) => String(value)).filter(Boolean)
            : [],
        },
        classId: assignment.class?._id || assignment.class,
      })
    ) {
      return;
    }
    const row = ensureRow(student, bucketMap.get(bucketKey));
    if (!row) return;

    if (entry.status === "submitted") row.submittedCount += 1;
    if (entry.status === "released") row.releasedCount += 1;

    if (Number.isFinite(Number(entry.percentage))) {
      const existing = percentageTotalsByRow.get(row.rowKey) || {
        total: 0,
        count: 0,
        latestTime: 0,
        latestPercentage: null,
        maxPercentage: -Infinity,
      };
      existing.total += Number(entry.percentage);
      existing.count += 1;
      const entryTime =
        toTimeOrNull(
          entry.releasedAt || entry.submittedAt || entry.updatedAt,
        ) || 0;
      if (entryTime > (existing.latestTime || 0)) {
        existing.latestTime = entryTime;
        existing.latestPercentage = Number(entry.percentage);
      }
      if (Number(entry.percentage) > (existing.maxPercentage ?? -Infinity)) {
        existing.maxPercentage = Number(entry.percentage);
      }
      percentageTotalsByRow.set(row.rowKey, existing);
    }

    const activityTime = toTimeOrNull(
      entry.releasedAt || entry.submittedAt || entry.updatedAt,
    );
    if (
      activityTime &&
      (!row.lastActivityAt || activityTime > row.lastActivityAt)
    ) {
      row.lastActivityAt = activityTime;
    }
  });

  let rows = Array.from(rowMap.values()).map((row) => {
    const masteryPercentage =
      row.totalAttempts > 0
        ? Number(((row.correctCount / row.totalAttempts) * 100).toFixed(2))
        : 0;

    const percentageStats = percentageTotalsByRow.get(row.rowKey);
    let averagePercentage = null;
    if (percentageStats && percentageStats.count > 0) {
      if (scoringMode === "latest") {
        averagePercentage =
          percentageStats.latestPercentage ??
          Number((percentageStats.total / percentageStats.count).toFixed(2));
      } else if (scoringMode === "highest") {
        averagePercentage =
          percentageStats.maxPercentage !== -Infinity
            ? percentageStats.maxPercentage
            : Number(
                (percentageStats.total / percentageStats.count).toFixed(2),
              );
      } else {
        averagePercentage = Number(
          (percentageStats.total / percentageStats.count).toFixed(2),
        );
      }
    }

    const statusValue = resolveSbRowStatus({
      totalAttempts: row.totalAttempts,
      masteryPercentage,
      threshold: row.standard.masteryThreshold || 80,
      minQuestions: row.standard.masteryMinQuestions || 5,
      submittedCount: row.submittedCount,
      releasedCount: row.releasedCount,
    });

    return {
      ...row,
      masteryPercentage,
      averagePercentage,
      lastActivityAt: row.lastActivityAt
        ? new Date(row.lastActivityAt).toISOString()
        : null,
      status: statusValue,
    };
  });

  if (statusFilter.size > 0) {
    rows = rows.filter((row) =>
      statusFilter.has(String(row.status || "").toLowerCase()),
    );
  }

  if (searchTerm) {
    rows = rows.filter((row) => {
      const haystack = [
        row.student.firstName,
        row.student.lastName,
        row.student.studentId,
        row.standard.code,
        row.standard.name,
        row.subject.name,
        row.class.name,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(searchTerm);
    });
  }

  const summary = rows.reduce(
    (acc, row) => {
      acc.totalRows += 1;
      acc.totalStudentsSet.add(String(row.student._id));
      if (row.status === "mastered") acc.mastered += 1;
      else if (row.status === "in_progress") acc.inProgress += 1;
      else if (row.status === "needs_review") acc.needsReview += 1;
      else if (row.status === "submitted") acc.submitted += 1;
      else if (row.status === "released") acc.released += 1;
      else acc.notStarted += 1;

      acc.masterySum += Number(row.masteryPercentage || 0);
      if (Number.isFinite(Number(row.averagePercentage))) {
        acc.percentageSum += Number(row.averagePercentage);
        acc.percentageCount += 1;
      }
      return acc;
    },
    {
      totalRows: 0,
      totalStudentsSet: new Set(),
      mastered: 0,
      inProgress: 0,
      notStarted: 0,
      needsReview: 0,
      submitted: 0,
      released: 0,
      masterySum: 0,
      percentageSum: 0,
      percentageCount: 0,
    },
  );

  const sortReaders = {
    student: (row) =>
      `${row.student.firstName} ${row.student.lastName}`.trim().toLowerCase(),
    class: (row) => String(row.class.name || "").toLowerCase(),
    subject: (row) => String(row.subject.name || "").toLowerCase(),
    standard: (row) =>
      String(row.standard.code || row.standard.name || "").toLowerCase(),
    status: (row) => String(row.status || "").toLowerCase(),
    masteryPercentage: (row) => Number(row.masteryPercentage || 0),
    averagePercentage: (row) => Number(row.averagePercentage || -1),
    lastActivityAt: (row) => toTimeOrNull(row.lastActivityAt) || 0,
    totalAttempts: (row) => Number(row.totalAttempts || 0),
  };
  const sortReader = sortReaders[sortBy] || sortReaders.lastActivityAt;

  rows.sort((left, right) => {
    const a = sortReader(left);
    const b = sortReader(right);
    if (a < b) return normalizedSortOrder === "asc" ? -1 : 1;
    if (a > b) return normalizedSortOrder === "asc" ? 1 : -1;
    return 0;
  });

  const total = rows.length;
  const pages = total > 0 ? Math.ceil(total / limit) : 0;
  const pagedRows = rows.slice((page - 1) * limit, (page - 1) * limit + limit);

  const classOptionsMap = new Map();
  const subjectOptionsMap = new Map();
  const standardOptionsMap = new Map();
  const studentOptionsMap = new Map();

  rows.forEach((row) => {
    classOptionsMap.set(String(row.class._id), row.class);
    subjectOptionsMap.set(String(row.subject._id), row.subject);
    standardOptionsMap.set(String(row.standard._id), row.standard);
    studentOptionsMap.set(String(row.student._id), row.student);
  });

  res.json({
    success: true,
    data: {
      rows: pagedRows,
      scoringMode,
      summary: {
        totalRows: summary.totalRows,
        totalStudents: summary.totalStudentsSet.size,
        mastered: summary.mastered,
        inProgress: summary.inProgress,
        notStarted: summary.notStarted,
        needsReview: summary.needsReview,
        submitted: summary.submitted,
        released: summary.released,
        averageMastery:
          summary.totalRows > 0
            ? Number((summary.masterySum / summary.totalRows).toFixed(2))
            : 0,
        averagePercentage:
          summary.percentageCount > 0
            ? Number(
                (summary.percentageSum / summary.percentageCount).toFixed(2),
              )
            : 0,
      },
      pagination: {
        page,
        limit,
        total,
        pages,
      },
      filterOptions: {
        classes: Array.from(classOptionsMap.values()),
        subjects: Array.from(subjectOptionsMap.values()),
        standards: Array.from(standardOptionsMap.values()),
        students: Array.from(studentOptionsMap.values()),
        statuses: [
          "not_started",
          "in_progress",
          "needs_review",
          "mastered",
          "submitted",
          "released",
        ],
      },
      academicYear: effectiveAcademicYear,
      semester: effectiveSemester,
      filters: {
        classId: classId || null,
        studentId: studentId || null,
        subjectId: subjectId || null,
        standardId: standardId || null,
        sessionType: sessionType || null,
        fromDate: fromDate || null,
        toDate: toDate || null,
        search: search || "",
        status: statusFilter.size > 0 ? Array.from(statusFilter) : [],
      },
    },
  });
});

/**
 * @desc    Release submitted assessment results to students
 * @route   POST /api/practice/assessment/:assignmentId/release
 * @access  Private (Admin, Teacher)
 */
export const releaseAssessmentResults = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const assignment = await StandardAssignment.findById(
    req.params.assignmentId,
  ).populate("class", "academicYear");

  if (!assignment) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
    return res.status(404).json({
      success: false,
      message: `Assignment not found for academic year ${effectiveAcademicYear}`,
    });
  }
  const teacherCanAccessAssignment = await ensureTeacherCanAccessAssignment(
    req,
    assignment,
  );
  if (!teacherCanAccessAssignment) {
    return res.status(403).json({ success: false, message: "Not authorized" });
  }
  const practiceConfig = getAssignmentPracticeConfig(assignment);
  if (practiceConfig.sessionType !== "assessment") {
    return res.status(400).json({
      success: false,
      message: "This assignment is not an assessment",
    });
  }

  const now = new Date();
  const result = await StandardsGradebookEntry.updateMany(
    {
      school: req.schoolId,
      assignment: assignment._id,
      status: "submitted",
      "metadata.pendingReviewCount": { $not: { $gt: 0 } },
    },
    {
      $set: { status: "released", releasedAt: now },
    },
  );

  if (assignment.assessmentConfig?.resultsVisibility !== "immediate") {
    assignment.assessmentConfig.resultsReleaseAt = now;
    await assignment.save();
  }

  // Releasing a General test is what makes its category grade appear.
  if (assignment.gradebookCategory) {
    const releasedEntries = await StandardsGradebookEntry.find({
      school: req.schoolId,
      assignment: assignment._id,
      status: "released",
    })
      .select("student status score maxScore submittedAt releasedAt")
      .lean();
    await Promise.all(
      releasedEntries.map((entry) =>
        syncGeneralTestGrade({ schoolId: req.schoolId, assignment, entry }),
      ),
    );
  }

  await settleSupport(req, assignment._id);

  const updatedCount = result.modifiedCount || 0;
  res.json({
    success: true,
    message:
      updatedCount > 0
        ? "Assessment results released"
        : "No submitted results were pending release",
    data: {
      updatedCount,
      assignmentId: assignment._id,
      releasedAt: now,
    },
  });
});

const loadRubricReviewAssignment = async (req) => {
  const assignment = await StandardAssignment.findById(req.params.assignmentId)
    .populate("class", "academicYear")
    .populate("subject", "name")
    .populate("standard", "name code");
  if (!assignment || !isClassInAcademicYear(assignment.class, resolveAcademicYearForRequest(req))) {
    return { error: [404, "Assignment not found"] };
  }
  if (assignment.school && String(assignment.school) !== String(req.schoolId)) {
    return { error: [404, "Assignment not found"] };
  }
  if (!(await ensureTeacherCanAccessAssignment(req, assignment))) {
    return { error: [403, "Not authorized"] };
  }
  if (getAssignmentPracticeConfig(assignment).sessionType !== "assessment") {
    return { error: [400, "This assignment is not an assessment"] };
  }
  return { assignment };
};

export const getInAppQuizReviews = asyncHandler(async (req, res) => {
  const { assignment, error } = await loadRubricReviewAssignment(req);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });
  const data = await listInAppQuizReviews({
    schoolId: req.schoolId,
    assignment,
    studentId: req.query.studentId || null,
  });
  res.json({ success: true, data });
});

const sendReviewError = (res, err) => res
  .status(err.statusCode || 500)
  .json({ success: false, message: err.message, code: err.code });

// After scores change: recount the gradebook row, and release the result at
// once when nothing is waiting and the quiz releases immediately.
const finalizeReviewedStudent = async ({ schoolId, assignment, studentId }) => {
  const entry = await refreshAssessmentGradebookTotals({ schoolId, assignment, studentId });
  if (entry && entry.metadata?.pendingReviewCount === 0
    && getAssessmentConfig(assignment).resultsVisibility === "immediate") {
    const releasedEntry = await StandardsGradebookEntry.findByIdAndUpdate(
      entry._id,
      { $set: { status: "released", releasedAt: entry.submittedAt || new Date() } },
      { new: true },
    );
    await syncGeneralTestGrade({ schoolId, assignment, entry: releasedEntry });
  }
  return entry;
};

export const gradeInAppQuizReview = asyncHandler(async (req, res) => {
  const { assignment, error } = await loadRubricReviewAssignment(req);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });
  const studentId = String(req.body?.studentId || "");
  if (!mongoose.isValidObjectId(studentId)) {
    return res.status(400).json({ success: false, message: "Choose a student." });
  }
  try {
    const result = await gradeInAppQuizStudent({
      schoolId: req.schoolId,
      assignment,
      studentId,
      regrade: req.body?.regrade === true,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    sendReviewError(res, err);
  }
});

export const gradeAllInAppQuizReviews = asyncHandler(async (req, res) => {
  const { assignment, error } = await loadRubricReviewAssignment(req);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });
  try {
    const result = await gradeAllInAppQuizStudents({ schoolId: req.schoolId, assignment });
    res.json({ success: true, data: result });
  } catch (err) {
    sendReviewError(res, err);
  }
});

export const approveInAppQuizReview = asyncHandler(async (req, res) => {
  const { assignment, error } = await loadRubricReviewAssignment(req);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });
  const studentId = String(req.body?.studentId || "");
  if (!mongoose.isValidObjectId(studentId)) {
    return res.status(400).json({ success: false, message: "Choose a student." });
  }
  try {
    const result = await approveInAppQuizStudent({
      schoolId: req.schoolId,
      assignment,
      studentId,
      actorId: req.user._id,
      questions: req.body?.questions,
    });
    await finalizeReviewedStudent({ schoolId: req.schoolId, assignment, studentId });
    await settleSupport(req, assignment._id);
    res.json({ success: true, data: result });
  } catch (err) {
    sendReviewError(res, err);
  }
});

export const approveSuggestedInAppQuizReviews = asyncHandler(async (req, res) => {
  const { assignment, error } = await loadRubricReviewAssignment(req);
  if (error) return res.status(error[0]).json({ success: false, message: error[1] });
  try {
    const result = await approveSuggestedInAppQuizStudents({
      schoolId: req.schoolId,
      assignment,
      actorId: req.user._id,
    });
    for (const studentId of result.studentIds) {
      await finalizeReviewedStudent({ schoolId: req.schoolId, assignment, studentId });
    }
    await settleSupport(req, assignment._id);
    res.json({
      success: true,
      data: { approved: result.approved, answers: result.answers, skipped: result.skipped },
    });
  } catch (err) {
    sendReviewError(res, err);
  }
});

/**
 * @desc    Log a practice integrity event (tab change, blur, focus)
 * @route   POST /api/practice/integrity-event
 * @access  Private (Student)
 */
export const logIntegrityEvent = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const body = req.body ?? {};
  let parsed;
  try {
    parsed = integrityEventSchema.safeParse(body);
  } catch (zodError) {
    return res.json({
      success: true,
      data: { eventId: null, ignored: true },
    });
  }
  if (!parsed.success) {
    return res.json({
      success: true,
      data: { eventId: null, ignored: true },
    });
  }

  const student = await Student.findOne({
    user: req.user._id,
    status: "active",
  });
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student profile not found" });
  }

  const assignment = await StandardAssignment.findById(parsed.data.assignmentId)
    .populate("standard")
    .populate("class", "academicYear");

  if (!assignment || !assignment.isActive) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
    return res.status(404).json({
      success: false,
      message: `Assignment not found for academic year ${effectiveAcademicYear}`,
    });
  }

  const assignmentStudents = Array.isArray(assignment.students)
    ? assignment.students
    : [];
  const assignmentClassId = assignment.class?._id || assignment.class;
  const isAssigned =
    assignmentStudents.length === 0
      ? student.currentClass?.toString() === assignmentClassId?.toString()
      : assignmentStudents.some((s) => s.toString() === student._id.toString());

  if (!isAssigned) {
    return res.status(403).json({
      success: false,
      message: "You are not assigned to this standard",
    });
  }

  const session = await PracticeSession.findOne({
    student: student._id,
    assignment: assignment._id,
    status: "active",
  }).sort({ createdAt: -1 });

  // Increment tab switch count on session for tab_hidden events
  let tabSwitchCount = 0;
  if (session && parsed.data.eventType === "tab_hidden") {
    session.tabSwitchCount = (session.tabSwitchCount || 0) + 1;
    await session.save();
    tabSwitchCount = session.tabSwitchCount;
  } else if (session) {
    tabSwitchCount = session.tabSwitchCount || 0;
  }

  const event = await PracticeIntegrityEvent.create({
    school: req.schoolId,
    student: student._id,
    assignment: assignment._id,
    standard: assignment.standard._id,
    session: session?._id || null,
    attempt: parsed.data.attemptId || null,
    eventType: parsed.data.eventType,
    metadata: parsed.data.metadata || {},
  });

  res.json({
    success: true,
    data: { eventId: event._id, tabSwitchCount },
  });
});

/**
 * @desc    Get integrity events summary for an assignment (teacher/admin)
 * @route   GET /api/practice/integrity/assignment/:assignmentId
 * @access  Private (Admin, Teacher)
 */
export const getIntegrityByAssignment = asyncHandler(async (req, res) => {
  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const assignment = await StandardAssignment.findById(req.params.assignmentId)
    .populate("class", "name grade section academicYear")
    .populate("standard", "code name");

  if (!assignment) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found" });
  }
  if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
    return res.status(404).json({
      success: false,
      message: `Assignment not found for academic year ${effectiveAcademicYear}`,
    });
  }
  const teacherCanAccessAssignment = await ensureTeacherCanAccessAssignment(
    req,
    assignment,
  );
  if (!teacherCanAccessAssignment) {
    return res.status(403).json({ success: false, message: "Not authorized" });
  }

  let students;
  const assignmentStudents = Array.isArray(assignment.students)
    ? assignment.students
    : [];
  if (assignmentStudents.length > 0) {
    students = await Student.find({
      _id: { $in: assignmentStudents },
      status: "active",
      academicYear: effectiveAcademicYear,
    }).select("firstName lastName studentId");
  } else {
    students = await Student.find({
      school: req.schoolId,
      ...(await classRosterFilter({
        schoolId: req.schoolId,
        classId: assignment.class._id,
      })),
    }).select("firstName lastName studentId");
  }

  const eventTypes = [
    "tab_hidden",
    "window_blur",
    "visibility_visible",
    "window_focus",
  ];

  const aggregates = await PracticeIntegrityEvent.aggregate([
    { $match: { assignment: assignment._id } },
    {
      $group: {
        _id: { student: "$student", eventType: "$eventType" },
        count: { $sum: 1 },
        lastAt: { $max: "$createdAt" },
      },
    },
  ]);

  const studentMap = new Map();
  students.forEach((student) => {
    const counts = eventTypes.reduce((acc, type) => {
      acc[type] = 0;
      return acc;
    }, {});
    studentMap.set(student._id.toString(), {
      student: student.toObject(),
      counts,
      totalEvents: 0,
      lastEventAt: null,
    });
  });

  aggregates.forEach((row) => {
    const studentId = row._id.student.toString();
    const entry = studentMap.get(studentId);
    if (!entry) return;
    entry.counts[row._id.eventType] = row.count;
    entry.totalEvents += row.count;
    if (!entry.lastEventAt || row.lastAt > entry.lastEventAt) {
      entry.lastEventAt = row.lastAt;
    }
  });

  res.json({
    success: true,
    data: {
      assignment: {
        _id: assignment._id,
        standard: assignment.standard,
        class: assignment.class,
      },
      students: Array.from(studentMap.values()),
      academicYear: effectiveAcademicYear,
    },
  });
});

/**
 * @desc    Get integrity events summary for a student (teacher/admin)
 * @route   GET /api/practice/integrity/student/:studentId
 * @access  Private (Admin, Teacher)
 */
export const getIntegrityByStudent = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const { assignmentId } = req.query;
  const { effectiveAcademicYear, classIds: yearClassIds } =
    await getYearScopedClassIds(req);

  const student = await Student.findById(studentId).select(
    "firstName lastName studentId currentClass",
  );
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student not found" });
  }
  if (req.user?.role === "teacher") {
    const teacherCanAccess = await ensureTeacherCanAccessClass(
      req,
      student.currentClass,
    );
    if (!teacherCanAccess) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
    }
  }

  const eventTypes = [
    "tab_hidden",
    "window_blur",
    "visibility_visible",
    "window_focus",
  ];
  let scopedAssignmentIds = [];

  if (assignmentId) {
    const assignment = await StandardAssignment.findById(assignmentId).populate(
      "class",
      "academicYear",
    );
    if (!assignment) {
      return res
        .status(404)
        .json({ success: false, message: "Assignment not found" });
    }
    if (!isClassInAcademicYear(assignment.class, effectiveAcademicYear)) {
      return res.status(404).json({
        success: false,
        message: `Assignment not found for academic year ${effectiveAcademicYear}`,
      });
    }
    const teacherCanAccessAssignment = await ensureTeacherCanAccessAssignment(
      req,
      assignment,
    );
    if (!teacherCanAccessAssignment) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
    }
    scopedAssignmentIds = [assignment._id];
  } else {
    scopedAssignmentIds = await getYearScopedAssignmentIds({
      schoolId: req.schoolId,
      classIds: yearClassIds,
    });
  }

  if (scopedAssignmentIds.length === 0) {
    const emptyCounts = eventTypes.reduce((acc, type) => {
      acc[type] = { count: 0, lastAt: null };
      return acc;
    }, {});
    return res.json({
      success: true,
      data: {
        student,
        counts: emptyCounts,
        recentEvents: [],
        academicYear: effectiveAcademicYear,
      },
    });
  }

  const match = {
    student: student._id,
    assignment: { $in: scopedAssignmentIds },
  };

  const summary = await PracticeIntegrityEvent.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$eventType",
        count: { $sum: 1 },
        lastAt: { $max: "$createdAt" },
      },
    },
  ]);

  const counts = eventTypes.reduce((acc, type) => {
    acc[type] = { count: 0, lastAt: null };
    return acc;
  }, {});

  summary.forEach((row) => {
    counts[row._id] = { count: row.count, lastAt: row.lastAt };
  });

  const recentEvents = await PracticeIntegrityEvent.find(match)
    .sort({ createdAt: -1 })
    .limit(50)
    .select("eventType assignment session attempt createdAt");

  res.json({
    success: true,
    data: {
      student,
      counts,
      recentEvents,
      academicYear: effectiveAcademicYear,
    },
  });
});

/* ─────────────────────────────────────────────────────────────
 *  Manual Score Entry — Single
 * ───────────────────────────────────────────────────────────── */

/**
 * @desc    Upsert a manual score (0-4, decimals allowed) for a student × standard
 * @route   PUT /api/practice/sb-gradebook/manual-score
 * @access  Private (Admin, Teacher)
 */
export const updateManualScore = asyncHandler(async (req, res) => {
  const {
    studentId,
    standardId,
    classId,
    subjectId,
    score,
    semester,
    academicYear,
  } = req.body || {};

  if (!studentId || !standardId || !classId || !subjectId) {
    return res.status(400).json({
      success: false,
      message: "studentId, standardId, classId and subjectId are required.",
    });
  }
  if (!isValidManualScore(score)) {
    return res.status(400).json({
      success: false,
      message: "score must be a number between 0 and 4, or null to clear.",
    });
  }

  const effectiveAcademicYear =
    academicYear || resolveAcademicYearForRequest(req);
  const effectiveSemester =
    semester != null ? Number(semester) : await resolveSemesterForRequest(req);

  if (req.user?.role === "teacher") {
    const authorized = await ensureTeacherCanAccessClassSubject(
      req,
      classId,
      subjectId,
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        message: "Not authorized for this class/subject.",
      });
    }
  }

  const student = await Student.findOne({
    _id: studentId,
    school: req.schoolId,
  })
    .select("_id")
    .lean();
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student not found." });
  }

  const filter = {
    school: req.schoolId,
    student: studentId,
    standard: standardId,
    class: classId,
    subject: subjectId,
    academicYear: effectiveAcademicYear,
  };
  if (effectiveSemester) filter.semester = effectiveSemester;

  let entry = await StandardsGradebookEntry.findOne(filter);

  if (score === null) {
    // Clear manual score
    if (entry) {
      entry.manualScore = null;
      entry.isManualEntry = false;
      entry.manualEnteredBy = null;
      entry.manualEnteredAt = null;
      entry.effectiveScore = percentageToScale4(entry.percentage);
      await entry.save();
      await settleSupport(req, entry.assignment);
    }
    return res.json({
      success: true,
      data: { entry: entry || null, cleared: true },
    });
  }

  if (!entry) {
    // Create a new manual-only entry (no assignment linked)
    // Find any assignment for this class/subject/standard to link to, or create without
    let assignmentId = null;
    const existingAssignment = await StandardAssignment.findOne({
      school: req.schoolId,
      class: classId,
      subject: subjectId,
      standard: standardId,
      isActive: true,
    })
      .select("_id")
      .lean();
    if (existingAssignment) assignmentId = existingAssignment._id;

    if (!assignmentId) {
      // Create a placeholder assignment for manual grades
      const newAssignment = await StandardAssignment.create({
        school: req.schoolId,
        class: classId,
        subject: subjectId,
        standard: standardId,
        title: "Manual Assessment",
        createdBy: req.user?._id,
        isActive: true,
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester || null,
        practiceConfig: { sessionType: "assessment" },
      });
      assignmentId = newAssignment._id;
    }

    entry = await StandardsGradebookEntry.create({
      school: req.schoolId,
      assignment: assignmentId,
      student: studentId,
      standard: standardId,
      class: classId,
      subject: subjectId,
      academicYear: effectiveAcademicYear,
      semester: effectiveSemester || null,
      status: "released",
      manualScore: score,
      isManualEntry: true,
      manualEnteredBy: req.user?._id,
      manualEnteredAt: new Date(),
      effectiveScore: score,
    });
  } else {
    entry.manualScore = score;
    entry.isManualEntry = true;
    entry.manualEnteredBy = req.user?._id;
    entry.manualEnteredAt = new Date();
    entry.effectiveScore = score;
    await entry.save();
  }
  await settleSupport(req, entry.assignment);

  return res.json({ success: true, data: { entry } });
});

/* ─────────────────────────────────────────────────────────────
 *  Teacher Override — Per-Attempt isCorrect
 * ───────────────────────────────────────────────────────────── */

/**
 * @desc    Override AI grading on a specific practice attempt
 * @route   PUT /api/practice/attempts/:attemptId/override
 * @access  Private (Admin, Teacher, Department Principal)
 */
export const overrideAttemptGrading = asyncHandler(async (req, res) => {
  const { attemptId } = req.params;
  const { isCorrect, reason } = req.body || {};

  if (typeof isCorrect !== "boolean") {
    return res
      .status(400)
      .json({ success: false, message: "isCorrect (boolean) is required." });
  }

  const attempt = await PracticeAttempt.findOne({
    _id: attemptId,
    school: req.schoolId,
  });
  if (!attempt) {
    return res
      .status(404)
      .json({ success: false, message: "Attempt not found." });
  }

  // Authorization: teachers can only override their own class/subject attempts
  if (req.user?.role === "teacher") {
    const assignment = await StandardAssignment.findById(attempt.assignment)
      .select("class subject")
      .lean();
    if (assignment) {
      const authorized = await ensureTeacherCanAccessClassSubject(
        req,
        String(assignment.class),
        String(assignment.subject),
      );
      if (!authorized) {
        return res.status(403).json({
          success: false,
          message: "Not authorized for this class/subject.",
        });
      }
    }
  }

  const previousIsCorrect = attemptOverrideVerdict(attempt);
  applyAttemptOverride(attempt, {
    isCorrect,
    reason,
    userId: req.user._id,
    at: new Date(),
  });
  await attempt.save();

  const assignment = await StandardAssignment.findById(attempt.assignment)
    .select(
      "class subject standard teacher academicYear semester assessmentConfig gradebookCategory title instructions dueDate",
    )
    .lean();

  try {
    await refreshAssessmentGradebookTotals({
      schoolId: req.schoolId,
      assignment: assignment || attempt.assignment,
      studentId: attempt.student,
    });
  } catch (err) {
    logger.error("gradebook_refresh_after_override_failed", {
      attemptId: attempt._id,
      error: err?.message || String(err),
    });
  }

  // If the override changed the correctness, recalculate mastery for this student+standard
  if (previousIsCorrect !== isCorrect && assignment) {
    try {
      await PracticeAttempt.calculateMastery(
        attempt.student,
        attempt.standard,
        80,
        5,
        3,
        req.schoolId,
      );
    } catch (err) {
      logger.error("mastery_recalc_after_override_failed", {
        attemptId: attempt._id,
        error: err?.message || String(err),
      });
    }
  }

  await settleSupport(req, attempt.assignment);

  return res.json({
    success: true,
    data: {
      attemptId: attempt._id,
      originalIsCorrect: attempt.isCorrect,
      overrideIsCorrect: isCorrect,
      overriddenBy: req.user._id,
      overriddenAt: attempt.teacherOverride.overriddenAt,
    },
  });
});

/**
 * @desc    Get detailed attempt list for a student in an assignment (teacher view)
 * @route   GET /api/practice/attempts/student/:studentId/assignment/:assignmentId
 * @access  Private (Admin, Teacher, Department Principal)
 */
export const getStudentAssessmentAttempts = asyncHandler(async (req, res) => {
  const { studentId, assignmentId } = req.params;

  const student = await Student.findOne({
    _id: studentId,
    school: req.schoolId,
  })
    .select("firstName lastName studentId")
    .lean();
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student not found." });
  }

  const assignment = await StandardAssignment.findOne({
    _id: assignmentId,
    school: req.schoolId,
  })
    .select("class subject standard title")
    .lean();
  if (!assignment) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found." });
  }

  if (req.user?.role === "teacher") {
    const authorized = await ensureTeacherCanAccessClassSubject(
      req,
      String(assignment.class),
      String(assignment.subject),
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        message: "Not authorized for this class/subject.",
      });
    }
  }

  const attempts = await PracticeAttempt.find({
    school: req.schoolId,
    student: studentId,
    assignment: assignmentId,
    status: { $in: ["answered", "pending_review"] },
  })
    .select(
      "questionText questionType options matchingPairs orderingItems blanks numericRule correctAnswer studentAnswer studentResponse isCorrect feedback feedbackParts difficulty skill attemptNumber timeSpentSeconds answeredAt teacherOverride gradingMode",
    )
    .sort({ attemptNumber: 1 })
    .lean();

  return res.json({
    success: true,
    data: {
      student,
      assignment,
      attempts: attempts.map((a) => ({
        ...a,
        effectiveIsCorrect:
          a.teacherOverride?.isCorrect != null
            ? a.teacherOverride.isCorrect
            : a.isCorrect,
      })),
    },
  });
});

/**
 * The printed result sheet is one server-rendered A4 document, so the school, the teacher, the
 * answer key and the colours on the paper are the same words the teacher reads on screen.
 * @route   GET /api/practice/assessment/:assignmentId/student/:studentId/result-report
 * @access  Private (Admin, Teacher, Department Principal)
 */
export const getStudentResultReport = asyncHandler(async (req, res) => {
  const { studentId, assignmentId } = req.params;
  const language = req.query.lang === "ar" ? "ar" : "en";

  const student = await Student.findOne({
    _id: studentId,
    school: req.schoolId,
  })
    .select("firstName lastName studentId")
    .lean();
  if (!student) {
    return res
      .status(404)
      .json({ success: false, message: "Student not found." });
  }

  const assignment = await StandardAssignment.findOne({
    _id: assignmentId,
    school: req.schoolId,
  })
    .populate("standard", "code name")
    .populate("class", "name grade section academicYear")
    .populate("subject", "name code")
    .populate("school", "name")
    .populate({
      path: "teacher",
      select: "employeeId",
      populate: { path: "user", select: "firstName lastName" },
    })
    .lean();
  if (!assignment) {
    return res
      .status(404)
      .json({ success: false, message: "Assignment not found." });
  }

  if (req.user?.role === "teacher") {
    const authorized = await ensureTeacherCanAccessClassSubject(
      req,
      String(assignment.class?._id || assignment.class),
      String(assignment.subject?._id || assignment.subject),
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        message: "Not authorized for this class/subject.",
      });
    }
  }

  const attempts = await PracticeAttempt.find({
    school: req.schoolId,
    student: studentId,
    assignment: assignmentId,
    status: { $in: ["answered", "pending_review"] },
  })
    .select(
      "questionText questionType options matchingPairs orderingItems blanks numericRule correctAnswer studentAnswer studentResponse isCorrect status feedback feedbackParts difficulty skill attemptNumber timeSpentSeconds answeredAt teacherOverride gradingMode score rubricReview",
    )
    .sort({ attemptNumber: 1 })
    .lean();

  const isAssessment =
    getAssignmentPracticeConfig(assignment).sessionType === "assessment";

  // Count the attempts the teacher has actually graded, including short answers they
  // reviewed after submission, so a reviewed paper never prints yesterday's total.
  const gradedAttempts = attempts.filter(
    (attempt) => attempt.status !== "pending_review",
  );
  const correctCount = gradedAttempts.filter(
    (attempt) =>
      (attempt.teacherOverride?.isCorrect != null
        ? attempt.teacherOverride.isCorrect
        : attempt.isCorrect) === true,
  ).length;

  // The paper's length comes from the session's question limit, never from the raw attempt
  // rows: reloading a served question leaves an abandoned pending row behind, which used to
  // inflate the denominator (24 correct printed as 24/27 on a 25-question paper).
  let totalQuestions = attempts.length;
  if (isAssessment) {
    const session = await PracticeSession.findOne({
      school: req.schoolId,
      student: studentId,
      assignment: assignmentId,
    })
      .sort({ createdAt: -1 })
      .select("questionLimit")
      .lean();
    const questionLimit = Number(session?.questionLimit);
    if (Number.isFinite(questionLimit) && questionLimit > 0) {
      totalQuestions = Math.max(totalQuestions, questionLimit);
    }
  }
  const earnedScore = gradedAttempts.reduce(
    (sum, attempt) => sum + (attemptEarnedScore(attempt) ?? 0),
    0,
  );
  const percentage =
    totalQuestions > 0
      ? Number(((earnedScore / totalQuestions) * 100).toFixed(2))
      : null;

  let entry = null;
  if (isAssessment) {
    entry = await StandardsGradebookEntry.findOne({
      school: req.schoolId,
      assignment: assignmentId,
      student: studentId,
    })
      .select("maxScore metadata")
      .lean();
  }

  const assessmentConfig = getAssessmentConfig(assignment);
  const maxScore = Number(entry?.maxScore) || assessmentConfig.maxMarks;
  const passMarks = Number(
    entry?.metadata?.passMarks ?? assessmentConfig.passMarks,
  );
  const passPercent =
    maxScore > 0 ? Number(((passMarks / maxScore) * 100).toFixed(2)) : 50;

  const result = {
    totalAnswered: gradedAttempts.length,
    totalQuestions,
    correctCount,
    percentage,
    passPercent,
  };

  const dateLocale = language === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
  const now = new Date();

  const html = renderStudentResultReportHtml({
    language,
    report: {
      kind: isAssessment ? "assessment" : "practice",
      schoolName: assignment.school?.name,
      teacherName: [
        assignment.teacher?.user?.firstName,
        assignment.teacher?.user?.lastName,
      ]
        .filter(Boolean)
        .join(" "),
      assignmentTitle:
        assignment.title ||
        assignment.standard?.name ||
        assignment.standard?.code,
      className: assignment.class?.name,
      subjectName: assignment.subject?.name,
      standardLabel: [assignment.standard?.code, assignment.standard?.name]
        .filter(Boolean)
        .join(" - "),
      academicYear: assignment.academicYear || assignment.class?.academicYear,
      semester: assignment.semester,
      studentName:
        `${student.firstName || ""} ${student.lastName || ""}`.trim() || null,
      studentNumber: student.studentId,
      generatedAt: new Intl.DateTimeFormat(dateLocale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(now),
      generatedDate: new Intl.DateTimeFormat(dateLocale, {
        dateStyle: "medium",
      }).format(now),
      ...result,
      attempts,
    },
  });

  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "private, no-store");
  return res.status(200).send(html);
});

/* ─────────────────────────────────────────────────────────────
 *  Manual Score Entry — Bulk
 * ───────────────────────────────────────────────────────────── */

/**
 * @desc    Bulk upsert manual scores for multiple students × standards
 * @route   PUT /api/practice/sb-gradebook/manual-scores/bulk
 * @access  Private (Admin, Teacher)
 */
export const updateBulkManualScores = asyncHandler(async (req, res) => {
  const { classId, subjectId, semester, academicYear, scores } = req.body || {};

  if (!classId || !subjectId || !Array.isArray(scores) || scores.length === 0) {
    return res.status(400).json({
      success: false,
      message: "classId, subjectId and scores[] are required.",
    });
  }
  if (scores.length > 500) {
    return res
      .status(400)
      .json({ success: false, message: "Maximum 500 scores per batch." });
  }

  for (const item of scores) {
    if (!item.studentId || !item.standardId) {
      return res.status(400).json({
        success: false,
        message: "Each score must have studentId and standardId.",
      });
    }
    if (!isValidManualScore(item.score)) {
      return res.status(400).json({
        success: false,
        message: `Invalid score value: ${item.score}. Must be between 0 and 4 or null.`,
      });
    }
  }

  if (req.user?.role === "teacher") {
    const authorized = await ensureTeacherCanAccessClassSubject(
      req,
      classId,
      subjectId,
    );
    if (!authorized) {
      return res.status(403).json({
        success: false,
        message: "Not authorized for this class/subject.",
      });
    }
  }

  const effectiveAcademicYear =
    academicYear || resolveAcademicYearForRequest(req);
  const effectiveSemester =
    semester != null ? Number(semester) : await resolveSemesterForRequest(req);

  const results = { updated: 0, created: 0, cleared: 0, errors: [] };
  const scoredAssignmentIds = new Set();

  for (const { studentId, standardId, score } of scores) {
    try {
      const filter = {
        school: req.schoolId,
        student: studentId,
        standard: standardId,
        class: classId,
        subject: subjectId,
        academicYear: effectiveAcademicYear,
      };
      if (effectiveSemester) filter.semester = effectiveSemester;

      let entry = await StandardsGradebookEntry.findOne(filter);

      if (score === null) {
        if (entry) {
          entry.manualScore = null;
          entry.isManualEntry = false;
          entry.manualEnteredBy = null;
          entry.manualEnteredAt = null;
          entry.effectiveScore = percentageToScale4(entry.percentage);
          await entry.save();
          scoredAssignmentIds.add(String(entry.assignment));
          results.cleared += 1;
        }
        continue;
      }

      if (!entry) {
        let assignmentId = null;
        const existing = await StandardAssignment.findOne({
          school: req.schoolId,
          class: classId,
          subject: subjectId,
          standard: standardId,
          isActive: true,
        })
          .select("_id")
          .lean();

        if (existing) {
          assignmentId = existing._id;
        } else {
          const newAssignment = await StandardAssignment.create({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            standard: standardId,
            title: "Manual Assessment",
            createdBy: req.user?._id,
            isActive: true,
            academicYear: effectiveAcademicYear,
            semester: effectiveSemester || null,
            practiceConfig: { sessionType: "assessment" },
          });
          assignmentId = newAssignment._id;
        }

        scoredAssignmentIds.add(String(assignmentId));
        await StandardsGradebookEntry.create({
          school: req.schoolId,
          assignment: assignmentId,
          student: studentId,
          standard: standardId,
          class: classId,
          subject: subjectId,
          academicYear: effectiveAcademicYear,
          semester: effectiveSemester || null,
          status: "released",
          manualScore: score,
          isManualEntry: true,
          manualEnteredBy: req.user?._id,
          manualEnteredAt: new Date(),
          effectiveScore: score,
        });
        results.created += 1;
      } else {
        entry.manualScore = score;
        entry.isManualEntry = true;
        entry.manualEnteredBy = req.user?._id;
        entry.manualEnteredAt = new Date();
        entry.effectiveScore = score;
        await entry.save();
        scoredAssignmentIds.add(String(entry.assignment));
        results.updated += 1;
      }
    } catch (err) {
      results.errors.push({ studentId, standardId, message: err.message });
    }
  }

  for (const assignmentId of scoredAssignmentIds) {
    await settleSupport(req, assignmentId);
  }

  return res.json({ success: true, data: results });
});

/* ─────────────────────────────────────────────────────────────
 *  Standards-Based Gradebook — Matrix View
 * ───────────────────────────────────────────────────────────── */

/**
 * @desc    Get SB gradebook in matrix format (students × standards)
 * @route   GET /api/practice/sb-gradebook/matrix
 * @access  Private (Admin, Teacher, Department Principal)
 */
export const getSBGradebookMatrix = asyncHandler(async (req, res) => {
  const { classId, subjectId, search } = req.query || {};
  const page = parsePositiveInt(req.query?.page, 1);
  const limit = Math.min(parsePositiveInt(req.query?.limit, 50), 200);

  // Read scoringMode from school settings
  const schoolDoc = await School.findById(req.schoolId)
    .select("settings.standardsGradebook")
    .lean();
  const scoringMode =
    schoolDoc?.settings?.standardsGradebook?.scoringMode || "average";

  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const effectiveSemester = await resolveSemesterForRequest(req);

  const { classIds: yearClassIds } = await getYearScopedClassIds(req);
  let availableClassIds = yearClassIds;
  let teacherProfile = null;
  let teacherScopedSubjectIds = null;
  if (req.user?.role === "teacher") {
    teacherProfile = await resolveTeacherProfile(req);
    if (!teacherProfile)
      return res
        .status(403)
        .json({ success: false, message: "Not authorized" });
    const teacherClassIds = await getTeacherClassIds(teacherProfile._id);
    const teacherClassSet = new Set(teacherClassIds.map((id) => id.toString()));
    availableClassIds = yearClassIds.filter((id) =>
      teacherClassSet.has(String(id)),
    );

    const [teacherAssignments, teacherClasses] = await Promise.all([
      getTeacherAssignments(teacherProfile._id),
      import("../models/Class.js").then((m) =>
        m.default
          .find({ _id: { $in: availableClassIds } })
          .select("_id classTeacher subjects.teacher subjects.subject")
          .lean(),
      ),
    ]);

    const scopedSubjectSet = new Set();
    const allowedClassIdSet = new Set(
      availableClassIds.map((id) => String(id)),
    );

    teacherAssignments.forEach((assignment) => {
      const classKey = String(assignment?.classId || "");
      const subjectKey = String(assignment?.subjectId || "");
      if (allowedClassIdSet.has(classKey) && subjectKey) {
        scopedSubjectSet.add(subjectKey);
      }
    });

    teacherClasses.forEach((classDoc) => {
      const isClassTeacher =
        String(classDoc?.classTeacher || "") === String(teacherProfile._id);
      (classDoc?.subjects || []).forEach((subjectRow) => {
        const subjectKey = String(subjectRow?.subject || "");
        if (!subjectKey) return;
        if (
          isClassTeacher ||
          String(subjectRow?.teacher || "") === String(teacherProfile._id)
        ) {
          scopedSubjectSet.add(subjectKey);
        }
      });
    });

    teacherScopedSubjectIds = Array.from(scopedSubjectSet);
  }

  const allClasses = await import("../models/Class.js").then((m) =>
    m.default
      .find({ _id: { $in: availableClassIds } })
      .select("_id name grade section")
      .lean(),
  );
  const allSubjects = await import("../models/Subject.js").then((m) => {
    const subjectQuery = { school: req.schoolId };
    if (req.user?.role === "teacher") {
      subjectQuery._id = { $in: teacherScopedSubjectIds || [] };
    }
    return m.default.find(subjectQuery).select("_id name code").lean();
  });

  if (!classId || !subjectId) {
    return res.json({
      success: true,
      data: {
        standards: [],
        students: [],
        matrix: {},
        classAverage: {},
        pagination: { page, limit, total: 0, pages: 0 },
        filterOptions: {
          classes: allClasses,
          subjects: allSubjects,
          standards: [],
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  const allowedClassIds = availableClassIds.filter(
    (id) => String(id) === String(classId),
  );

  if (!allowedClassIds.length) {
    return res.json({
      success: true,
      data: {
        standards: [],
        students: [],
        matrix: {},
        classAverage: {},
        pagination: { page, limit, total: 0, pages: 0 },
        filterOptions: {
          classes: allClasses,
          subjects: allSubjects,
          standards: [],
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  // Fetch assignments for this class + subject
  const semesterCondition = effectiveSemester
    ? {
        $or: [
          { semester: effectiveSemester },
          { semester: null },
          { semester: { $exists: false } },
        ],
      }
    : {};

  const assignmentQuery = {
    school: req.schoolId,
    isActive: true,
    class: { $in: allowedClassIds },
    subject: subjectId,
    "practiceConfig.sessionType": "assessment",
    ...semesterCondition,
  };

  const assignments = await StandardAssignment.find(assignmentQuery)
    .select("_id class subject standard students practiceConfig")
    .populate(
      "standard",
      "code name description category masteryThreshold masteryMinQuestions",
    )
    .lean();

  const assignmentIds = assignments.map((a) => a._id);

  // Build unique standards list (dedupe by code to avoid duplicate columns)
  const standardsMap = new Map();
  const standardIdToColumnId = new Map();
  const normalizeStandardToken = (value) =>
    String(value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/[^a-z0-9.\-_]/g, "");

  assignments.forEach((a) => {
    const std = a.standard;
    if (!std?._id) return;

    const stdId = String(std._id);
    const normalizedCode = normalizeStandardToken(std.code);
    const normalizedName = normalizeStandardToken(std.name);
    const normalizedDesc = normalizeStandardToken(std.description);
    const dedupeKey = normalizedCode
      ? `code:${normalizedCode}`
      : normalizedName
        ? `name:${normalizedName}`
        : normalizedDesc
          ? `desc:${normalizedDesc}`
          : `id:${stdId}`;

    if (!standardsMap.has(dedupeKey)) {
      standardsMap.set(dedupeKey, {
        _id: std._id,
        code: std.code || "",
        name: std.name || "",
        description: std.description || "",
        category: std.category || "General",
      });
    } else {
      const existing = standardsMap.get(dedupeKey);
      if (!existing.description && std.description)
        existing.description = std.description;
      if (!existing.name && std.name) existing.name = std.name;
      if (!existing.code && std.code) existing.code = std.code;
    }

    const canonicalColumn = standardsMap.get(dedupeKey);
    standardIdToColumnId.set(stdId, String(canonicalColumn._id));
  });

  const assignmentStandardIds = [
    ...new Set(
      assignments
        .map((a) => a?.standard?._id)
        .filter(Boolean)
        .map((id) => String(id)),
    ),
  ];

  const standards = [...standardsMap.values()].sort((a, b) =>
    (a.code || a.name).localeCompare(b.code || b.name),
  );

  if (!standards.length) {
    return res.json({
      success: true,
      data: {
        standards: [],
        students: [],
        matrix: {},
        classAverage: {},
        pagination: { page, limit, total: 0, pages: 0 },
        filterOptions: {
          classes: allClasses,
          subjects: allSubjects,
          standards: [],
        },
        academicYear: effectiveAcademicYear,
        semester: effectiveSemester,
      },
    });
  }

  // Fetch students
  const roster = await classRostersFilter({
    schoolId: req.schoolId,
    classIds: allowedClassIds,
  });
  const studentQuery = { school: req.schoolId, ...roster.filter };

  let students = await Student.find(studentQuery)
    .select("_id firstName lastName middleName studentId currentClass")
    .lean();

  // Sort alphabetically
  students.sort((a, b) => {
    const na = `${a.firstName || ""} ${a.lastName || ""}`.trim().toLowerCase();
    const nb = `${b.firstName || ""} ${b.lastName || ""}`.trim().toLowerCase();
    return na.localeCompare(nb);
  });

  // Search filter
  const searchTerm = String(search || "")
    .trim()
    .toLowerCase();
  if (searchTerm) {
    students = students.filter((s) => {
      const hay =
        `${s.firstName || ""} ${s.middleName || ""} ${s.lastName || ""} ${s.studentId || ""}`.toLowerCase();
      return hay.includes(searchTerm);
    });
  }

  const allStudentIds = students.map((s) => String(s._id));
  const allStudentIdSet = new Set(allStudentIds);

  // Paginate students
  const totalStudents = students.length;
  const totalPages = totalStudents > 0 ? Math.ceil(totalStudents / limit) : 0;
  const pagedStudents = students.slice(
    (page - 1) * limit,
    (page - 1) * limit + limit,
  );
  const studentIds = pagedStudents.map((s) => s._id);

  // Fetch gradebook entries for all students × standards in scope
  const entryFilter = {
    school: req.schoolId,
    student: { $in: studentIds },
    assignment: { $in: assignmentIds },
    standard: { $in: assignmentStandardIds },
    class: { $in: allowedClassIds },
    subject: subjectId,
    academicYear: effectiveAcademicYear,
    status: "released",
  };
  if (effectiveSemester) {
    entryFilter.$or = [{ semester: effectiveSemester }, { semester: null }];
  }

  const entries = await StandardsGradebookEntry.find(entryFilter)
    .select(
      "student standard percentage manualScore isManualEntry effectiveScore status updatedAt",
    )
    .lean();

  // Build matrix
  const matrix = {};
  const scoreSumByStandard = {};
  const scoreCountByStandard = {};

  for (const student of pagedStudents) {
    const sid = String(student._id);
    matrix[sid] = {};
    for (const std of standards) {
      matrix[sid][String(std._id)] = {
        effectiveScore: null,
        isManual: false,
        percentage: null,
        hasAutoAssessment: false,
      };
    }
  }

  const studentStandardAgg = new Map();
  for (const entry of entries) {
    const sid = String(entry.student);
    const rawStdId = String(entry.standard);
    const stdId = standardIdToColumnId.get(rawStdId) || rawStdId;
    if (!matrix[sid] || !matrix[sid][stdId]) continue;

    const percentage = Number.isFinite(entry.percentage)
      ? Number(entry.percentage)
      : null;
    const isManual = Boolean(entry.isManualEntry);
    let effectiveScore = entry.effectiveScore;

    // Compute effective if not stored yet
    if (effectiveScore === null || effectiveScore === undefined) {
      if (entry.manualScore !== null && entry.manualScore !== undefined) {
        effectiveScore = entry.manualScore;
      } else if (percentage !== null) {
        effectiveScore = percentageToScale4(percentage);
      }
    }

    if (effectiveScore === null || effectiveScore === undefined) continue;

    const key = `${sid}|${stdId}`;
    if (!studentStandardAgg.has(key)) {
      studentStandardAgg.set(key, {
        sid,
        stdId,
        scoreSum: 0,
        scoreCount: 0,
        percentageSum: 0,
        percentageCount: 0,
        manualCount: 0,
        latestTime: 0,
        latestScore: null,
        maxScore: -Infinity,
      });
    }

    const agg = studentStandardAgg.get(key);
    agg.scoreSum += Number(effectiveScore);
    agg.scoreCount += 1;
    if (percentage !== null) {
      agg.percentageSum += percentage;
      agg.percentageCount += 1;
    }
    if (isManual) agg.manualCount += 1;
    // Track for latest and highest
    const entryTime = entry.updatedAt ? new Date(entry.updatedAt).getTime() : 0;
    if (entryTime > (agg.latestTime || 0)) {
      agg.latestScore = Number(effectiveScore);
      agg.latestTime = entryTime;
    }
    if (Number(effectiveScore) > (agg.maxScore ?? -Infinity)) {
      agg.maxScore = Number(effectiveScore);
    }
  }

  for (const agg of studentStandardAgg.values()) {
    let finalScore;
    if (scoringMode === "latest") {
      finalScore =
        agg.latestScore ?? Number((agg.scoreSum / agg.scoreCount).toFixed(2));
    } else if (scoringMode === "highest") {
      finalScore =
        agg.maxScore !== -Infinity
          ? agg.maxScore
          : Number((agg.scoreSum / agg.scoreCount).toFixed(2));
    } else {
      finalScore = Number((agg.scoreSum / agg.scoreCount).toFixed(2));
    }
    matrix[agg.sid][agg.stdId] = {
      effectiveScore: finalScore,
      isManual: agg.manualCount > 0,
      percentage:
        agg.percentageCount > 0
          ? Number((agg.percentageSum / agg.percentageCount).toFixed(2))
          : null,
      hasAutoAssessment: agg.percentageCount > 0,
    };
  }

  // Compute class averages (across ALL students, not just paged)
  const allStudentObjectIds = students.map((s) => s._id);
  const allEntries = await StandardsGradebookEntry.find({
    ...entryFilter,
    student: { $in: allStudentObjectIds },
  })
    .select(
      "student standard percentage manualScore isManualEntry effectiveScore updatedAt",
    )
    .lean();

  const allStudentStandardAgg = new Map();
  for (const entry of allEntries) {
    const sid = String(entry.student);
    const rawStdId = String(entry.standard);
    const stdId = standardIdToColumnId.get(rawStdId) || rawStdId;
    let score = entry.effectiveScore;
    if (score === null || score === undefined) {
      if (entry.manualScore !== null && entry.manualScore !== undefined) {
        score = entry.manualScore;
      } else if (Number.isFinite(entry.percentage)) {
        score = percentageToScale4(entry.percentage);
      }
    }
    if (score === null || score === undefined) continue;

    const key = `${sid}|${stdId}`;
    if (!allStudentStandardAgg.has(key)) {
      allStudentStandardAgg.set(key, {
        sid,
        stdId,
        scoreSum: 0,
        scoreCount: 0,
        latestTime: 0,
        latestScore: null,
        maxScore: -Infinity,
      });
    }
    const agg = allStudentStandardAgg.get(key);
    agg.scoreSum += Number(score);
    agg.scoreCount += 1;
    const entryTime = entry.updatedAt ? new Date(entry.updatedAt).getTime() : 0;
    if (entryTime > (agg.latestTime || 0)) {
      agg.latestTime = entryTime;
      agg.latestScore = Number(score);
    }
    if (Number(score) > (agg.maxScore ?? -Infinity)) {
      agg.maxScore = Number(score);
    }
  }

  for (const agg of allStudentStandardAgg.values()) {
    let perStudentScore;
    if (scoringMode === "latest") {
      perStudentScore = agg.latestScore ?? agg.scoreSum / agg.scoreCount;
    } else if (scoringMode === "highest") {
      perStudentScore =
        agg.maxScore !== -Infinity
          ? agg.maxScore
          : agg.scoreSum / agg.scoreCount;
    } else {
      perStudentScore = agg.scoreSum / agg.scoreCount;
    }
    scoreSumByStandard[agg.stdId] =
      (scoreSumByStandard[agg.stdId] || 0) + perStudentScore;
    scoreCountByStandard[agg.stdId] =
      (scoreCountByStandard[agg.stdId] || 0) + 1;
  }

  const classAverage = {};
  for (const std of standards) {
    const key = String(std._id);
    if (scoreCountByStandard[key] > 0) {
      classAverage[key] = Number(
        (scoreSumByStandard[key] / scoreCountByStandard[key]).toFixed(2),
      );
    }
  }

  return res.json({
    success: true,
    data: {
      standards,
      students: pagedStudents.map((s) => ({
        _id: s._id,
        firstName: s.firstName || "",
        middleName: s.middleName || "",
        lastName: s.lastName || "",
        fullName: [s.firstName, s.middleName, s.lastName]
          .filter(Boolean)
          .join(" "),
        studentId: s.studentId || "",
      })),
      matrix,
      classAverage,
      scoringMode,
      pagination: { page, limit, total: totalStudents, pages: totalPages },
      filterOptions: {
        classes: allClasses,
        subjects: allSubjects,
        standards,
      },
      academicYear: effectiveAcademicYear,
      semester: effectiveSemester,
    },
  });
});

/* ─────────────────────────────────────────────────────────────
 *  Standards update email for families
 * ───────────────────────────────────────────────────────────── */

const SB_EMAIL_RECIPIENT_TYPES = new Set([
  "father",
  "mother",
  "guardian",
  "student",
]);

const resolveSBUpdateEmailScope = async (req) => {
  const source = req.method === "GET" ? req.query || {} : req.body || {};
  const classId = String(source.classId || "").trim();
  const subjectId = String(source.subjectId || "").trim();
  const includeAll = source.includeAll === true || source.includeAll === "true";

  if (!classId || !subjectId) {
    return {
      error: {
        status: 400,
        message: "classId and subjectId are required.",
      },
    };
  }

  const effectiveAcademicYear = resolveAcademicYearForRequest(req);
  const effectiveSemester = await resolveSemesterForRequest(req);

  const { classIds: yearClassIds } = await getYearScopedClassIds(req, [classId]);
  if (!yearClassIds.length) {
    return {
      error: {
        status: 404,
        message: "Class not found for this academic year.",
      },
    };
  }

  if (req.user?.role === "teacher") {
    const authorized = await ensureTeacherCanAccessClassSubject(
      req,
      classId,
      subjectId,
    );
    if (!authorized) {
      return {
        error: {
          status: 403,
          message: "Not authorized for this class/subject.",
        },
      };
    }
  }

  const [classDoc, subjectDoc, schoolDoc] = await Promise.all([
    Class.findById(classId)
      .select("_id name grade section academicYear")
      .lean(),
    Subject.findOne({ _id: subjectId, school: req.schoolId })
      .select("_id name nameAr code")
      .lean(),
    req.school?.name
      ? Promise.resolve(req.school)
      : School.findById(req.schoolId).select("name").lean(),
  ]);

  if (!classDoc) {
    return { error: { status: 404, message: "Class not found." } };
  }
  if (!subjectDoc) {
    return { error: { status: 404, message: "Subject not found." } };
  }

  const semesterCondition = effectiveSemester
    ? {
        $or: [
          { semester: effectiveSemester },
          { semester: null },
          { semester: { $exists: false } },
        ],
      }
    : {};

  const assignments = await StandardAssignment.find({
    school: req.schoolId,
    isActive: true,
    class: classId,
    subject: subjectId,
    "practiceConfig.sessionType": "assessment",
    ...semesterCondition,
  })
    .select("_id title standard assignedDate dueDate")
    .populate("standard", "code name description")
    .lean();

  const students = await Student.find({
    school: req.schoolId,
    currentClass: classId,
    status: "active",
    academicYear: effectiveAcademicYear,
  })
    .select(
      "_id firstName lastName studentId email studentEmail user parentInfo reportPreferences",
    )
    .populate("user", "email");

  if (!assignments.length || !students.length) {
    return {
      classDoc,
      subjectDoc,
      schoolName: schoolDoc?.name || "",
      effectiveAcademicYear,
      effectiveSemester,
      includeAll,
      assignments: [],
      students: [],
      entries: [],
    };
  }

  const entries = await StandardsGradebookEntry.find({
    school: req.schoolId,
    class: classId,
    subject: subjectId,
    student: { $in: students.map((student) => student._id) },
    assignment: { $in: assignments.map((assignment) => assignment._id) },
    academicYear: effectiveAcademicYear,
    status: "released",
    ...(effectiveSemester
      ? { $or: [{ semester: effectiveSemester }, { semester: null }] }
      : {}),
  })
    .select(
      "student assignment standard percentage effectiveScore manualScore isManualEntry manualEnteredAt submittedAt releasedAt updatedAt lastEmailedAt",
    )
    .lean();

  return {
    classDoc,
    subjectDoc,
    schoolName: schoolDoc?.name || "",
    effectiveAcademicYear,
    effectiveSemester,
    includeAll,
    assignments,
    students,
    entries,
  };
};

const buildSBUpdateEmailPlan = ({ scope, req }) => {
  const assignmentById = new Map(
    scope.assignments.map((assignment) => [String(assignment._id), assignment]),
  );
  const entriesByStudent = new Map();
  scope.entries.forEach((entry) => {
    const key = String(entry.student);
    if (!entriesByStudent.has(key)) entriesByStudent.set(key, []);
    entriesByStudent.get(key).push(entry);
  });

  const senderName = [req.user?.firstName, req.user?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  const senderRoleLabel = (language) => {
    const subjectName = String(
      (language === "ar" ? scope.subjectDoc?.nameAr : scope.subjectDoc?.name)
      || scope.subjectDoc?.name
      || "",
    ).trim();
    if (!subjectName) return language === "ar" ? "معلم" : "Teacher";
    return language === "ar"
      ? `معلم مادة ${subjectName}`
      : `${subjectName} Teacher`;
  };

  const sendable = [];
  const skipped = [];
  let withoutNewResults = 0;

  const students = [...scope.students].sort((left, right) =>
    `${left.firstName || ""} ${left.lastName || ""}`
      .trim()
      .toLowerCase()
      .localeCompare(
        `${right.firstName || ""} ${right.lastName || ""}`.trim().toLowerCase(),
      ),
  );

  students.forEach((student) => {
    const studentId = String(student._id);
    const allReleased = entriesByStudent.get(studentId) || [];
    const pendingEntries = selectStandardsUpdateEntries(allReleased, scope.includeAll);
    const language = resolveStandardsUpdateLanguage(student);
    const name =
      `${student.firstName || ""} ${student.lastName || ""}`.trim() ||
      String(student.studentId || "");

    const contacts = student
      .getAllContactEmailEntries()
      .filter((contact) => SB_EMAIL_RECIPIENT_TYPES.has(contact.type));
    const recipients = [...new Set(contacts.map((contact) => contact.email))];

    if (!pendingEntries.length) {
      withoutNewResults += 1;
      return;
    }

    const rows = pendingEntries.map((entry) => {
      const assignment = assignmentById.get(String(entry.assignment)) || null;
      return buildStandardsUpdateRow({
        entry,
        assignment,
        standard: assignment?.standard || null,
        language,
      });
    });

    if (!recipients.length) {
      skipped.push({
        studentId: student._id,
        name,
        assessmentCount: rows.length,
        reason: "no_contact_email",
      });
      return;
    }

    const lastSentTime = allReleased.reduce((latest, entry) => {
      const value = entry.lastEmailedAt
        ? new Date(entry.lastEmailedAt).getTime()
        : 0;
      return Number.isFinite(value) && value > latest ? value : latest;
    }, 0);

    sendable.push({
      student,
      studentId,
      name,
      language,
      recipients,
      entries: pendingEntries,
      rows,
      lastEmailedAt: lastSentTime ? new Date(lastSentTime) : null,
      isFirstUpdate: lastSentTime === 0,
      averagePercentage: standardsUpdateAveragePercentage(rows),
      standardCount: new Set(
        rows.map((row) => row.standardId).filter(Boolean),
      ).size,
    });
  });

  const totals = {
    students: sendable.length,
    recipients: sendable.reduce((sum, item) => sum + item.recipients.length, 0),
    assessments: sendable.reduce((sum, item) => sum + item.rows.length, 0),
    standards: new Set(
      sendable.flatMap((item) =>
        item.rows.map((row) => row.standardId).filter(Boolean),
      ),
    ).size,
  };

  return {
    sendable,
    skipped,
    withoutNewResults,
    totals,
    senderName,
    senderRoleLabel,
  };
};

const sbUpdateEmailPreviewPayload = (scope, plan) => ({
  class: {
    _id: scope.classDoc?._id,
    name: scope.classDoc?.name || "",
    grade: scope.classDoc?.grade ?? null,
    section: scope.classDoc?.section || null,
  },
  subject: {
    _id: scope.subjectDoc?._id,
    name: scope.subjectDoc?.name || "",
    code: scope.subjectDoc?.code || "",
  },
  academicYear: scope.effectiveAcademicYear,
  semester: scope.effectiveSemester,
  totals: plan.totals,
  students: plan.sendable.map((item) => ({
    _id: item.student._id,
    name: item.name,
    studentId: item.student.studentId || "",
    language: item.language,
    recipientCount: item.recipients.length,
    assessmentCount: item.rows.length,
    standardCount: item.standardCount,
    averagePercentage: item.averagePercentage,
    lastEmailedAt: item.lastEmailedAt,
    isFirstUpdate: item.isFirstUpdate,
  })),
  skipped: plan.skipped,
  withoutNewResults: plan.withoutNewResults,
});

/**
 * @desc    Preview the standards update email for a class + subject
 * @route   GET /api/practice/sb-gradebook/email/preview
 * @access  Private (Admin, Teacher)
 */
export const getSBGradebookEmailPreview = asyncHandler(async (req, res) => {
  const scope = await resolveSBUpdateEmailScope(req);
  if (scope.error) {
    return res
      .status(scope.error.status)
      .json({ success: false, message: scope.error.message });
  }

  const plan = buildSBUpdateEmailPlan({ scope, req });
  return res.json({
    success: true,
    data: sbUpdateEmailPreviewPayload(scope, plan),
  });
});

/**
 * @desc    Send the standards update email to every family with new results
 * @route   POST /api/practice/sb-gradebook/email
 * @access  Private (Admin, Teacher)
 */
export const sendSBGradebookEmail = asyncHandler(async (req, res) => {
  const scope = await resolveSBUpdateEmailScope(req);
  if (scope.error) {
    return res
      .status(scope.error.status)
      .json({ success: false, message: scope.error.message });
  }

  const plan = buildSBUpdateEmailPlan({ scope, req });
  if (!plan.sendable.length) {
    const message = plan.skipped.length
      ? scope.includeAll
        ? "No student or parent email addresses are listed for the students with released results."
        : "No student or parent email addresses are listed for the students with new results."
      : scope.includeAll
        ? "No released standards results to email for this class and subject."
        : "No new released standards results to email for this class and subject.";
    return res.status(400).json({ success: false, message });
  }

  const generatedAt = new Date();
  const results = [];
  const emailedEntryIds = [];

  for (const item of plan.sendable) {
    const email = buildStandardsUpdateEmail({
      student: item.student,
      schoolName: scope.schoolName,
      courseName: scope.subjectDoc?.name || "",
      sender: {
        name: plan.senderName,
        roleLabel: plan.senderRoleLabel(item.language),
      },
      className: scope.classDoc?.name || "",
      semester: scope.effectiveSemester,
      academicYear: scope.effectiveAcademicYear,
      rows: item.rows,
      isFirstUpdate: item.isFirstUpdate,
      generatedAt,
    });

    let allSent = true;
    for (const recipient of item.recipients) {
      try {
        await sendTransactionalEmail({
          to: recipient,
          subject: email.subject,
          text: email.text,
          html: email.html,
          schoolId: req.schoolId,
          preferredUserId: req.user._id,
          ...teacherSenderPolicy(req.user),
        });
        results.push({
          studentId: item.studentId,
          studentName: item.name,
          email: recipient,
          status: "sent",
        });
      } catch (error) {
        allSent = false;
        logger.error("Standards update email delivery failed", {
          studentId: item.studentId,
          email: recipient,
          error: error.message,
        });
        results.push({
          studentId: item.studentId,
          studentName: item.name,
          email: recipient,
          status: "failed",
          message:
            "Email delivery failed. Check the sender account and try again.",
        });
      }
    }

    if (allSent) {
      emailedEntryIds.push(...item.entries.map((entry) => entry._id));
    }
  }

  if (emailedEntryIds.length) {
    // timestamps:false keeps updatedAt untouched so "changed since last send"
    // does not treat the marker write itself as a change.
    await StandardsGradebookEntry.updateMany(
      { _id: { $in: emailedEntryIds } },
      { $set: { lastEmailedAt: generatedAt } },
      { timestamps: false },
    );
  }

  const sent = results.filter((result) => result.status === "sent").length;
  const failed = results.length - sent;

  return res.status(failed > 0 ? 207 : 200).json({
    success: failed === 0,
    data: {
      sent,
      failed,
      students: plan.sendable.length,
      recipients: plan.totals.recipients,
      assessments: plan.totals.assessments,
      results,
      skipped: plan.skipped,
    },
  });
});
