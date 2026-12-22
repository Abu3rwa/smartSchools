const finiteOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/**
 * One verdict per question for students and parents, whether the quiz was taken
 * in the app or in Google Forms:
 * review | correct | partial | incorrect | unanswered | unmarked.
 */
export const questionVerdict = (question = {}) => {
  if (question.requiresTeacherReview) return 'review';
  if (question.isCorrect === true) return 'correct';
  if (finiteOrNull(question.score) > 0) return 'partial';
  if (question.isCorrect === false) return 'incorrect';
  return String(question.studentAnswer || '').trim() ? 'unmarked' : 'unanswered';
};

/** Points to show beside the verdict, or null when the verdict already says it all. */
export const questionPoints = (question = {}) => {
  const score = finiteOrNull(question.score);
  const max = finiteOrNull(question.maxScore);
  if (score === null || question.requiresTeacherReview) return null;
  if (max !== null) return { score, max };
  // In-app questions are worth one mark each.
  return questionVerdict(question) === 'partial' ? { score, max: 1 } : null;
};
