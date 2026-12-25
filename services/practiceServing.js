import standardsPracticeAIService from "./standardsPracticeAiService.js";
import { buildStudentPresentationFields } from "./assessment/studentPresentationService.js";
import { buildPassageSnapshot } from "./assessment/passageService.js";
import { buildPracticePlan, nextAssessmentQuestion } from "./practicePlan.js";
import { withoutCode } from "../utils/questionQuality.js";
import logger from "../utils/logger.js";

/**
 * How one stored question becomes the question a student sees. The question on
 * the screen and the preview of the next one both come from here, so they can
 * never differ in wording or in the order of their choices.
 */

const LABELS = ["A", "B", "C", "D", "E", "F"];
const DIFFICULTIES = ["easy", "medium", "hard"];
const LEGACY_OPTION_SUFFIX_PATTERN =
  /\s*\((?:choice|option)\s*[a-z]?\s*\d+\)\s*$/i;
// With less time than this left, the next question may never open.
const PREVIEW_MIN_SECONDS = 30;
const MASTERY_STREAK = 3;

const text = (value) => (value === null || value === undefined ? "" : String(value));
const list = (value) => (Array.isArray(value) ? value : []);

export const stripLegacyOptionSuffix = (value = "") =>
  text(value).replace(LEGACY_OPTION_SUFFIX_PATTERN, "").trim();

/**
 * Old and imported questions can hold choices without a letter or without
 * text. Every choice leaves here with both, and an empty one is left out.
 */
export const repairOptions = (options) =>
  list(options)
    .map((option, index) => ({
      label: text(option?.label).trim() || LABELS[index] || String(index + 1),
      text: text(option && typeof option === "object" ? option.text : option),
    }))
    .filter((option) => option.text.trim());

const shuffleChoices = (question, seed) => {
  if (question.questionType !== "multiple_choice") return question;
  const options = question.options.map((option) => ({
    label: option.label.toUpperCase(),
    text: stripLegacyOptionSuffix(option.text),
  }));
  const correctAnswer = stripLegacyOptionSuffix(question.correctAnswer);
  try {
    const normalized = standardsPracticeAIService._normalizeMultipleChoicePayload({
      options,
      correctAnswer,
      seed,
      asAuthored: true,
    });
    return {
      ...question,
      options: normalized.options,
      correctAnswer: normalized.correctAnswer,
    };
  } catch (error) {
    logger.warn("practice_pool_mcq_sanitize_failed", {
      seed,
      error: error?.message || String(error),
    });
    return { ...question, options, correctAnswer };
  }
};

const fromPool = (stored) => ({
  sourceQuestionId: stored._id || null,
  instruction: text(stored.instruction),
  questionText: text(stored.questionText),
  questionType: stored.questionType,
  options: repairOptions(stored.options),
  // The authored definition is what the grader reads, so it travels with the
  // question from the pool into the attempt.
  matchingPairs: stored.matchingPairs || [],
  orderingItems: stored.orderingItems || [],
  blanks: stored.blanks || [],
  numericRule: stored.numericRule || null,
  passageSnapshot: buildPassageSnapshot({
    _id: stored.passage || null,
    passageKey: stored.passageId || "",
    title: stored.passageTitle || "",
    text: stored.passageText || "",
  }),
  correctAnswer: text(stored.correctAnswer),
  explanation: text(stored.explanation),
  difficulty: stored.difficulty,
  grammarLevel: stored.grammarLevel || null,
  skill: text(stored.skill),
  subskill: text(stored.subskill),
  gradingMode: stored.gradingMode || "conceptual",
  acceptableAnswers: stored.acceptableAnswers || [],
  modelAnswer: stored.modelAnswer || "",
  rubric: stored.rubric || "",
  evaluationCriteria: stored.evaluationCriteria || "",
});

/**
 * `number` is the student's question number (answers given + 1). It seeds the
 * order of the choices, so a preview must use the number the question will have.
 */
export const buildServedQuestion = ({
  stored,
  assignmentId,
  standard,
  number,
  fallbackDifficulty = "medium",
  inPool = true,
}) => {
  let question = fromPool(stored);
  if (!DIFFICULTIES.includes(question.difficulty)) {
    question.difficulty = fallbackDifficulty;
  }
  if (inPool) question = shuffleChoices(question, `${assignmentId}|${number}|pool`);
  question = shuffleChoices(question, `${assignmentId}|${number}|runtime`);

  const hadInstruction = Boolean(question.instruction.trim());
  question = standardsPracticeAIService.ensureInstructionalCompleteness(question, {
    standard,
    questionType: question.questionType,
  });
  return { ...question, hadInstruction };
};

const readSnapshot = (snapshot) => {
  if (!snapshot || !text(snapshot.text).trim()) return null;
  return {
    passageId: text(snapshot.passageId),
    passageKey: text(snapshot.passageKey),
    title: text(snapshot.title),
    text: text(snapshot.text),
    source: text(snapshot.source),
    language: text(snapshot.language),
  };
};

/** The sentence the app adds itself. The page has its own words, so only a teacher's are sent. */
const authoredInstruction = ({ instruction, questionType }) => {
  const standard = standardsPracticeAIService.ensureInstructionalCompleteness({ questionType }).instruction;
  return text(instruction).trim() === standard ? null : text(instruction) || null;
};

/** Only the presentation is sent: never the key, the explanation or accepted answers. */
export const presentQuestion = (question, { assignmentId, studentId, number, standardCode }) => ({
  instruction: authoredInstruction(question),
  questionText: text(question.questionText),
  questionType: question.questionType,
  options: repairOptions(question.options),
  difficulty: DIFFICULTIES.includes(question.difficulty) ? question.difficulty : "medium",
  grammarLevel: question.grammarLevel || null,
  skill: withoutCode(question.skill, standardCode) || null,
  subskill: withoutCode(question.subskill, standardCode) || null,
  attemptNumber: Number(question.attemptNumber) || number,
  ...buildStudentPresentationFields(question, `${assignmentId}|${studentId}|${number}`),
  passage: readSnapshot(question.passageSnapshot),
});

/** True when one more right answer could finish the practice early. */
const mayMasterNext = ({ mastery, minQuestions }) => {
  const windowStats = mastery?.rollingWindowStats;
  if (!windowStats) return Number(mastery?.totalAttempts || 0) + 1 >= minQuestions;
  return (
    Number(windowStats.windowAttempts || 0) + 1 >= minQuestions &&
    Number(windowStats.currentStreak || 0) + 1 >= MASTERY_STREAK
  );
};

/**
 * The question that follows the one on the screen, or null when that is not
 * certain. It is chosen with the same rules that will serve it later, with the
 * question on the screen counted as used.
 */
export const buildUpNext = ({
  attempt,
  consumedAttempts,
  poolQuestions,
  isFormalAssessment,
  session,
  timeRemainingSeconds,
  mastery,
  minQuestions,
  questionLimit,
  assignmentId,
  studentId,
  standard,
}) => {
  if (list(poolQuestions).length === 0) return null;
  const answeredAfterThis = Number(session?.questionsAnswered || 0) + 1;
  if (session?.questionLimit && answeredAfterThis >= session.questionLimit) return null;
  if (timeRemainingSeconds !== null && timeRemainingSeconds < PREVIEW_MIN_SECONDS) return null;
  if (!isFormalAssessment && mayMasterNext({ mastery, minQuestions })) return null;

  const used = [...consumedAttempts, attempt.toObject ? attempt.toObject() : attempt];
  let stored;
  if (isFormalAssessment) {
    stored = nextAssessmentQuestion({ questions: poolQuestions, attempts: used });
  } else {
    const plan = buildPracticePlan({
      questions: poolQuestions,
      attempts: used,
      questionLimit,
      standardCode: standard?.code || "",
    });
    stored = plan.remaining > 0 ? plan.nextQuestion : null;
  }
  if (!stored) return null;

  const number = used.length + 1;
  return presentQuestion(
    buildServedQuestion({ stored, assignmentId, standard, number }),
    { assignmentId, studentId, number, standardCode: standard?.code || "" },
  );
};
