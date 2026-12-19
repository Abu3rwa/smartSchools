import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLastSessionCard,
  buildLessonCopy,
  buildReteachSourceText,
  pickReteachQuestions,
  questionBankSearchText,
  summarizeQuestionResults,
} from "../services/liveLessonPrepService.js";

const slides = [
  { _id: "s0", title: "Opening" },
  {
    _id: "s1",
    title: "Capital",
    question: {
      kind: "mcq",
      prompt: "What is the capital of Libya?",
      options: [{ id: "a", text: "Tripoli" }, { id: "b", text: "Benghazi" }, { id: "c", text: "Misrata" }],
      correctOptionId: "a",
      explanation: "Tripoli is the capital.",
    },
  },
  {
    _id: "s2",
    title: "Sum",
    question: { kind: "mcq", prompt: "2 + 2?", options: [{ id: "a", text: "4" }, { id: "b", text: "5" }], correctOptionId: "a" },
  },
];

const responses = [
  { slideId: "s1", selectedOptionId: "a", isCorrect: true },
  { slideId: "s1", selectedOptionId: "b", isCorrect: false },
  { slideId: "s1", selectedOptionId: "b", isCorrect: false },
  { slideId: "s1", selectedOptionId: "c", isCorrect: false },
  { slideId: "s2", selectedOptionId: "a", isCorrect: true },
  { slideId: "s2", selectedOptionId: "a", isCorrect: true },
  { slideId: "s2", selectedOptionId: "a", isCorrect: null },
];

test("question results count only marked answers and name common wrong answers", () => {
  const rows = summarizeQuestionResults(slides, responses);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    { answered: rows[0].answered, correct: rows[0].correct, percent: rows[0].percentCorrect },
    { answered: 4, correct: 1, percent: 25 },
  );
  assert.deepEqual(rows[0].commonWrong, [{ answer: "Benghazi", count: 2 }, { answer: "Misrata", count: 1 }]);
  assert.equal(rows[0].answerKey, "Tripoli");
  assert.equal(rows[1].answered, 2);
});

test("reteach picks weak questions only, weakest first", () => {
  const rows = summarizeQuestionResults(slides, responses);
  const picked = pickReteachQuestions(rows);
  assert.deepEqual(picked.map((row) => row.slideId), ["s1"]);
  assert.equal(pickReteachQuestions(rows, { threshold: 101 })[0].slideId, "s1");
  assert.equal(pickReteachQuestions(rows, { max: 0 }).length, 0);
});

test("reteach source asks for new questions and carries no student names", () => {
  const rows = summarizeQuestionResults(slides, responses);
  const source = buildReteachSourceText({ lessonTitle: "Libya", subject: "Social Studies", grade: "5", questions: pickReteachQuestions(rows) });
  assert.match(source, /NEW questions/);
  assert.match(source, /Do not copy/);
  assert.match(source, /25% answered correctly/);
  assert.match(source, /"Benghazi" \(2\)/);
  assert.doesNotMatch(source, /\n\n\n/);
});

test("last session card keeps the note and at most three weak slides", () => {
  const rows = summarizeQuestionResults(slides, responses);
  const card = buildLastSessionCard({ session: { _id: "x", endedAt: null, teacherNote: "  Slide 2 needs   more time " }, rows });
  assert.equal(card.note, "Slide 2 needs more time");
  assert.deepEqual(card.weakSlides, [{ index: 1, title: "Capital", percentCorrect: 25 }]);
});

test("a lesson copy drops slide ids and share links and is not done", () => {
  const copy = buildLessonCopy({
    _id: "L1",
    school: "S",
    ownerId: "T1",
    title: "Libya",
    isDone: true,
    sourceDraftId: "D1",
    originShareInvitationId: "I1",
    slides: [{ _id: "s1", order: 0, type: "content", title: "Hi" }],
  }, { ownerId: "T2" });
  assert.equal(copy.title, "Libya (copy)");
  assert.equal(copy.ownerId, "T2");
  assert.equal(copy.isDone, false);
  assert.equal(copy.originLessonId, "L1");
  assert.equal("sourceDraftId" in copy, false);
  assert.equal("originShareInvitationId" in copy, false);
  assert.equal("_id" in copy.slides[0], false);
});

test("bank search text holds title, prompt and options", () => {
  assert.equal(questionBankSearchText(slides[1].question, "Capital"), "Capital What is the capital of Libya? Tripoli Benghazi Misrata");
});

test("bank key matches the same prompt whatever the spacing or case", async () => {
  const { questionBankKey } = await import("../services/liveLessonPrepService.js");
  const a = questionBankKey({ kind: "mcq", prompt: "What is  the capital?" });
  assert.equal(a, questionBankKey({ kind: "mcq", prompt: "what is the capital?" }));
  assert.notEqual(a, questionBankKey({ kind: "tf", prompt: "What is the capital?" }));
  assert.equal(a.length, 40);
});
