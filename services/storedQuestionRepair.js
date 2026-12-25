import {
  isObjectivePracticeQuestionType,
  isPracticeQuestionType,
  resolvePracticeQuestionType,
} from "../constants/practiceQuestionTypes.js";
import {
  BLANK_TOKEN_PATTERN,
  createOrderingItems,
  encodeOrderingKey,
  findBlankTokens,
  parseBlankKeyDefinitions,
  parseNumericRule,
  parseOrderingItems,
  readMatchingDefinition,
} from "./assessment/answerFormat.js";

/**
 * Questions saved by older versions of the app can miss parts that the page
 * and the marking need today. They are put right as they are served; what the
 * teacher saved is never rewritten. A complete question passes unchanged.
 */

const LABELS = ["A", "B", "C", "D", "E", "F"];
const TRUE_FALSE = [
  { label: "A", text: "True" },
  { label: "B", text: "False" },
];
const UNDERSCORES = /_{2,}/g;

const text = (value) => (value === null || value === undefined ? "" : String(value));
const list = (value) => (Array.isArray(value) ? value : []);

/**
 * Old and imported questions can hold choices without a letter or without
 * text. Every choice leaves here with both, and an empty one is left out.
 */
export const repairOptions = (options, questionType = "") => {
  const repaired = list(options)
    .map((option, index) => ({
      label: text(option?.label).trim() || LABELS[index] || String(index + 1),
      text: text(option && typeof option === "object" ? option.text : option),
    }))
    .filter((option) => option.text.trim());
  if (repaired.length === 0 && questionType === "true_false") {
    return TRUE_FALSE.map((option) => ({ ...option }));
  }
  return repaired;
};

const repairType = ({ questionType, options }) => {
  if (isPracticeQuestionType(questionType)) return resolvePracticeQuestionType(questionType);
  return options.length > 1 ? "multiple_choice" : "short_answer";
};

/** "A, C" and "red|blue" both become the letters that the marking compares. */
const repairChoiceKeys = (correctAnswer, options) => {
  const labelOf = (part) => {
    const wanted = part.trim().toLowerCase();
    const letter = wanted.replace(/[).:]$/, "");
    const match =
      options.find((option) => option.text.trim().toLowerCase() === wanted) ||
      options.find((option) => option.label.trim().toLowerCase() === letter);
    return match?.label || "";
  };
  for (const separator of [/\|/, /[,;]/]) {
    const labels = correctAnswer.split(separator).filter((part) => part.trim()).map(labelOf);
    if (labels.length > 0 && labels.every(Boolean)) return [...new Set(labels)].join("|");
  }
  return correctAnswer;
};

const repairMatching = (question) => {
  const stored = list(question.matchingPairs).filter((pair) => text(pair?.left).trim() && text(pair?.right).trim());
  const matchingPairs = stored.length > 0 ? stored : readMatchingDefinition(question.correctAnswer).pairs;
  return matchingPairs.length > 0 ? { matchingPairs } : null;
};

const repairOrdering = (question) => {
  const stored = list(question.orderingItems).filter((item) => text(item?.text).trim());
  const ids = stored.map((item) => text(item.id).trim());
  if (stored.length > 1 && ids.every(Boolean) && new Set(ids).size === ids.length) return { orderingItems: stored };
  const salt = text(question.questionText);
  const orderingItems = stored.length > 1
    ? createOrderingItems(stored.map((item) => item.text), { salt })
    : parseOrderingItems(question.correctAnswer, { salt }).items;
  return orderingItems.length > 1 ? { orderingItems, correctAnswer: encodeOrderingKey(orderingItems) } : null;
};

const repairBlanks = (question) => {
  let blanks = list(question.blanks).filter((blank) => list(blank?.accepts).some((answer) => text(answer).trim()));
  if (blanks.length === 0) blanks = parseBlankKeyDefinitions(question.correctAnswer);
  if (blanks.length === 0) {
    const accepts = list(question.acceptableAnswers).filter((answer) => text(answer).trim());
    if (accepts.length > 0) blanks = [{ id: "b1", accepts }];
  }
  if (blanks.length === 0) return null;
  blanks = blanks.map((blank, index) => ({ ...blank, id: text(blank.id).trim() || `b${index + 1}` }));

  const tokens = findBlankTokens(question.questionText);
  if (tokens.length === 0) {
    // "The sky is ___." is answered inside the sentence, like {{b1}} is.
    const gaps = question.questionText.match(UNDERSCORES) || [];
    if (gaps.length !== blanks.length) return { blanks };
    let position = 0;
    return { blanks, questionText: question.questionText.replace(UNDERSCORES, () => `{{${blanks[position++].id}}}`) };
  }
  // An answer saved under another name still belongs to the blank in its place.
  if (tokens.length === blanks.length && !blanks.some((blank) => tokens.includes(blank.id))) {
    return { blanks: blanks.map((blank, index) => ({ ...blank, id: tokens[index] })) };
  }
  return { blanks };
};

const repairNumber = (question) => {
  const rule = question.numericRule;
  if (rule && (text(rule.value).trim() || (text(rule.min).trim() && text(rule.max).trim()))) return { numericRule: rule };
  const { rule: numericRule } = parseNumericRule(question.correctAnswer);
  return numericRule ? { numericRule } : null;
};

const REPAIRS = {
  matching: repairMatching,
  ordering: repairOrdering,
  fill_in_blank: repairBlanks,
  numeric_response: repairNumber,
};

export const repairStoredQuestion = (stored) => {
  const question = {
    ...stored,
    questionText: text(stored.questionText).trim() ? text(stored.questionText) : text(stored.instruction),
    correctAnswer: text(stored.correctAnswer),
    options: repairOptions(stored.options),
  };
  question.questionType = repairType(question);
  question.options = repairOptions(question.options, question.questionType);

  // Without its choices or its answer a question cannot be shown as it was
  // meant, so the student writes an answer and the teacher marks it.
  const openQuestion = { ...question, questionType: "short_answer", options: [], gradingMode: "conceptual" };
  let repaired = question;
  if (question.questionType === "multiple_choice" || question.questionType === "multiple_select") {
    if (question.options.length < 2) repaired = openQuestion;
    else if (question.questionType === "multiple_select") {
      repaired = { ...question, correctAnswer: repairChoiceKeys(question.correctAnswer, question.options) };
    }
  } else if (isObjectivePracticeQuestionType(question.questionType)) {
    const parts = REPAIRS[question.questionType](question);
    repaired = parts ? { ...question, ...parts } : openQuestion;
  }

  if (!repaired.correctAnswer.trim()) {
    // An attempt must hold an answer, even when only the teacher can mark it.
    const answer = [...list(repaired.acceptableAnswers), repaired.modelAnswer].map(text).find((entry) => entry.trim());
    repaired = { ...repaired, correctAnswer: answer || "—" };
  }
  return repaired;
};

/** Only a fill-in question has boxes to type in; anywhere else a blank is a line. */
export const showBlanksAsLines = ({ questionText, questionType }) =>
  questionType === "fill_in_blank" ? text(questionText) : text(questionText).replace(BLANK_TOKEN_PATTERN, "_____");
