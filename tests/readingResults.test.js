import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";

import ReadingAnswerDraft from "../models/ReadingAnswerDraft.js";
import ReadingAssignment from "../models/ReadingAssignment.js";
import ReadingCompletion from "../models/ReadingCompletion.js";
import SimplifiedText from "../models/SimplifiedText.js";
import Student from "../models/Student.js";
import StudentReadingProfile from "../models/StudentReadingProfile.js";
import VocabWord from "../models/VocabWord.js";
import WordAudio from "../models/WordAudio.js";
import { getSimplifiedForCurrentStudent, updateProgress } from "../controllers/readingController.js";
import { readingResults } from "../services/readingResults.js";

const schoolId = "507f1f77bcf86cd799439201";
const userId = "507f1f77bcf86cd799439202";
const studentId = "507f1f77bcf86cd799439203";
const assignmentId = "507f1f77bcf86cd799439204";
const textId = "507f1f77bcf86cd799439205";
const checkOne = "507f1f77bcf86cd799439211";
const checkTwo = "507f1f77bcf86cd799439212";
const thinkOne = "507f1f77bcf86cd799439213";
const thinkTwo = "507f1f77bcf86cd799439214";

const check = () => [
  { _id: checkOne, question: "One?", type: "multiple_choice", options: ["A", "B", "C"], correctIndex: 1 },
  { _id: checkTwo, question: "Two?", type: "true_false", options: ["True", "False"], correctIndex: 0 }
];
const think = () => [
  { _id: thinkOne, question: "Why?", type: "short_answer" },
  { _id: thinkTwo, question: "How?", type: "short_answer" }
];
// One right, one wrong, and one Think question left blank.
const completion = (extra = {}) => ({
  completedAt: new Date("2026-12-01T09:00:00.000Z"),
  correctCount: 1,
  totalCount: 2,
  responses: [
    { questionId: checkOne, answer: "1" },
    { questionId: checkTwo, answer: "1" },
    { questionId: thinkOne, answer: "Because." }
  ],
  ...extra
});

test("a finished reading says which of the student's own answers were right", () => {
  assert.deepEqual(readingResults(check(), completion()).questionResults, [
    { questionId: checkOne, isCorrect: true },
    { questionId: checkTwo, isCorrect: false }
  ]);
});

test("nothing is returned before the student submits", () => {
  assert.equal(readingResults(check(), null).questionResults, null);
  assert.equal(readingResults(check(), completion({ completedAt: null })).questionResults, null);
});

test("a blank Think answer does not hide the results or look like a changed reading", () => {
  const result = readingResults([...check(), ...think()], completion({ responses: completion().responses.slice(0, 2) }));
  assert.equal(result.questionResults.length, 2);
  assert.equal(result.questionsUpdated, false);
  assert.deepEqual(result.savedAnswersMatched, { matched: 2, total: 2 });
});

test("results are left out when the teacher changed the questions", () => {
  const added = [...check(), { ...check()[0], _id: "507f1f77bcf86cd799439219" }];
  const newKey = check().map((question) => ({ ...question, correctIndex: 0 }));
  newKey[1].correctIndex = 1;
  newKey[0].correctIndex = 1;
  for (const questions of [added, check().slice(0, 1), newKey]) {
    const result = readingResults(questions, completion());
    assert.equal(result.questionResults, null);
    assert.equal(result.questionsUpdated, true);
  }
});

test("an old completion without saved answers is not called a changed reading", () => {
  const result = readingResults(check(), completion({ responses: [] }));
  assert.equal(result.questionResults, null);
  assert.equal(result.questionsUpdated, false);
});

test("a blank saved answer never counts as the first option", () => {
  const questions = [{ ...check()[0], correctIndex: 0 }];
  const result = readingResults(questions, completion({
    correctCount: 1, totalCount: 1, responses: [{ questionId: checkOne, answer: "" }]
  }));
  assert.equal(result.questionResults, null);
});

const query = (value) => {
  const chain = {
    select: () => chain,
    sort: () => chain,
    populate: () => chain,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  };
  return chain;
};

const reading = () => {
  const doc = {
    _id: textId,
    title: "A story",
    originalText: "A short story.",
    originalComplexity: 5,
    language: "en",
    sections: [],
    simplifiedVersions: [],
    vocabularySubstitutions: [],
    comprehensionQuestions: check(),
    criticalThinkingQuestions: think()
  };
  return { ...doc, toObject: () => ({ ...doc }) };
};

const mockReading = (t, { saved, asked = [] }) => {
  t.mock.method(Student, "findOne", () => query({ _id: studentId }));
  t.mock.method(SimplifiedText, "findOne", () => query(reading()));
  t.mock.method(StudentReadingProfile, "findOne", () => query(null));
  t.mock.method(StudentReadingProfile, "findOneAndUpdate", async () => ({ comprehensionAccuracy: 50 }));
  t.mock.method(ReadingAssignment, "findOne", () => query({ _id: assignmentId, text: textId, isPublished: true }));
  t.mock.method(ReadingCompletion, "findOne", (filter) => {
    asked.push(filter);
    return query(saved);
  });
  t.mock.method(ReadingCompletion, "findOneAndUpdate", async () => null);
  t.mock.method(ReadingAnswerDraft, "findOne", () => query(null));
  t.mock.method(ReadingAnswerDraft, "deleteOne", async () => null);
  t.mock.method(VocabWord, "find", () => query([]));
  t.mock.method(WordAudio, "find", () => query([]));
};

const call = async (controller, request) => {
  const state = { status: 0, body: null, error: null };
  const res = {
    status(code) { state.status = code; return res; },
    json(body) { state.body = body; return res; }
  };
  controller({
    user: { _id: userId, role: "student" },
    schoolId,
    headers: {},
    query: {},
    params: {},
    body: {},
    academicYear: "2026-2027",
    ...request
  }, res, (error) => { state.error = error; });
  for (let turn = 0; turn < 200 && !state.body && !state.error; turn += 1) await tick();
  if (state.error) throw state.error;
  return state;
};

const openReading = () => call(getSimplifiedForCurrentStudent, { params: { textId }, query: { assignmentId } });

test("opening a finished reading sends the results and never the right answer", async (t) => {
  const asked = [];
  mockReading(t, { saved: completion(), asked });
  const { status, body } = await openReading();
  assert.equal(status, 200);
  assert.deepEqual(body.data.questionResults.map(({ isCorrect }) => isCorrect), [true, false]);
  assert.equal(body.data.questionsUpdated, false);
  assert.doesNotMatch(JSON.stringify(body), /correctIndex/);
  // Only the signed-in student's own completion is ever read.
  assert.ok(asked.length > 0);
  asked.forEach((filter) => {
    assert.equal(String(filter.student), studentId);
    assert.equal(String(filter.school), schoolId);
  });
});

test("opening a reading that is not handed in sends no results", async (t) => {
  mockReading(t, { saved: null });
  const { body } = await openReading();
  assert.equal("questionResults" in body.data, false);
  assert.equal(body.data.completed, false);
  assert.doesNotMatch(JSON.stringify(body), /correctIndex|isCorrect/);
});

test("handing in the answers returns the results and never the right answer", async (t) => {
  mockReading(t, { saved: null });
  const { status, body } = await call(updateProgress, {
    body: { textId, assignmentId, answers: { [checkOne]: "1", [checkTwo]: "1" }, shortAnswers: {} }
  });
  assert.equal(status, 200);
  assert.deepEqual(body.data.score, { correctCount: 1, totalCount: 2 });
  assert.deepEqual(body.data.questionResults, [
    { questionId: checkOne, isCorrect: true },
    { questionId: checkTwo, isCorrect: false }
  ]);
  assert.doesNotMatch(JSON.stringify(body), /correctIndex/);
});
