import test from "node:test";
import assert from "node:assert/strict";
import PracticeAttempt from "../models/PracticeAttempt.js";
import StandardAssignment from "../models/StandardAssignment.js";
import { choiceQuestion, createPracticeStore, newId } from "./fixtures/practiceStore.js";

process.env.REVIEW_QUEUE_ENABLED = "false";
process.env.INTERVENTION_QUEUE_ENABLED = "false";

const base = { _id: undefined, instruction: "Answer.", explanation: "SECRET-WHY", difficulty: "easy", gradingMode: "exact_match" };
const everyType = () => [
  choiceQuestion("Pick the noun", {
    options: ["run", "table", "happy", "slowly"].map((text, i) => ({ label: "ABCD"[i], text })),
    correctAnswer: "B", explanation: "SECRET-WHY",
  }),
  { ...base, _id: newId(), questionType: "matching", questionText: "Match the capitals", correctAnswer: "x",
    matchingPairs: [["France", "Paris"], ["Japan", "Tokyo"], ["Egypt", "Cairo"]].map(([left, right]) => ({ left, right })) },
  { ...base, _id: newId(), questionType: "ordering", questionText: "Put in order", correctAnswer: "x",
    orderingItems: ["one", "two", "three", "four"].map((text, i) => ({ id: `i${i}`, text })) },
  { ...base, _id: newId(), questionType: "fill_in_blank", questionText: "Paris is in {{b1}}.", correctAnswer: "SECRET-KEY",
    blanks: [{ id: "b1", accepts: ["SECRET-KEY"] }] },
  { ...base, _id: newId(), questionType: "numeric_response", questionText: "How many?", correctAnswer: "987654",
    numericRule: { mode: "exact", value: 987654, tolerance: 0 } },
  { ...base, _id: newId(), questionType: "true_false", questionText: "The sky is blue.", correctAnswer: "True",
    options: [{ label: "A", text: "True" }, { label: "B", text: "False" }] },
  { ...base, _id: newId(), questionType: "multiple_select", questionText: "Tick the vowels", correctAnswer: "A|C",
    options: ["a", "b", "e", "d"].map((text, i) => ({ label: "ABCD"[i], text })) },
  { ...base, _id: newId(), questionType: "short_answer", questionText: "Why does the fox run?", correctAnswer: "SECRET-KEY",
    acceptableAnswers: ["SECRET-KEY"], passageId: "p1", passageTitle: "The Fox", passageText: "The fox ran." },
  choiceQuestion("Pick the verb"),
];
const KEYS = ["correctAnswer", "explanation", "acceptableAnswers", "matchingPairs", "blanks", "numericRule", "modelAnswer", "rubric"];
const withoutId = ({ attemptId: _attemptId, ...question }) => question;

for (const sessionType of ["practice", "assessment"]) {
  test(`${sessionType}: the preview, the reply and a refresh show the same next question`, async (t) => {
    const page = createPracticeStore(t, { questions: everyType(), questionLimit: 9, sessionType });
    page.assignment.standard.masteryMinQuestions = 50;
    let shown = (await page.open()).data;
    let previews = 0;
    for (let count = 1; count < 9; count += 1) {
      const text = JSON.stringify(shown.upNext);
      assert.ok(shown.upNext, `question ${count} has a preview`);
      for (const key of KEYS) assert.ok(!(key in shown.upNext), key);
      assert.ok(!/SECRET|987654/.test(text), text);
      const reply = await page.submit(shown.question.attemptId, "B");
      assert.equal(reply.statusCode, 200);
      assert.deepEqual(withoutId(reply.data.next.question), shown.upNext);
      const refreshed = (await page.open()).data;
      assert.deepEqual(refreshed.question, reply.data.next.question);
      assert.deepEqual(refreshed.upNext, reply.data.next.upNext);
      shown = reply.data.next;
      previews += 1;
    }
    assert.equal(previews, 8);
    assert.equal(shown.upNext, null, "nothing follows the last question");
    const last = await page.submit(shown.question.attemptId, "A");
    assert.deepEqual([last.data.sessionComplete, last.data.next], [true, null]);
  });
}

test("the preview waits when the practice may end by mastery", async (t) => {
  const page = createPracticeStore(t, { questions: everyType() });
  t.mock.method(PracticeAttempt, "calculateMastery", async () => ({
    isMastered: false, totalAttempts: 4, correctCount: 4, percentage: 100,
    rollingWindowStats: { windowAttempts: 4, windowCorrect: 4, percentage: 100, weightedPercentage: 100, currentStreak: 4, meetsStreak: true },
  }));
  assert.equal((await page.open()).data.upNext, null);
});

test("mastery reached by an answer ends the practice", async (t) => {
  const page = createPracticeStore(t, { questions: everyType() });
  const { question } = (await page.open()).data;
  t.mock.method(PracticeAttempt, "calculateMastery", async () => ({ isMastered: true, totalAttempts: 5, correctCount: 5, percentage: 100 }));
  const { data } = await page.submit(question.attemptId, "A");
  assert.deepEqual([data.newlyMastered, data.next.status, data.next.question], [true, "mastered", null]);
});

test("the preview waits when time is nearly up, and an answer after time ends closes the quiz", async (t) => {
  const page = createPracticeStore(t, { questions: everyType(), questionLimit: 9, sessionType: "assessment" });
  const { question } = (await page.open()).data;
  const [session] = page.store.sessions;
  Object.assign(session, { timeLimitSeconds: 600, startedAt: new Date(Date.now() - 580_000) });
  assert.equal((await page.open()).data.upNext, null);
  session.startedAt = new Date(Date.now() - 700_000);
  const { data } = await page.submit(question.attemptId, "A");
  assert.deepEqual([data.sessionComplete, data.next, data.session.status], [true, null, "expired"]);
});

test("two clicks or two tabs count one answer", async (t) => {
  const page = createPracticeStore(t, { questions: everyType(), questionLimit: 9 });
  const { question } = (await page.open()).data;
  const replies = await Promise.all([page.submit(question.attemptId, "A"), page.submit(question.attemptId, "B")]);
  assert.deepEqual(replies.map((reply) => reply.statusCode).sort(), [200, 409]);
  const again = await page.submit(question.attemptId, "A");
  assert.deepEqual([again.statusCode, again.body.code], [400, "ALREADY_ANSWERED"]);
  assert.equal(page.store.sessions[0].questionsAnswered, 1);
  assert.equal(page.store.attempts.filter((row) => row.status === "pending").length, 1);
});

test("a problem with the next question never loses the saved answer", async (t) => {
  const page = createPracticeStore(t, { questions: everyType(), questionLimit: 9 });
  const { question } = (await page.open()).data;
  const create = t.mock.method(PracticeAttempt, "create", async () => { throw new Error("database is busy"); });
  const { statusCode, data } = await page.submit(question.attemptId, "A");
  create.mock.restore();
  assert.deepEqual([statusCode, data.next, data.sessionComplete], [200, null, false]);
  assert.equal(page.store.attempts[0].status, "answered");
});

test("a practice taken back while it is open has no next question", async (t) => {
  const page = createPracticeStore(t, { questions: everyType(), questionLimit: 9 });
  const { question } = (await page.open()).data;
  page.assignment.isActive = false;
  assert.equal((await page.submit(question.attemptId, "A")).data.next, null);
});

test("with hidden results a right and a wrong answer get the same reply", async (t) => {
  const replyTo = async (answer) => {
    const questions = [choiceQuestion("One", { _id: "6b0000000000000000aaaa01" }), choiceQuestion("Two", { _id: "6b0000000000000000aaaa02", difficulty: undefined }), choiceQuestion("Three", { _id: "6b0000000000000000aaaa03" })];
    const page = createPracticeStore(t, { questions, questionLimit: 3, sessionType: "assessment" });
    page.assignment.assessmentConfig = { resultsVisibility: "manual_release" };
    const { question, ...rest } = (await page.open()).data;
    assert.ok(!("suggestRemediation" in rest));
    const right = page.store.attempts[0].correctAnswer;
    const { data } = await page.submit(question.attemptId, answer === "right" ? right : right === "A" ? "B" : "A");
    assert.ok(!("suggestRemediation" in data.next));
    data.session.id = data.next.session.id = data.next.question.attemptId = "same";
    return data;
  };
  assert.deepEqual(await replyTo("right"), await replyTo("wrong"));
});

test("a question saved without choice letters opens, and the letter shown is graded", async (t) => {
  for (const questionType of ["true_false", "multiple_select", "multiple_choice"]) {
    const page = createPracticeStore(t, { questionLimit: 2, questions: [
      { ...base, _id: newId(), questionType, questionText: "Is it blue?", correctAnswer: questionType === "true_false" ? "True" : "A", options: [{ text: "True" }, { text: "False" }, { text: null }] },
      choiceQuestion("Another"),
    ] });
    const { statusCode, data } = await page.open();
    assert.equal(statusCode, 200);
    assert.equal(data.question.options.length, 2);
    const right = data.question.options.find((option) => option.text === "True").label;
    assert.equal((await page.submit(data.question.attemptId, right)).data.isCorrect, true, questionType);
  }
});

test("a question opened before the repair is put right when it opens again", async (t) => {
  const page = createPracticeStore(t, { questions: [choiceQuestion("One"), choiceQuestion("Two")], questionLimit: 2 });
  await page.open();
  Object.assign(page.store.attempts[0], { questionType: "true_false", options: [{ text: "True" }, { text: "False" }] });
  const { statusCode, data } = await page.open();
  assert.equal(statusCode, 200);
  assert.deepEqual(data.question.options, [{ label: "A", text: "True" }, { label: "B", text: "False" }]);
  assert.deepEqual(page.store.attempts[0].options, data.question.options);
});

test("a practice whose standard was deleted can still be finished", async (t) => {
  const page = createPracticeStore(t, { questions: [choiceQuestion("One"), choiceQuestion("Two")], questionLimit: 2 });
  page.assignment.standard = null;
  page.assignment.populated = () => "507f1f77bcf86cd799439031";
  const { statusCode, data } = await page.open();
  assert.deepEqual([statusCode, data.status], [200, "question"]);
  assert.equal(page.store.attempts[0].standard, "507f1f77bcf86cd799439031");
  const { data: reply } = await page.submit(data.question.attemptId, "A");
  assert.equal(reply.next.question.questionText, "Two");
  assert.ok(StandardAssignment.findById.mock);
});

test("a timed quiz shows its length before the clock starts", async (t) => {
  const page = createPracticeStore(t, { questions: [choiceQuestion("One"), choiceQuestion("Two")], questionLimit: 2, sessionType: "assessment" });
  page.assignment.practiceConfig.timeLimitSeconds = 600;
  const ready = await page.open({ startPage: true });
  assert.equal(ready.data.status, "ready");
  assert.deepEqual(ready.data.start, { questions: 2, seconds: 600 });
  assert.equal(page.store.sessions.length, 0, "the clock has not started");
  assert.equal((await page.open()).data.status, "question");
  assert.equal((await page.open({ startPage: true })).data.status, "question", "a started quiz opens its question");
});

test("only a partly right answer says so, and the app's own instruction is left out", async (t) => {
  const pairs = [["France", "Paris"], ["Japan", "Tokyo"]].map(([left, right]) => ({ left, right }));
  const page = createPracticeStore(t, {
    questions: [
      { ...base, _id: newId(), instruction: "", questionType: "matching", questionText: "Match", correctAnswer: "x", matchingPairs: pairs },
      choiceQuestion("Two", { instruction: "Use your notebook." }),
    ],
    questionLimit: 2,
  });
  const { question, upNext } = (await page.open()).data;
  assert.equal(question.instruction, null);
  assert.equal(upNext.instruction, "Use your notebook.");
  const { data } = await page.submit(question.attemptId, [{ left: "France", right: "Paris" }]);
  assert.deepEqual([data.isCorrect, data.partlyRight], [false, true]);
  assert.equal((await page.submit(data.next.question.attemptId, "B")).data.partlyRight, false);
});
