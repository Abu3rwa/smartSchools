import assert from "node:assert/strict";
import test from "node:test";

import { buildLiveStudentReview, normalizeLiveQuestion } from "../services/liveLessonQuestionService.js";

test("multi-select review lists the right choices and the student's picks", () => {
  const question = normalizeLiveQuestion({
    kind: "multi_select",
    prompt: "Which are past participles?",
    options: [{ id: "a", text: "gone" }, { id: "b", text: "went" }, { id: "c", text: "seen" }],
    correctOptionIds: ["a", "c"],
  });
  const review = buildLiveStudentReview(question, { response: ["a", "b"] });
  assert.deepEqual(review, { type: "choice", correctOptionIds: ["a", "c"], chosen: ["a", "b"] });
});

test("ordering review says where each misplaced item goes", () => {
  const question = normalizeLiveQuestion({
    kind: "ordering",
    prompt: "Put the words in order.",
    orderingItems: [{ text: "We" }, { text: "have" }, { text: "finished" }],
  });
  const [we, have, finished] = question.orderingItems.map((item) => item.id);
  const review = buildLiveStudentReview(question, { response: [we, finished, have] });
  assert.equal(review.type, "ordering");
  assert.deepEqual(review.rows.map((row) => [row.text, row.inPlace, row.correctPosition]), [
    ["We", true, undefined],
    ["finished", false, 3],
    ["have", false, 2],
  ]);
});

test("fill-in-the-blank review gives the accepted word for each wrong blank", () => {
  const question = normalizeLiveQuestion({
    kind: "fill_in_blank",
    prompt: "My brother {{blank:b1}} already {{blank:b2}} his lunch.",
    blanks: [{ id: "b1", accepts: ["has"] }, { id: "b2", accepts: ["eaten"] }],
  });
  const review = buildLiveStudentReview(question, { response: { b1: "have", b2: "eaten" } });
  assert.equal(review.type, "blanks");
  assert.deepEqual(review.rows.map((row) => [row.given, row.matched, row.correct]), [
    ["have", false, "has"],
    ["eaten", true, undefined],
  ]);
});

test("numeric review shows the expected number when wrong", () => {
  const question = normalizeLiveQuestion({
    kind: "numeric",
    prompt: "2026 minus 2019?",
    numericRule: { mode: "exact", value: "7" },
  });
  const wrong = buildLiveStudentReview(question, { response: "6" });
  assert.equal(wrong.type, "numeric");
  assert.equal(wrong.matched, false);
  assert.match(wrong.correct, /7/);
  const right = buildLiveStudentReview(question, { response: "7" });
  assert.equal(right.matched, true);
  assert.equal("correct" in right, false);
});

test("written answers get no review", () => {
  const question = normalizeLiveQuestion({ kind: "text", prompt: "Write two sentences." });
  assert.equal(buildLiveStudentReview(question, { text: "I have read." }), null);
});
