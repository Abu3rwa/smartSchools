const OBJECTIVE_TYPES = new Set(["multiple_choice", "true_false"]);

/** The questions with one right answer: the only ones that make up the score. */
export const checkQuestionsOf = (questions = []) => (questions || []).filter(
  (question) => OBJECTIVE_TYPES.has(question.type || "multiple_choice")
);

/**
 * What a student may see about a reading they handed in: which of their own answers were
 * right. The right answer itself never leaves the server, because classmates may still be
 * working. When the teacher changed the questions afterwards, the saved answers no longer
 * fit them, so there are no results and only the saved score stands.
 */
export const readingResults = (questions = [], completion = null) => {
  const check = checkQuestionsOf(questions);
  const responses = completion?.responses || [];
  const saved = new Map(responses
    .filter(({ answer }) => String(answer ?? "").trim() !== "")
    .map(({ questionId, answer }) => [String(questionId), Number(answer)]));
  const answered = check.filter((question) => saved.has(String(question._id)));
  const savedAnswersMatched = { matched: answered.length, total: check.length };
  if (!completion?.completedAt || !check.length || !responses.length) {
    return { questionResults: null, questionsUpdated: false, savedAnswersMatched };
  }

  const results = answered.map((question) => ({
    questionId: String(question._id),
    isCorrect: saved.get(String(question._id)) === question.correctIndex,
  }));
  const unchanged = answered.length === check.length
    && Number(completion.totalCount) === check.length
    && results.filter(({ isCorrect }) => isCorrect).length === Number(completion.correctCount);
  return {
    questionResults: unchanged ? results : null,
    questionsUpdated: !unchanged,
    savedAnswersMatched,
  };
};
