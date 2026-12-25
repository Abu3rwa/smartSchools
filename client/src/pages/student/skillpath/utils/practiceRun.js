// Where a student is in a practice. Today's practice gives a hint and a second
// try after a wrong first answer. Work assigned before the redesign keeps its
// own rules: one try, and the answer only where the teacher allowed it.

const isOver = (result) => Boolean(result) && result.result !== "again";

const fromAssigned = (answer, extra = {}) => ({
  itemId: answer.itemId,
  result: answer.correct ? "right" : "wrong",
  firstTry: Boolean(answer.correct),
  explanation: extra.explanation || "",
  expected: extra.expected || ""
});

const firstOpen = (items, results) => items.findIndex((item) => !isOver(results[item.externalId]));

export const openRun = (session) => {
  const daily = session.mode === "daily";
  const answered = session.answered || [];
  const results = Object.fromEntries(answered.map((answer) => [
    answer.itemId, daily ? answer : fromAssigned(answer)
  ]));
  const index = firstOpen(session.items, results);
  return {
    daily,
    showsAnswers: daily || session.showAnswersAfter !== false,
    items: session.items,
    results,
    index: index === -1 ? session.items.length : index
  };
};

/** The saved answer of a question, in the same shape for both kinds of practice. */
export const readAnswer = (run, data) => (run.daily
  ? data
  : fromAssigned(data.attempt, { expected: data.expected, explanation: data.explanation }));

export const withResult = (run, result) => ({
  ...run,
  results: { ...run.results, [result.itemId]: result }
});

export const currentOf = (run) => run.items[run.index] || null;
export const resultOf = (run) => run.results[currentOf(run)?.externalId] || null;
export const isQuestionOver = (run) => isOver(resultOf(run));
export const tryNumberOf = (run) => (resultOf(run)?.result === "again" ? 2 : 1);
export const allAnswered = (run) => firstOpen(run.items, run.results) === -1;

/** The next question still open, so nothing is asked twice and nothing is skipped. */
export const nextQuestion = (run) => {
  const index = firstOpen(run.items, run.results);
  return { ...run, index: index === -1 ? run.items.length : index };
};

export const progressPercent = (run) => {
  if (run.items.length === 0) return 0;
  return Math.round((run.items.filter((item) => isOver(run.results[item.externalId])).length / run.items.length) * 100);
};

export const isLastQuestion = (run) => run.items
  .every((item, index) => index === run.index || isOver(run.results[item.externalId]));
