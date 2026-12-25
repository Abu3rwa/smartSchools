import test from "node:test";
import assert from "node:assert/strict";
import {
  getAssignmentQuestionPool,
  publishAssignmentQuestionPool,
  updateAssignmentQuestionPool,
} from "../controllers/standardAssignmentController.js";
import PracticeSession from "../models/PracticeSession.js";
import ReviewTask from "../models/ReviewTask.js";
import Standard from "../models/Standard.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import { getStudentReviewQueue } from "../services/reviewSchedulerService.js";
import { choiceQuestion, fillerQuestion, ids, query, STANDARD_CODE } from "./fixtures/practiceStore.js";

const setUp = (t, { sessionType, questions, status = "approved" }) => {
  const pool = {
    _id: "pool", status, currentVersion: 1, questions, editHistory: [], saves: 0,
    save: async () => { pool.saves += 1; },
  };
  const assignment = {
    _id: ids.assignment, isActive: true, standard: ids.standard, class: ids.class, students: [],
    practiceConfig: { sessionType }, questionWorkflow: {}, notifyParents: false, notifyStudents: false,
    save: async () => {},
  };
  t.mock.method(StandardAssignment, "findById", () => query(assignment));
  t.mock.method(StandardQuestionPool, "findOne", () => query(pool));
  t.mock.method(Standard, "findById", () => query({ code: STANDARD_CODE }));
  return pool;
};

const call = (handler, body = {}) => new Promise((resolve, reject) => {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { resolve({ statusCode: this.statusCode, ...payload }); },
  };
  handler({ params: { id: ids.assignment }, body, schoolId: ids.school, user: { _id: "admin", role: "admin" } }, res, reject);
});

test("an assessment with filler is not published, and the teacher sees which questions to replace", async (t) => {
  const pool = setUp(t, {
    sessionType: "assessment",
    questions: [choiceQuestion("One?"), fillerQuestion(), choiceQuestion("Three?"), fillerQuestion()],
  });
  const result = await call(publishAssignmentQuestionPool);

  assert.equal(result.statusCode, 400);
  assert.equal(result.code, "POOL_HAS_FILLER");
  assert.match(result.message, /: 2, 4\.$/);
  assert.deepEqual(result.data.questionProblems.map(({ index }) => index), [1, 3]);
  assert.equal(pool.status, "approved");
  assert.equal(pool.saves, 0);
});

test("a clean assessment, and a practice that skips its filler, are published", async (t) => {
  const clean = setUp(t, { sessionType: "assessment", questions: [choiceQuestion("One?")] });
  assert.equal((await call(publishAssignmentQuestionPool)).success, true);
  assert.equal(clean.status, "published");

  t.mock.restoreAll();
  const practice = setUp(t, { sessionType: "practice", questions: [choiceQuestion("One?"), fillerQuestion()] });
  assert.equal((await call(publishAssignmentQuestionPool)).success, true);
  assert.equal(practice.status, "published");
  assert.deepEqual((await call(getAssignmentQuestionPool)).data.questionProblems.map(({ index }) => index), [1]);
});

test("saving a pool removes exact copies and says so", async (t) => {
  const pool = setUp(t, { sessionType: "practice", questions: [], status: "published" });
  const one = choiceQuestion("One?");
  const two = choiceQuestion("Two?");
  const result = await call(updateAssignmentQuestionPool, { questions: [one, two, { ...one, _id: undefined }] });

  assert.equal(result.success, true);
  assert.match(result.message, /1 repeated question was removed/);
  assert.deepEqual(pool.questions.map((question) => question._id), [one._id, two._id]);
  assert.equal(pool.generatedQuestionCount, 2);
});

test("the review queue leaves out work the student has finished", async (t) => {
  let filter;
  t.mock.method(PracticeSession, "distinct", async (field, where) => {
    assert.equal(field, "assignment");
    assert.deepEqual(where, { student: ids.student, status: "completed" });
    return ["finished"];
  });
  t.mock.method(ReviewTask, "find", (where) => { filter = where; return query([]); });
  await getStudentReviewQueue({ studentId: ids.student });

  assert.deepEqual(filter.assignment, { $nin: ["finished"] });
});
