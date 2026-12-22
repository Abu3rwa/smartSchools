import test from "node:test";
import assert from "node:assert/strict";
import Assignment from "../models/Assignment.js";
import Student from "../models/Student.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import PracticeAttempt from "../models/PracticeAttempt.js";
import Teacher from "../models/Teacher.js";
import GoogleFormSubmission from "../models/GoogleFormSubmission.js";
import GoogleFormGrading from "../models/GoogleFormGrading.js";
import { getAssignmentQuizResults } from "../controllers/assignmentController.js";
import { buildQuizResults } from "../services/quizResultsPresenter.js";

const invoke = (req) => new Promise((resolve, reject) => {
  const response = { statusCode: 200, body: null };
  response.status = (code) => {
    response.statusCode = code;
    return response;
  };
  response.json = (body) => {
    response.body = body;
    resolve(response);
    return response;
  };
  getAssignmentQuizResults(req, response, reject);
});

const quizQuestions = [
  { questionText: "What is 2 + 2?", questionType: "short_answer" },
  { questionText: "What is 3 + 3?", questionType: "multiple_choice" },
];

const inAppPayload = (overrides = {}) => ({
  kind: "in_app_quiz",
  students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
  questions: quizQuestions,
  perStudentAnswers: new Map([["student-1", [
    {
      questionId: "pool-1",
      questionText: "What is 2 + 2?",
      questionType: "short_answer",
      studentAnswer: "4",
      status: "answered",
      isCorrect: true,
      teacherOverride: { isCorrect: false },
    },
    {
      questionId: "pool-2",
      questionText: "What is 3 + 3?",
      questionType: "multiple_choice",
      studentAnswer: "6",
      status: "pending_review",
      isCorrect: null,
    },
  ]]]),
  perStudentResult: new Map([["student-1", {
    status: "submitted",
    score: 0,
    maxScore: 2,
    metadata: { pendingReviewCount: 1 },
  }]]),
  ...overrides,
});

test("presenter: teacher override false wins over an automatic correct answer", () => {
  const result = buildQuizResults(inAppPayload());
  assert.equal(result.students[0].answers[0].result, "wrong");
});

test("presenter: pending review answers and entries are marked for review", () => {
  const result = buildQuizResults(inAppPayload());
  assert.equal(result.students[0].answers[1].result, "pending");
  assert.equal(result.students[0].status, "needs_review");
});

test("presenter: a student without attempts is not started and unanswered", () => {
  const result = buildQuizResults(inAppPayload({
    perStudentAnswers: new Map(),
    perStudentResult: new Map(),
  }));
  assert.equal(result.students[0].status, "not_started");
  assert.equal(result.students[0].score, null);
  assert.deepEqual(result.students[0].answers.map((answer) => answer.result), [
    "unanswered",
    "unanswered",
  ]);
});

test("presenter: attempts remain visible before a gradebook entry exists", () => {
  const result = buildQuizResults(inAppPayload({
    perStudentResult: new Map(),
  }));
  assert.equal(result.students[0].status, "not_started");
  assert.equal(result.students[0].score, null);
  assert.equal(result.maxScore, 2);
  assert.deepEqual(result.students[0].answers.map((answer) => answer.result), [
    "wrong",
    "pending",
  ]);
});

test("presenter: a Google Form student without a submission is not started", () => {
  const result = buildQuizResults({
    kind: "google_form",
    students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
    questions: [{ questionId: "q1", title: "Capital", type: "multiple_choice", points: 1 }],
    perStudentResult: new Map(),
  });
  assert.equal(result.students[0].status, "not_started");
  assert.equal(result.students[0].score, null);
  assert.equal(result.students[0].maxScore, null);
  assert.equal(result.students[0].answers[0].result, "unanswered");
});

test("presenter: Google Form answers without correctness data stay pending", () => {
  const result = buildQuizResults({
    kind: "google_form",
    students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
    questions: [{ questionId: "q1", title: "Explain", type: "short_answer", points: 1 }],
    perStudentResult: new Map([["student-1", {
      status: "submitted",
      score: null,
      totalScore: null,
      totalMax: 1,
      shortAnswerMax: 1,
      shortAnswerScore: null,
      answers: [{ questionId: "q1", values: ["Because"], correct: null, score: null }],
    }]]),
  });
  assert.equal(result.students[0].answers[0].result, "pending");
  assert.equal(result.students[0].status, "needs_review");
});

test("presenter: unapproved Google short answers stay pending despite stored flags", () => {
  const result = buildQuizResults({
    kind: "google_form",
    students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
    questions: [{ questionId: "q1", title: "Explain", type: "short_answer", points: 1 }],
    perStudentResult: new Map([["student-1", {
      status: "submitted",
      totalScore: null,
      totalMax: 1,
      shortAnswerMax: 1,
      shortAnswerScore: null,
      answers: [{ questionId: "q1", values: ["Because"], correct: true, score: 1 }],
    }]]),
  });
  assert.equal(result.students[0].answers[0].result, "pending");
  assert.equal(result.students[0].status, "needs_review");
});

test("presenter: Google Form stored correct answers use case-insensitive comparison", () => {
  const result = buildQuizResults({
    kind: "google_form",
    students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
    questions: [{ questionId: "q1", title: "Capital", type: "short_answer", points: 1, correctAnswer: "Tripoli" }],
    perStudentResult: new Map([["student-1", {
      status: "submitted",
      totalScore: 0,
      totalMax: 1,
      answers: [{ questionId: "q1", values: ["  tripoli "], correct: null, score: null }],
    }]]),
  });
  assert.equal(result.students[0].answers[0].result, "pending");
  assert.equal(result.students[0].status, "needs_review");
});

test("presenter: Google Form multi-select correct answers compare as sets", () => {
  const question = {
    questionId: "q1",
    title: "Mammals",
    type: "multiple_select",
    points: 2,
    correctAnswer: ["Whale", "Dolphin"],
  };
  const build = (values) => buildQuizResults({
    kind: "google_form",
    students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
    questions: [question],
    perStudentResult: new Map([["student-1", {
      status: "submitted",
      totalScore: 2,
      totalMax: 2,
      answers: [{ questionId: "q1", values, correct: null, score: null }],
    }]]),
  });
  const correctResult = build([" dolphin ", "WHALE"]);
  assert.equal(correctResult.students[0].answers[0].result, "correct");
  assert.deepEqual(Object.keys(correctResult.questions[0]), ["key", "index", "text", "type"]);
  assert.equal(build(["Whale"]).students[0].answers[0].result, "wrong");
});

test("presenter: stored question ids match before text and attempt order", () => {
  const result = buildQuizResults({
    kind: "in_app_quiz",
    students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
    questions: [
      { questionId: "q1", questionText: "Authored first", questionType: "short_answer" },
      { questionId: "q2", questionText: "Authored second", questionType: "short_answer" },
    ],
    perStudentAnswers: new Map([["student-1", [
      { questionId: "q2", questionText: "Pool alias two", questionType: "short_answer", studentAnswer: "second", status: "answered", isCorrect: true },
      { questionId: "q1", questionText: "Pool alias one", questionType: "short_answer", studentAnswer: "first", status: "answered", isCorrect: false },
    ]]]),
    perStudentResult: new Map([["student-1", { status: "submitted", score: 1, maxScore: 2 }]]),
  });
  assert.deepEqual(result.students[0].answers.map((answer) => answer.answerText), ["first", "second"]);
});

test("presenter: unmatched in-app attempts retain their quiz order", () => {
  const result = buildQuizResults(inAppPayload({
    perStudentAnswers: new Map([["student-1", [
      { questionText: "Pool wording one", questionType: "short_answer", studentAnswer: "first", status: "answered", isCorrect: true },
      { questionText: "Pool wording two", questionType: "multiple_choice", studentAnswer: "second", status: "answered", isCorrect: false },
    ]]]),
  }));
  assert.deepEqual(result.students[0].answers.map((answer) => answer.answerText), ["first", "second"]);
});

test("presenter: question summary counts and percentages include an unmarked null", () => {
  const result = buildQuizResults(inAppPayload({
    students: [
      { _id: "student-1", firstName: "A", lastName: "Student" },
      { _id: "student-2", firstName: "B", lastName: "Student" },
    ],
    perStudentAnswers: new Map([
      ["student-1", [{ questionText: "What is 2 + 2?", questionType: "short_answer", status: "answered", isCorrect: true, studentAnswer: "4" }]],
      ["student-2", [{ questionText: "What is 2 + 2?", questionType: "short_answer", status: "answered", isCorrect: false, studentAnswer: "5" }]],
    ]),
    perStudentResult: new Map([
      ["student-1", { status: "submitted", score: 1, maxScore: 2 }],
      ["student-2", { status: "submitted", score: 0, maxScore: 2 }],
    ]),
  }));
  assert.deepEqual(result.questionSummary[0], {
    questionKey: "question-1",
    correct: 1,
    wrong: 1,
    pending: 0,
    unanswered: 0,
    percentCorrect: 50,
  });
  assert.equal(result.questionSummary[1].percentCorrect, null);
});

const mockAssignmentLookup = (t, assignment) => {
  t.mock.method(Assignment, "findOne", () => ({ lean: async () => assignment }));
  t.mock.method(Student, "find", () => ({
    select() { return this; },
    lean: async () => [],
  }));
};

test("endpoint: an assignment from another school returns 404", async (t) => {
  mockAssignmentLookup(t, null);
  const response = await invoke({
    schoolId: "school-1",
    user: { role: "admin", _id: "admin-1" },
    params: { id: "assignment-1" },
  });
  assert.equal(response.statusCode, 404);
});

test("endpoint: a teacher without access returns 403", async (t) => {
  mockAssignmentLookup(t, { _id: "assignment-1", school: "school-1" });
  t.mock.method(Teacher, "findOne", async () => null);
  const response = await invoke({
    schoolId: "school-1",
    user: { role: "teacher", _id: "teacher-1" },
    params: { id: "assignment-1" },
  });
  assert.equal(response.statusCode, 403, JSON.stringify(response.body));
});

test("endpoint: an assignment without a quiz returns 400", async (t) => {
  mockAssignmentLookup(t, { _id: "assignment-1", school: "school-1", metadata: {} });
  const response = await invoke({
    schoolId: "school-1",
    user: { role: "admin", _id: "admin-1" },
    params: { id: "assignment-1" },
  });
  assert.equal(response.statusCode, 400);
  assert.equal(response.body.message, "This assignment has no quiz results.");
});

test("endpoint: Google Form results come from stored submissions and grading", async (t) => {
  mockAssignmentLookup(t, {
    _id: "assignment-1",
    school: "school-1",
    metadata: {
      googleForm: {
        formId: "form-1",
        questions: [
          { questionId: "q1", title: "Capital", type: "multiple_choice", points: 2 },
          { questionId: "q2", title: "Explain", type: "short_answer", points: 1 },
        ],
      },
    },
  });
  t.mock.method(Student, "find", () => ({
    select() { return this; },
    lean: async () => [{ _id: "student-1", firstName: "A", lastName: "Student" }],
  }));
  t.mock.method(GoogleFormSubmission, "find", () => ({
    populate() { return this; },
    sort() { return this; },
    lean: async () => [{
      student: { _id: "student-1", firstName: "A", lastName: "Student" },
      score: 2,
      possibleScore: 2,
      answers: [
        { questionId: "q1", values: ["Tripoli"], correct: true, score: 2 },
        { questionId: "q2", values: ["Because"], correct: null, score: null },
      ],
    }],
  }));
  t.mock.method(GoogleFormGrading, "find", () => ({
    select() { return this; },
    lean: async () => [],
  }));
  const response = await invoke({
    schoolId: "school-1",
    user: { role: "admin", _id: "admin-1" },
    params: { id: "assignment-1" },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.kind, "google_form");
  assert.equal(response.body.data.maxScore, 3);
  assert.equal(response.body.data.students[0].status, "needs_review");
  assert.equal(response.body.data.students[0].score, null);
  assert.deepEqual(response.body.data.students[0].answers.map((answer) => answer.result), ["correct", "pending"]);
});

test("endpoint: in-app attempts outside the gradebook entry session are excluded", async (t) => {
  mockAssignmentLookup(t, {
    _id: "assignment-1",
    school: "school-1",
    metadata: { inAppQuiz: { standardAssignmentId: "quiz-1", questions: quizQuestions } },
  });
  t.mock.method(Student, "find", () => ({
    select() { return this; },
    lean: async () => [{ _id: "student-1", firstName: "A", lastName: "Student" }],
  }));
  t.mock.method(StandardsGradebookEntry, "find", () => ({
    select() { return this; },
    lean: async () => [{
      student: "student-1",
      session: "session-2",
      status: "submitted",
      score: 1,
      maxScore: 2,
      metadata: {},
    }],
  }));
  t.mock.method(PracticeAttempt, "find", () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [
      { student: "student-1", session: "session-1", questionText: quizQuestions[0].questionText, questionType: "short_answer", studentAnswer: "old", status: "answered", isCorrect: true },
      { student: "student-1", session: "session-2", questionText: quizQuestions[0].questionText, questionType: "short_answer", studentAnswer: "new", status: "answered", isCorrect: true },
    ],
  }));
  const response = await invoke({
    schoolId: "school-1",
    user: { role: "admin", _id: "admin-1" },
    params: { id: "assignment-1" },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.students[0].answers[0].answerText, "new");
});

test("presenter: approved partial marks read as partly correct for both sources", () => {
  const inApp = buildQuizResults(inAppPayload({
    perStudentAnswers: new Map([["student-1", [{
      questionId: "pool-1",
      questionText: "What is 2 + 2?",
      questionType: "short_answer",
      studentAnswer: "about 4",
      status: "answered",
      gradingMode: "rubric",
      isCorrect: false,
      rubricReview: { approvedScore: 0.5 },
    }]]]),
  }));
  assert.equal(inApp.students[0].answers[0].result, "partial");
  assert.equal(inApp.questionSummary[0].percentCorrect, 0);

  const google = buildQuizResults({
    kind: "google_form",
    students: [{ _id: "student-1", firstName: "A", lastName: "Student" }],
    questions: [{ questionId: "q1", title: "Explain", type: "short_answer", points: 4 }],
    perStudentResult: new Map([["student-1", {
      status: "submitted",
      answers: [{ questionId: "q1", values: ["Because"] }],
      grading: { questions: [{ questionId: "q1", approvedScore: 3 }] },
    }]]),
  });
  assert.equal(google.students[0].answers[0].result, "partial");
});
