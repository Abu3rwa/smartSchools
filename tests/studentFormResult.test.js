import test from "node:test";
import assert from "node:assert/strict";
import Assignment from "../models/Assignment.js";
import Student from "../models/Student.js";
import Grade from "../models/Grade.js";
import GoogleFormSubmission from "../models/GoogleFormSubmission.js";
import GoogleFormGrading from "../models/GoogleFormGrading.js";
import { getMyGoogleFormResult } from "../controllers/assignmentController.js";
import {
  buildStudentFormResult,
  canShowFormAnswerKey,
  googleFormResultState,
} from "../services/assessment/studentFormResult.js";

const NOW = new Date("2026-12-10T12:00:00.000Z");

const assignmentRow = {
  _id: "6af075f7d1712618b41696bd",
  school: "school-1",
  academicYear: "2026-2027",
  class: "class-1",
  scope: "class",
  studentIds: [],
  status: "published",
  dueDate: "2026-12-01T00:00:00.000Z",
  assignmentTypeKey: "quiz",
  metadata: {
    googleForm: {
      formId: "form-1",
      questions: [
        { questionId: "q1", title: "2 + 2?", type: "multiple_choice", points: 2, options: ["3", "4"], correctAnswer: "4" },
        { questionId: "q2", title: "Why?", type: "short_answer", points: 4, modelAnswer: "SECRET MODEL", rubric: "SECRET RUBRIC" },
        { questionId: "q3", title: "Skipped?", type: "true_false", points: 1, correctAnswer: "True" },
      ],
    },
  },
};

const submissionRow = {
  submittedAt: "2026-11-30T10:00:00.000Z",
  answers: [
    { questionId: "q1", question: "2 + 2?", values: ["3"], score: 0, correct: false },
    { questionId: "q2", question: "Why?", values: ["Because it adds up"], score: null, correct: null },
  ],
};

const gradingRow = (status = "approved") => ({
  status,
  questions: [{
    questionId: "q2",
    suggestedScore: 1,
    suggestedFeedback: "SECRET SUGGESTION",
    approvedScore: status === "approved" ? 3 : null,
    approvedFeedback: status === "approved" ? "Good start, name the rule." : "",
  }],
});

const lean = (value) => {
  const proxy = { populate: () => proxy, select: () => proxy, sort: () => proxy, lean: async () => value };
  return proxy;
};

const call = async (t, {
  assignment = assignmentRow,
  student = { _id: "student-1", currentClass: "class-1" },
  submission = submissionRow,
  grading = gradingRow(),
  grade = { _id: "grade-1" },
  query = {},
} = {}) => {
  const filters = [];
  const record = (value) => (filter) => { filters.push(filter); return lean(value); };
  t.mock.method(Assignment, "findOne", record(assignment));
  t.mock.method(Student, "findOne", record(student));
  t.mock.method(GoogleFormSubmission, "findOne", record(submission));
  t.mock.method(GoogleFormGrading, "findOne", record(grading));
  t.mock.method(Grade, "findOne", record(grade));
  const response = { statusCode: 200, body: null };
  await new Promise((resolve, reject) => {
    response.status = (code) => { response.statusCode = code; return response; };
    response.json = (body) => { response.body = body; resolve(); return response; };
    getMyGoogleFormResult(
      { params: { id: assignmentRow._id }, query, schoolId: "school-1", user: { role: "student", _id: "user-1" } },
      response,
      reject,
    );
  });
  return { ...response, filters };
};

test("a graded form returns the student's own marks and approved feedback", async (t) => {
  const { statusCode, body, filters } = await call(t);
  assert.equal(statusCode, 200);
  const [choice, typed, skipped] = body.data.questions;
  assert.deepEqual(
    [choice.studentAnswer, choice.correctAnswer, choice.isCorrect, choice.score, choice.maxScore],
    ["3", "4", false, 0, 2],
  );
  assert.deepEqual([typed.score, typed.maxScore, typed.isCorrect, typed.feedback], [3, 4, false, "Good start, name the rule."]);
  assert.deepEqual([skipped.studentAnswer, skipped.isCorrect], ["", null]);
  assert.equal(body.data.answerKeyHidden, false);
  filters.forEach((filter) => assert.equal(filter.school, "school-1"));
  filters.slice(2).forEach((filter) => assert.equal(filter.student, "student-1"));
});

test("teacher-only material never reaches the student", async (t) => {
  const { body } = await call(t);
  assert.equal(/SECRET|rubric|modelAnswer|suggested/i.test(JSON.stringify(body)), false);
});

test("nothing is returned before the work is graded", async (t) => {
  for (const change of [
    { grading: gradingRow("suggested") },
    { grading: gradingRow("pending") },
    { grading: gradingRow("failed") },
    { grading: gradingRow("stale") },
    { grade: null },
    { submission: null },
  ]) {
    const { statusCode, body } = await call(t, change);
    assert.equal(statusCode, 403);
    assert.equal(body.code, "RESULTS_NOT_RELEASED");
    assert.equal(body.data, undefined);
    t.mock.restoreAll();
  }
});

test("another student's result cannot be asked for", async (t) => {
  assert.equal((await call(t, { query: { studentId: "student-2" } })).statusCode, 403);
  t.mock.restoreAll();
  assert.equal((await call(t, { student: { _id: "student-9", currentClass: "class-9" } })).statusCode, 403);
});

test("drafts and unknown assignments answer 404, other work answers 400", async (t) => {
  assert.equal((await call(t, { assignment: null })).statusCode, 404);
  t.mock.restoreAll();
  assert.equal((await call(t, { assignment: { ...assignmentRow, status: "draft" } })).statusCode, 404);
  t.mock.restoreAll();
  assert.equal((await call(t, { assignment: { ...assignmentRow, metadata: {} } })).statusCode, 400);
});

test("the answer key stays hidden until the due day ends or the work is closed", () => {
  const open = { status: "published", dueDate: "2026-12-10T00:00:00.000Z" };
  assert.equal(canShowFormAnswerKey(open, NOW), false);
  assert.equal(canShowFormAnswerKey(open, new Date("2026-12-11T00:00:00.000Z")), true);
  assert.equal(canShowFormAnswerKey({ ...open, status: "closed" }, NOW), true);
  assert.equal(canShowFormAnswerKey({ status: "published", dueDate: null }, NOW), false);

  const hidden = buildStudentFormResult({ assignment: { ...assignmentRow, ...open }, submission: submissionRow, grading: gradingRow(), now: NOW });
  assert.equal(hidden.answerKeyHidden, true);
  assert.ok(hidden.questions.every((question) => question.correctAnswer === ""));
  assert.equal(hidden.questions[0].isCorrect, false);
});

test("a form without stored questions still lists the submitted answers", () => {
  const result = buildStudentFormResult({ assignment: { status: "closed", metadata: { googleForm: {} } }, submission: submissionRow, now: NOW });
  assert.deepEqual(result.questions.map((question) => question.questionText), ["2 + 2?", "Why?"]);
});

test("result state matches the detail card", () => {
  const submission = {};
  const grade = {};
  assert.equal(googleFormResultState({}), "awaiting_sync");
  assert.equal(googleFormResultState({ submission }), "submitted");
  assert.equal(googleFormResultState({ submission, grade }), "graded");
  assert.equal(googleFormResultState({ submission, grade, grading: { status: "stale" } }), "changed");
  assert.equal(googleFormResultState({ submission, grade, grading: { status: "suggested" } }), "awaiting_review");
});
