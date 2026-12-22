import { PRACTICE_PAIR_SEPARATOR, resolvePracticeQuestionType } from "../../constants/practiceQuestionTypes.js";
import { attemptEarnedScore, attemptNeedsReview, attemptVerdict } from "./attemptScore.js";

/**
 * Turns one stored practice attempt into the marked-paper view a teacher sees:
 * every option with the student's pick and the key marked, the structured
 * detail for matching / ordering / blanks / numeric answers (read from the
 * stored grading detail, never re-derived), and the review state of typed
 * answers. Teacher-only: it carries the answer key.
 */

const text = (value) => String(value ?? "").trim();
const lower = (value) => text(value).toLowerCase();

const finiteOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export const isShortAnswerAttempt = (attempt) => (
  attempt?.questionType === "short_answer" || attempt?.gradingMode === "rubric"
);

const TRUE_WORDS = new Set(["true", "t", "yes", "y", "1"]);
const FALSE_WORDS = new Set(["false", "f", "no", "n", "0"]);

const trueFalseWord = (value) => {
  const word = lower(value).replace(/[^a-z0-9]/g, "");
  if (TRUE_WORDS.has(word)) return "true";
  if (FALSE_WORDS.has(word)) return "false";
  return null;
};

const normalizedOptions = (attempt, type) => {
  const stored = (Array.isArray(attempt.options) ? attempt.options : [])
    .map((option) => ({ label: text(option?.label).toUpperCase(), text: text(option?.text) }))
    .filter((option) => option.label || option.text);
  if (stored.length > 0) return stored;
  return type === "true_false"
    ? [{ label: "A", text: "True" }, { label: "B", text: "False" }]
    : [];
};

// The option a stored answer points at: by its label ("B", "B. cat") or by its words.
const findOption = (options, value, type) => {
  const answer = text(value);
  if (!answer) return null;
  const upper = answer.toUpperCase();
  const byLabel = options.find((option) => option.label && option.label === upper);
  if (byLabel) return byLabel;
  const leading = upper.match(/^([A-Z])[).:\-\s]/);
  if (leading) {
    const byLeading = options.find((option) => option.label === leading[1]);
    if (byLeading) return byLeading;
  }
  const byText = options.find((option) => option.text && lower(option.text) === lower(answer));
  if (byText) return byText;
  if (type === "true_false") {
    const wanted = trueFalseWord(answer);
    return options.find((option) => trueFalseWord(option.text) === wanted && wanted) || null;
  }
  return null;
};

const keyTokens = (value) => text(value)
  .split(new RegExp(`[${PRACTICE_PAIR_SEPARATOR.replace(/[\\^\]-]/g, "\\$&")},;]`))
  .map(text)
  .filter(Boolean);

const markChoiceOptions = (attempt, type) => {
  const options = normalizedOptions(attempt, type);
  if (options.length === 0) return { options: [], optionsMissing: type === "multiple_choice" || type === "multiple_select" };
  const chosen = new Set();
  const correct = new Set();
  if (type === "multiple_select") {
    keyTokens(attempt.studentAnswer).forEach((token) => {
      const option = findOption(options, token, type);
      if (option) chosen.add(option);
    });
    keyTokens(attempt.correctAnswer).forEach((token) => {
      const option = findOption(options, token, type);
      if (option) correct.add(option);
    });
  } else {
    const picked = findOption(options, attempt.studentAnswer, type);
    const key = findOption(options, attempt.correctAnswer, type);
    if (picked) chosen.add(picked);
    if (key) correct.add(key);
  }
  return {
    options: options.map((option) => ({
      label: option.label,
      text: option.text,
      isChosen: chosen.has(option),
      isCorrect: correct.has(option),
    })),
    optionsMissing: false,
  };
};

/**
 * The words behind a stored choice ("B" becomes "B. blue") for the student's
 * pick and the key. Empty when the attempt kept no options to read them from.
 */
export const describeChoiceAnswer = (attempt) => {
  const type = resolvePracticeQuestionType(attempt?.questionType) || attempt?.questionType;
  if (!["multiple_choice", "true_false", "multiple_select"].includes(type)) return { chosen: "", correct: "" };
  const { options } = markChoiceOptions(attempt, type);
  const words = (option) => (type === "true_false" || !option.label ? option.text : `${option.label}. ${option.text}`);
  return {
    chosen: options.filter((option) => option.isChosen).map(words).join(", "),
    correct: options.filter((option) => option.isCorrect).map(words).join(", "),
  };
};

/**
 * Review state of one typed answer:
 * failed | stale | approved | suggested | pending | auto (marked automatically
 * before review existed, never touched by a teacher).
 */
export const shortAnswerReviewStatus = (attempt) => {
  const review = attempt?.rubricReview || {};
  const answer = text(attempt?.studentAnswer);
  const suggested = finiteOrNull(review.suggestedScore);
  const approved = finiteOrNull(review.approvedScore);
  const reviewedAt = review.reviewedAt ? new Date(review.reviewedAt).getTime() : null;
  const suggestedAt = review.suggestedAt ? new Date(review.suggestedAt).getTime() : null;
  const approvedNow = approved !== null && attempt?.status !== "pending_review";
  // A suggestion made for an earlier answer no longer applies.
  const stale = suggested !== null && text(review.suggestedFor) !== "" && text(review.suggestedFor) !== answer;

  if (review.error) return "failed";
  if (stale) return "stale";
  if (approvedNow) {
    const newerSuggestion = suggested !== null && suggestedAt !== null && reviewedAt !== null && suggestedAt > reviewedAt;
    return newerSuggestion ? "suggested" : "approved";
  }
  if (suggested !== null) return "suggested";
  if (attemptNeedsReview(attempt)) return "pending";
  return "auto";
};

/** True when an AI or answer-key suggestion still has to be produced for this answer. */
export const needsSuggestion = (attempt) => {
  const status = shortAnswerReviewStatus(attempt);
  return status === "pending" || status === "failed" || status === "stale";
};

const resultState = (attempt, { short, earned }) => {
  const answered = text(attempt.studentAnswer) !== "" || (attempt.studentResponse !== null && attempt.studentResponse !== undefined);
  if (!answered) return "not_answered";
  if (short) {
    if (earned === null) return "waiting";
    if (earned >= 1) return "correct";
    return earned > 0 ? "partial" : "incorrect";
  }
  const verdict = attemptVerdict(attempt);
  if (verdict === null) return "waiting";
  return verdict ? "correct" : "incorrect";
};

export const buildAttemptView = (attempt, { number = null, overriddenByName = "" } = {}) => {
  const type = resolvePracticeQuestionType(attempt.questionType) || attempt.questionType;
  const short = isShortAnswerAttempt(attempt);
  const review = attempt.rubricReview || {};
  const earned = attemptEarnedScore(attempt);
  const status = short ? shortAnswerReviewStatus(attempt) : null;
  const choice = type === "multiple_choice" || type === "true_false" || type === "multiple_select"
    ? markChoiceOptions(attempt, type)
    : { options: [], optionsMissing: false };
  const override = attempt.teacherOverride?.isCorrect !== null && attempt.teacherOverride?.isCorrect !== undefined
    ? {
      isCorrect: Boolean(attempt.teacherOverride.isCorrect),
      byName: overriddenByName,
      at: attempt.teacherOverride.overriddenAt || null,
      reason: text(attempt.teacherOverride.reason),
    }
    : null;
  const suggested = finiteOrNull(review.suggestedScore);
  const approved = finiteOrNull(review.approvedScore);
  const hasApproval = approved !== null && attempt.status !== "pending_review";

  return {
    attemptId: String(attempt._id),
    questionKey: String(attempt.questionId || attempt.questionText || attempt._id),
    number,
    kind: short ? "short" : "objective",
    type,
    questionText: text(attempt.questionText),
    passage: attempt.passageSnapshot?.text ? { title: text(attempt.passageSnapshot.title), text: text(attempt.passageSnapshot.text) } : null,
    points: 1,
    studentAnswer: text(attempt.studentAnswer),
    isBlank: text(attempt.studentAnswer) === "" && (attempt.studentResponse === null || attempt.studentResponse === undefined),
    answerKeyDisplay: text(attempt.feedbackParts?.displayAnswer) || text(attempt.correctAnswer),
    options: choice.options,
    optionsMissing: choice.optionsMissing,
    gradingDetail: short || choice.options.length > 0 ? null : (attempt.gradingDetail || null),
    isCorrect: attemptVerdict(attempt),
    earned,
    result: resultState(attempt, { short, earned }),
    // Short answers only: the reference the teacher grades against.
    modelAnswer: short ? text(attempt.modelAnswer) : "",
    acceptedAnswers: short ? (Array.isArray(attempt.acceptableAnswers) ? attempt.acceptableAnswers.map(text).filter(Boolean) : []) : [],
    rubric: short ? text(attempt.rubric) : "",
    reviewStatus: status,
    suggestion: short && suggested !== null
      ? {
        score: suggested,
        feedback: text(review.suggestedFeedback),
        source: review.suggestedSource === "answer_key" ? "answer_key" : "ai",
        at: review.suggestedAt || null,
      }
      : null,
    approval: short && hasApproval
      ? {
        score: approved,
        feedback: text(review.approvedFeedback),
        reviewedAt: review.reviewedAt || null,
      }
      : null,
    error: short ? text(review.error) : "",
    override,
  };
};
