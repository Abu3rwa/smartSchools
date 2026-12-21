import { gradeObjectiveAnswer } from './assessment/objectiveGrading.js';

const normalizeText = (value) => String(value ?? '')
  .normalize('NFKC')
  .trim()
  .toLowerCase()
  .replace(/\s+/g, ' ');

const normalizeTrueFalse = (value) => {
  const normalized = normalizeText(value).replace(/[^a-z0-9]/g, '');
  if (['true', 't', 'yes', 'y', '1'].includes(normalized)) return 'true';
  if (['false', 'f', 'no', 'n', '0'].includes(normalized)) return 'false';
  return null;
};

const resolveChoiceValue = (value, options = []) => {
  const normalized = normalizeText(value);
  if (!normalized) return '';

  const upperValue = normalized.toUpperCase();
  const matchingLabel = options.find(
    (option) => String(option?.label || '').trim().toUpperCase() === upperValue
  );
  if (matchingLabel) return String(matchingLabel.label).trim().toUpperCase();

  const leadingLabel = upperValue.match(/^([A-D])[).:\-\s]/);
  if (leadingLabel) return leadingLabel[1];

  const matchingText = options.find(
    (option) => normalizeText(option?.text) === normalized
  );
  if (matchingText?.label) return String(matchingText.label).trim().toUpperCase();

  return normalized;
};

const resolveTrueFalseValue = (value, options = []) => {
  const directValue = normalizeTrueFalse(value);
  if (directValue) return directValue;

  const normalized = normalizeText(value);
  const upperValue = normalized.toUpperCase();
  const matchingOption = options.find((option) => (
    String(option?.label || '').trim().toUpperCase() === upperValue
    || normalizeText(option?.text) === normalized
  ));
  return matchingOption
    ? normalizeTrueFalse(matchingOption.text || matchingOption.label)
    : null;
};

const normalizeForComparison = (value) => normalizeText(value)
  .replace(/[.,;:!?"'`()[\]{}]/g, ' ')
  .replace(/\b(a|an|the)\b/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const REVIEW_RESULT = {
  isCorrect: null,
  requiresTeacherReview: true,
  feedback: 'Your answer has been submitted for teacher review.',
};

/**
 * True when a typed answer equals one of the accepted answers after case,
 * spacing, punctuation and articles are normalised. Equality only: an answer
 * that merely contains an accepted answer ("it is not and") never matches.
 */
export const matchesAnswerKey = (studentAnswer, acceptableAnswers = []) => {
  const studentValue = normalizeForComparison(studentAnswer);
  if (!studentValue) return false;
  return (Array.isArray(acceptableAnswers) ? acceptableAnswers : [])
    .map(normalizeForComparison)
    .filter(Boolean)
    .some((answer) => answer === studentValue);
};

export const gradePracticeAnswer = ({
  questionType,
  studentAnswer,
  correctAnswer,
  questionOptions = [],
  gradingMode = 'conceptual',
  acceptableAnswers = [],
  matchingPairs = [],
  orderingItems = [],
  blanks = [],
  numericRule = null,
  // In-app quizzes: every typed answer waits for the teacher, who sees an
  // instant suggestion when the answer equals the key.
  reviewShortAnswers = false,
}) => {
  // These types carry their own authored definition and never need a teacher or a model to judge them.
  const objective = gradeObjectiveAnswer({
    questionType,
    studentAnswer,
    correctAnswer,
    options: questionOptions,
    matchingPairs,
    orderingItems,
    blanks,
    numericRule,
  });
  if (objective) {
    return {
      isCorrect: objective.isCorrect,
      requiresTeacherReview: objective.requiresTeacherReview,
      feedback: objective.feedback,
      score: objective.requiresTeacherReview ? 0 : objective.score,
      gradingDetail: objective.detail || null,
    };
  }

  if (questionType === 'multiple_choice') {
    const studentValue = resolveChoiceValue(studentAnswer, questionOptions);
    const correctValue = resolveChoiceValue(correctAnswer, questionOptions);
    if (!studentValue || !correctValue) {
      return REVIEW_RESULT;
    }
    const isCorrect = studentValue === correctValue;
    return {
      isCorrect,
      requiresTeacherReview: false,
      feedback: isCorrect ? 'Your answer is correct.' : 'Your answer is not correct.',
    };
  }

  if (questionType === 'true_false') {
    const studentValue = resolveTrueFalseValue(studentAnswer, questionOptions);
    const correctValue = resolveTrueFalseValue(correctAnswer, questionOptions);
    if (studentValue && correctValue) {
      const isCorrect = studentValue === correctValue;
      return {
        isCorrect,
        requiresTeacherReview: false,
        feedback: isCorrect ? 'Your answer is correct.' : 'Your answer is not correct.',
      };
    }
  }

  if (questionType === 'short_answer') {
    if (reviewShortAnswers) {
      return { ...REVIEW_RESULT, answerKeyMatch: matchesAnswerKey(studentAnswer, acceptableAnswers) };
    }
    if (gradingMode === 'rubric') return REVIEW_RESULT;
    const accepted = acceptableAnswers
      .map(normalizeForComparison)
      .filter(Boolean);
    const studentValue = normalizeForComparison(studentAnswer);

    // A model answer alone is not a grading rule; only a listed set of accepted answers is
    if (gradingMode === 'conceptual' || accepted.length === 0 || !studentValue) {
      return REVIEW_RESULT;
    }

    const isCorrect = matchesAnswerKey(studentAnswer, acceptableAnswers);
    return {
      isCorrect,
      requiresTeacherReview: false,
      feedback: isCorrect ? 'Your answer is correct.' : 'Your answer is not correct.',
    };
  }

  return REVIEW_RESULT;
};