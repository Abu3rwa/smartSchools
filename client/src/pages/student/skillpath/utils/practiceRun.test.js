import test from "node:test";
import assert from "node:assert/strict";
import {
  allAnswered, currentOf, isLastQuestion, isQuestionOver, nextQuestion, openRun, progressPercent, readAnswer, resultOf, tryNumberOf, withResult
} from "./practiceRun.js";

const items = ["a", "b", "c"].map((externalId) => ({ externalId, type: "mcq" }));
const daily = (answered = []) => openRun({ mode: "daily", items, answered });

test("a wrong first answer keeps the question open for one more try", () => {
  let run = daily();
  assert.equal(tryNumberOf(run), 1);
  run = withResult(run, { itemId: "a", result: "again", hint: "Look again." });
  assert.equal(isQuestionOver(run), false);
  assert.equal(tryNumberOf(run), 2);
  assert.equal(currentOf(run).externalId, "a");
  run = withResult(run, { itemId: "a", result: "right", firstTry: false });
  assert.equal(isQuestionOver(run), true);
  assert.equal(currentOf(nextQuestion(run)).externalId, "b");
});

test("a student who comes back goes on where they stopped, with the hint still there", () => {
  const run = daily([{ itemId: "a", result: "right" }, { itemId: "b", result: "again", hint: "Look." }]);
  assert.equal(currentOf(run).externalId, "b");
  assert.equal(resultOf(run).hint, "Look.");
  assert.equal(tryNumberOf(run), 2);
  assert.equal(progressPercent(run), 33);
});

test("the last question is the last one still open, not the last in the list", () => {
  const run = daily([{ itemId: "b", result: "wrong" }, { itemId: "c", result: "right" }]);
  assert.equal(currentOf(run).externalId, "a");
  assert.equal(isLastQuestion(run), true);
  const over = withResult(run, { itemId: "a", result: "right" });
  assert.equal(allAnswered(over), true);
  assert.equal(currentOf(nextQuestion(over)), null);
});

test("older assigned work has one try and shows the answer only where it may", () => {
  const run = openRun({ mode: "quiz", showAnswersAfter: false, items, answered: [{ itemId: "a", correct: false }] });
  assert.equal(currentOf(run).externalId, "b");
  assert.equal(run.showsAnswers, false);
  const result = readAnswer(run, { attempt: { itemId: "b", correct: false } });
  assert.deepEqual(result, { itemId: "b", result: "wrong", firstTry: false, explanation: "", expected: "" });
  assert.equal(isQuestionOver(withResult(run, result)), true);
});
