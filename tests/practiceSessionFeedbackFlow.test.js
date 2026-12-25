import test from "node:test";
import assert from "node:assert/strict";
import {
  canLookBack,
  nextStepAfterAnswer,
  readFeedback,
} from "../client/src/utils/practiceFeedbackState.js";

test("a normal answer opens the next question by itself", () => {
  const next = { status: "question" };
  assert.equal(nextStepAfterAnswer({ isCorrect: true, next }), "next");
  assert.equal(nextStepAfterAnswer({ isCorrect: false, next }), "next");
});

test("an answer saved without a next question asks for it", () => {
  assert.equal(nextStepAfterAnswer({ isCorrect: true, next: null }), "load");
});

test("completing the session goes to the done page", () => {
  assert.equal(nextStepAfterAnswer({ sessionComplete: true, newlyMastered: true }), "done");
});

test("newly mastered practice follows the server to its mastery state", () => {
  assert.equal(
    nextStepAfterAnswer({ newlyMastered: true, next: { status: "mastered" } }),
    "next",
  );
});

test("the card says what happened to the answer", () => {
  assert.deepEqual(readFeedback({ isCorrect: true, explanation: "Why." }, 8), {
    kind: "right", number: 8, explanation: "Why.",
  });
  const wrong = { isCorrect: false, correctAnswerDisplay: "B. table", correctAnswer: "B" };
  assert.deepEqual(readFeedback(wrong, 8), {
    kind: "wrong", number: 8, answer: "B. table", explanation: "",
  });
  assert.equal(readFeedback({ ...wrong, partlyRight: true }, 8).kind, "partly");
  assert.deepEqual(readFeedback({ isCorrect: null, requiresTeacherReview: true }, 14), {
    kind: "teacher", number: 14,
  });
});

test("hidden results give every answer the same card", () => {
  const hidden = { isCorrect: null, resultsVisible: false };
  const card = readFeedback(hidden, 8);
  assert.deepEqual(card, { kind: "hidden", number: 8 });
  assert.deepEqual(readFeedback({ ...hidden, requiresTeacherReview: true }, 8), card);
});

test("a question can be looked at again only when its result may be seen", () => {
  assert.deepEqual(
    ["right", "partly", "wrong", "teacher", "hidden", "kept"].filter((kind) => canLookBack({ kind })),
    ["right", "partly", "wrong"],
  );
});
