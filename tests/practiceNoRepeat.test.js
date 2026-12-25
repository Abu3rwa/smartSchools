import test from "node:test";
import assert from "node:assert/strict";
import logger from "../utils/logger.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import { loadSupportLocks } from "../services/curriculumLoop/supportRecheckLock.js";
import { matchLocksToPractice } from "../services/practicePlan.js";
import {
  answeredAttempt,
  choiceQuestion,
  createPracticeStore,
  fillerQuestion,
  ids,
  practiceSession,
  query,
  STANDARD_CODE,
} from "./fixtures/practiceStore.js";

const numbered = (count) =>
  Array.from({ length: count }, (_, index) => choiceQuestion(`Question number ${index + 1}?`));

/** The lock of a quick check that waits for this practice. */
const readLock = async (t, { store, assignment }) => {
  t.mock.method(StandardAssignment, "find", () => query([{ ...assignment, class: ids.class, questionWorkflow: { status: "published" } }]));
  t.mock.method(StandardQuestionPool, "find", () => query([{ ...store.pool, assignment: ids.assignment }]));
  const student = { _id: ids.student, currentClass: ids.class };
  const locks = await loadSupportLocks({
    schoolId: ids.school,
    student,
    assignments: [{ _id: "check", supportLink: { unlockAfter: ids.assignment } }],
  });
  await matchLocksToPractice({ schoolId: ids.school, studentId: ids.student, locks });
  return locks.get("check");
};

/** Opens and answers until the practice ends, and returns the texts shown. */
const playThrough = async ({ open, answer }, isCorrect = () => true) => {
  const shown = [];
  for (let step = 0; step < 30; step += 1) {
    const { data } = await open();
    if (data.status !== "question") return { shown, last: data };
    shown.push(data.question.questionText);
    answer(isCorrect(step));
  }
  throw new Error("the practice never ended");
};

test("6 of 6 answered at 4/6 correct stays finished: no new session, no new question", async (t) => {
  const practice = createPracticeStore(t, { questions: numbered(6), questionLimit: 6 });
  const { shown, last } = await playThrough(practice, (step) => step < 4);

  assert.equal(new Set(shown).size, 6);
  assert.equal(last.status, "session_complete");
  assert.equal(last.session.questionsAnswered, 6);
  assert.equal(last.session.correctCount, 4);

  const again = await practice.open();
  assert.equal(again.data.status, "session_complete");
  assert.equal(practice.store.sessions.length, 1);
  assert.equal(practice.store.attempts.length, 6);
});

test("a practice restarted by the old bug is finished too, with the score of the first run", async (t) => {
  const { open, store } = createPracticeStore(t, {
    questions: numbered(6),
    questionLimit: 6,
    sessions: [
      practiceSession({ status: "completed", questionLimit: 6, questionsAnswered: 6, correctCount: 4 }),
      practiceSession({ questionLimit: 6, questionsAnswered: 2, correctCount: 2, createdAt: new Date("2026-12-02") }),
    ],
  });
  const { data } = await open();

  assert.equal(data.status, "session_complete");
  assert.equal(data.session.correctCount, 4);
  assert.equal(store.sessions.length, 2);
  assert.equal(store.attempts.length, 0);
});

test("a pool smaller than the limit ends without a repeat and unlocks its quick check", async (t) => {
  const practice = createPracticeStore(t, { questions: numbered(3), questionLimit: 10 });
  const first = await practice.open();
  assert.equal(first.data.session.questionLimit, 3);

  // The locked quick check gives the count the practice screen gives.
  const waiting = await readLock(t, practice);
  assert.equal(waiting.locked, true);
  assert.equal(waiting.practice.questionsDone, 0);
  assert.equal(waiting.practice.questionsTotal, 3);

  const { shown, last } = await playThrough(practice);
  assert.equal(shown.length, 3);
  assert.equal(new Set(shown).size, 3);
  assert.equal(last.status, "session_complete");
  assert.equal((await readLock(t, practice)).locked, false);
});

test("a practice whose questions run out after an edit is closed, so its quick check opens", async (t) => {
  const questions = numbered(4);
  const { open, store } = createPracticeStore(t, {
    questions: questions.slice(0, 2),
    questionLimit: 4,
    sessions: [practiceSession({ questionLimit: 4, questionsAnswered: 2, correctCount: 1 })],
    attempts: questions.slice(0, 2).map((question) => answeredAttempt(question)),
  });

  assert.equal((await open()).data.status, "session_complete");
  assert.equal(store.sessions[0].status, "completed");
});

test("an expired practice opens again with only the questions not answered yet", async (t) => {
  const questions = numbered(5);
  const practice = createPracticeStore(t, {
    questions,
    questionLimit: 5,
    sessions: [practiceSession({ status: "expired", questionLimit: 5, questionsAnswered: 3, correctCount: 3 })],
    attempts: questions.slice(0, 3).map((question) => answeredAttempt(question)),
  });
  const { shown, last } = await playThrough(practice);

  assert.deepEqual(shown, ["Question number 4?", "Question number 5?"]);
  assert.equal(last.status, "session_complete");
  assert.equal(last.session.questionsAnswered, 5);
});

test("an expired practice with nothing left closes instead of opening an empty one", async (t) => {
  const questions = numbered(2);
  const { open, store } = createPracticeStore(t, {
    questions,
    sessions: [practiceSession({ status: "expired", questionsAnswered: 2, correctCount: 1 })],
    attempts: questions.map((question) => answeredAttempt(question)),
  });

  assert.equal((await open()).data.status, "session_complete");
  assert.equal(store.sessions.length, 1);
  assert.equal(store.sessions[0].status, "completed");
});

test("an edited or reordered pool never serves an answered question", async (t) => {
  const [one, two, three] = numbered(3);
  const savedAgain = { ...two, _id: "6b0000000000000000999999", options: [...two.options].reverse() };
  const corrected = { ...one, questionText: "Question number 1, with its typing mistake fixed?" };
  const practice = createPracticeStore(t, {
    questions: [three, savedAgain, corrected],
    sessions: [practiceSession({ questionsAnswered: 2 })],
    // The first is known by its id, the second only by its content.
    attempts: [answeredAttempt(one), answeredAttempt(two, { questionId: null })],
  });

  assert.deepEqual((await playThrough(practice)).shown, ["Question number 3?"]);
});

test("a pool with filler serves only the good questions and counts only them", async (t) => {
  const [one, two] = numbered(2);
  const practice = createPracticeStore(t, {
    questions: [fillerQuestion(), one, { ...one, _id: "6b0000000000000000888888" }, two],
    questionLimit: 4,
  });
  const first = await practice.open();
  assert.equal(first.data.session.questionLimit, 2);

  const { shown, last } = await playThrough(practice);
  assert.deepEqual(shown, [one.questionText, two.questionText]);
  assert.equal(last.session.questionsAnswered, 2);
});

test("a filler question left open is skipped, not counted, and replaced", async (t) => {
  const filler = fillerQuestion();
  const [good] = numbered(1);
  const session = practiceSession();
  const { open, store } = createPracticeStore(t, {
    questions: [filler, good],
    sessions: [session],
    attempts: [answeredAttempt(filler, { status: "pending", isCorrect: null, session: session._id })],
  });
  const { data } = await open();

  assert.equal(data.question.questionText, good.questionText);
  assert.equal(data.question.attemptNumber, 1);
  assert.equal(data.session.questionsAnswered, 0);
  assert.deepEqual(store.attempts.map((row) => row.status), ["skipped", "pending"]);
});

test("a repeated question left open by the old bug is not shown again", async (t) => {
  const [one, two] = numbered(2);
  const session = practiceSession({ questionsAnswered: 1 });
  const { open } = createPracticeStore(t, {
    questions: [one, two],
    sessions: [session],
    attempts: [answeredAttempt(one), answeredAttempt(one, { status: "pending", session: session._id })],
  });

  assert.equal((await open()).data.question.questionText, two.questionText);
});

test("a pool with only filler says the teacher is updating it and is not completed", async (t) => {
  const warnings = [];
  t.mock.method(logger, "warn", (message, meta) => warnings.push({ message, meta }));
  const { open, store } = createPracticeStore(t, { questions: [fillerQuestion(), fillerQuestion()] });
  const { data } = await open();

  assert.equal(data.status, "practice_updating");
  assert.equal(data.message, "Your teacher is updating this practice.");
  assert.equal(data.question, null);
  assert.equal(store.sessions.length, 0);
  assert.equal(warnings[0].meta.assignmentId, ids.assignment);
});

test("two matching questions with the same text but different pairs are both served", async (t) => {
  const matching = (pairs) => choiceQuestion("Match each word with its meaning.", {
    questionType: "matching",
    options: [],
    matchingPairs: pairs.map(([left, right]) => ({ left, right })),
    correctAnswer: pairs.map((pair) => pair.join("::")).join("|"),
  });
  const practice = createPracticeStore(t, {
    questions: [
      matching([["big", "large"], ["small", "little"]]),
      matching([["fast", "quick"], ["slow", "not quick"]]),
    ],
  });

  const { shown } = await playThrough(practice);
  assert.equal(shown.length, 2);
  assert.notDeepEqual(practice.store.attempts[0].matchingPairs, practice.store.attempts[1].matchingPairs);
});

test("refreshing the page returns the same open question", async (t) => {
  const { open, store } = createPracticeStore(t, { questions: numbered(3) });
  const first = await open();
  const second = await open();

  assert.equal(second.data.question.attemptId, first.data.question.attemptId);
  assert.equal(second.data.session.questionLimit, 3);
  assert.equal(store.attempts.length, 1);
});

test("a formal assessment keeps its order, its repeats and its filler, then finalizes when questions run out", async (t) => {
  const [one, two] = numbered(2);
  const filler = fillerQuestion();
  const assessment = createPracticeStore(t, {
    sessionType: "assessment",
    questionLimit: 10,
    questions: [one, filler, { ...one, _id: "6b0000000000000000777777" }, two],
  });
  const shown = [];
  for (let step = 0; step < 4; step += 1) {
    shown.push((await assessment.open()).data.question.questionText);
    assessment.answer(step !== 1);
  }
  assert.deepEqual(shown, [one, filler, one, two].map((question) => question.questionText));

  const { data } = await assessment.open();
  assert.equal(data.status, "session_complete");
  assert.equal(data.resultsVisible, true);
  assert.equal(assessment.store.attempts.length, 4);
  assert.equal(assessment.store.sessions[0].status, "completed");
  assert.equal(assessment.store.entries[0].status, "released");
  assert.equal(assessment.store.entries[0].totalAnswered, 4);
  assert.equal(assessment.store.entries[0].percentage, 75);
});

test("the student response has no topics, no mistakes and no standard code", async (t) => {
  const { open } = createPracticeStore(t, {
    title: `${STANDARD_CODE}: Joining words`,
    questions: [choiceQuestion("Which word joins the two ideas?", { skill: STANDARD_CODE })],
  });
  const { data } = await open();
  const sent = JSON.stringify(data);

  assert.equal(data.assignment.title, "Joining words");
  for (const hidden of ["recentTopics", "recentMistakes", STANDARD_CODE]) assert.equal(sent.includes(hidden), false, hidden);
});
