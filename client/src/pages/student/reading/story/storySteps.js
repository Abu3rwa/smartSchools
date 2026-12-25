/** Which steps this reading has. The result comes last, once there is something to hand in. */
export const storySteps = ({ thinking = 0, quiz = 0 } = {}) => [
  'read',
  ...(thinking > 0 ? ['think'] : []),
  ...(quiz > 0 ? ['check'] : []),
  'result',
];

/** The gate always holds Check back. It holds Think back too unless the teacher chose quiz only. */
export const lockedSteps = ({ gateEnabled = false, lockScope = 'quiz_and_thinking' } = {}) => ({
  think: Boolean(gateEnabled) && lockScope !== 'quiz',
  check: Boolean(gateEnabled),
});

export const nextStep = (steps, step) => steps[steps.indexOf(step) + 1] || null;

export const previousStep = (steps, step) => steps[steps.indexOf(step) - 1] || null;

export const resultMessageKey = ({ correctCount, totalCount } = {}) => {
  const ratio = totalCount ? correctCount / totalCount : 0;
  if (ratio >= 0.8) return 'resultGreat';
  return ratio >= 0.5 ? 'resultGood' : 'resultKeepGoing';
};

/** What still stands between the student and "I finished reading". */
export const gateProgress = ({ requiredSeconds = 0, elapsedSeconds = 0, reachedEnd = false } = {}) => {
  const required = Math.max(0, Number(requiredSeconds) || 0);
  const elapsed = Math.max(0, Number(elapsedSeconds) || 0);
  const remaining = Math.max(0, Math.ceil(required - elapsed));
  return {
    remaining,
    percent: required ? Math.min(100, Math.round((elapsed / required) * 100)) : 100,
    canFinish: remaining === 0 && Boolean(reachedEnd),
  };
};

export const TEXT_SIZES = Object.freeze({ min: 16, max: 26, step: 2, usual: 20 });

export const cleanTextSize = (value) => {
  const size = Number(value);
  if (!Number.isFinite(size) || size <= 0) return TEXT_SIZES.usual;
  const stepped = TEXT_SIZES.min + Math.round((size - TEXT_SIZES.min) / TEXT_SIZES.step) * TEXT_SIZES.step;
  return Math.min(TEXT_SIZES.max, Math.max(TEXT_SIZES.min, stepped));
};

/**
 * The questions the student missed, with their own answer. The server sends only right or
 * wrong for each question, and nothing at all when the teacher changed the questions.
 */
export const missedQuestions = (quiz = [], answers = {}, results = null) => {
  if (!results) return [];
  const wrong = new Set(results.filter(({ isCorrect }) => !isCorrect).map(({ questionId }) => String(questionId)));
  return quiz
    .map((question, index) => ({
      key: String(question._id),
      index,
      question: question.question,
      answer: question.options?.[Number(answers[String(question._id)])] ?? '',
    }))
    .filter(({ key }) => wrong.has(key));
};
