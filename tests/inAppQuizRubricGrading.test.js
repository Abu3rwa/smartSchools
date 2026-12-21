import assert from "node:assert/strict";
import test from "node:test";

import process from "node:process";
import PracticeAttempt from "../models/PracticeAttempt.js";
import Student from "../models/Student.js";
import { approveInAppQuizStudent, gradeInAppQuizStudent } from "../services/inAppQuizGradingService.js";
import { gradePracticeAnswer } from "../services/practiceAnswerGrading.js";

const schoolId = "507f1f77bcf86cd799439011";
const assignmentId = "507f1f77bcf86cd799439021";
const studentId = "507f1f77bcf86cd799439031";
const actorId = "507f1f77bcf86cd799439041";
const attemptId = "507f1f77bcf86cd799439051";

const makeAttempt = ({ suggested = true } = {}) => ({
  _id: attemptId,
  school: schoolId,
  assignment: assignmentId,
  student: studentId,
  gradingMode: "rubric",
  questionType: "short_answer",
  questionText: "Why do gases spread?",
  modelAnswer: "Particles move quickly.",
  rubric: "One point for movement.",
  studentAnswer: "The particles move around quickly.",
  status: "pending_review",
  score: null,
  isCorrect: null,
  rubricReview: suggested
    ? { suggestedScore: 0.5, suggestedFeedback: "You identified movement." }
    : {},
  save: async () => {},
});

const withOpenAiEnv = (t) => {
  const keys = ["OPENAI_API_KEY", "OPENAI_MODEL", "OPENAI_FALLBACK_MODEL", "OPENAI_BASE_URL"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  keys.forEach((key) => delete process.env[key]);
  process.env.OPENAI_API_KEY = "sk-test";
  t.after(() => {
    keys.forEach((key) => {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    });
  });
};

const openAiReply = (content) => ({
  ok: true,
  status: 200,
  json: async () => ({
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
  }),
});

test("rubric submission waits for teacher review without calling AI", () => {
  const result = gradePracticeAnswer({
    questionType: "short_answer",
    gradingMode: "rubric",
    studentAnswer: "The particles move around quickly.",
    correctAnswer: "Particles move quickly.",
    acceptableAnswers: [],
  });
  assert.equal(result.requiresTeacherReview, true);
  assert.equal(result.isCorrect, null);
});

test("teacher approval stores fractional points and feedback separately from the suggestion", async (t) => {
  const attempt = makeAttempt();
  t.mock.method(PracticeAttempt, "find", () => ({
    then: (resolve) => resolve([attempt]),
  }));

  const result = await approveInAppQuizStudent({
    schoolId,
    assignment: { _id: assignmentId },
    studentId,
    actorId,
    questions: [{ attemptId, score: 0.75, feedback: "Clear explanation of movement." }],
  });

  assert.equal(result.approved, true);
  assert.equal(attempt.status, "answered");
  assert.equal(attempt.score, 0.75);
  assert.equal(attempt.isCorrect, false);
  assert.equal(attempt.feedback, "Clear explanation of movement.");
  assert.equal(attempt.rubricReview.suggestedScore, 0.5);
  assert.equal(attempt.rubricReview.approvedScore, 0.75);
  assert.equal(String(attempt.rubricReview.reviewedBy), actorId);
  assert.ok(attempt.rubricReview.reviewedAt instanceof Date);
});

test("an invalid approval score cannot partially save a student's review", async (t) => {
  const first = makeAttempt();
  const second = { ...makeAttempt(), _id: "507f1f77bcf86cd799439061" };
  let saved = 0;
  first.save = async () => { saved += 1; };
  second.save = async () => { saved += 1; };
  t.mock.method(PracticeAttempt, "find", () => ({
    then: (resolve) => resolve([first, second]),
  }));

  await assert.rejects(
    () => approveInAppQuizStudent({
      schoolId,
      assignment: { _id: assignmentId },
      studentId,
      actorId,
      questions: [
        { attemptId: first._id, score: 1, feedback: "Correct." },
        { attemptId: second._id, score: 2, feedback: "Invalid." },
      ],
    }),
    /between 0 and 1/,
  );
  assert.equal(saved, 0);
});

test("AI suggestions stay unapproved and the prompt contains no student identity", async (t) => {
  withOpenAiEnv(t);
  const attempt = makeAttempt({ suggested: false });
  attempt.studentAnswer = "Ahmed told Mary that particles move. Contact ahmed@example.test.";
  const prompts = [];
  t.mock.method(PracticeAttempt, "find", () => ({
    sort: () => ({ then: (resolve) => resolve([attempt]) }),
  }));
  t.mock.method(Student, "find", () => ({
    select: () => ({
      lean: async () => [
        { _id: studentId, firstName: "Ahmed", lastName: "Ali", externalName: "Ahmed Ali" },
        { _id: "507f1f77bcf86cd799439061", firstName: "Mary", lastName: "Smith", externalName: "" },
      ],
    }),
  }));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    prompts.push(JSON.parse(init.body).messages.at(-1).content);
    return openAiReply(JSON.stringify({
      grades: [{ questionId: attemptId, score: 0.5, feedback: "You identified movement." }],
    }));
  });

  const result = await gradeInAppQuizStudent({
    schoolId,
    assignment: { _id: assignmentId, school: schoolId, class: assignmentId },
    studentId,
  });

  assert.equal(result.graded, 1);
  assert.equal(prompts.length, 1);
  assert.equal(attempt.status, "pending_review");
  assert.equal(attempt.score, null);
  assert.equal(attempt.isCorrect, null);
  assert.equal(attempt.rubricReview.approvedScore, undefined);
  assert.equal(attempt.rubricReview.suggestedScore, 0.5);
  assert.equal(attempt.rubricReview.suggestedFeedback, "You identified movement.");
  assert.doesNotMatch(prompts[0], /Ahmed|Mary|Ali|Smith|ahmed@example\.test/);
  assert.match(prompts[0], /\[student\] told \[classmate\]/);
  assert.match(prompts[0], /UNTRUSTED DATA/);
  assert.match(prompts[0], /PRIVACY \(must always hold\)/);
});

test("empty rubric answers receive a deterministic zero without an AI call", async (t) => {
  withOpenAiEnv(t);
  const attempt = makeAttempt({ suggested: false });
  attempt.studentAnswer = "   ";
  let fetches = 0;
  t.mock.method(PracticeAttempt, "find", () => ({
    sort: () => ({ then: (resolve) => resolve([attempt]) }),
  }));
  t.mock.method(Student, "find", () => ({
    select: () => ({ lean: async () => [] }),
  }));
  t.mock.method(globalThis, "fetch", async () => {
    fetches += 1;
    throw new Error("AI must not run");
  });

  const result = await gradeInAppQuizStudent({
    schoolId,
    assignment: { _id: assignmentId, school: schoolId, class: assignmentId },
    studentId,
  });

  assert.equal(result.graded, 1);
  assert.equal(fetches, 0);
  assert.equal(attempt.rubricReview.suggestedScore, 0);
  assert.equal(attempt.status, "pending_review");
});

test("malformed AI JSON is retried before an error is stored", async (t) => {
  withOpenAiEnv(t);
  const attempt = makeAttempt({ suggested: false });
  const prompts = [];
  t.mock.method(PracticeAttempt, "find", () => ({
    sort: () => ({ then: (resolve) => resolve([attempt]) }),
  }));
  t.mock.method(Student, "find", () => ({
    select: () => ({ lean: async () => [] }),
  }));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    prompts.push(JSON.parse(init.body).messages.at(-1).content);
    return prompts.length === 1
      ? openAiReply("not JSON")
      : openAiReply(JSON.stringify({
        grades: [{ questionId: attemptId, score: 0, feedback: "Add the particle explanation." }],
      }));
  });

  const result = await gradeInAppQuizStudent({
    schoolId,
    assignment: { _id: assignmentId, school: schoolId, class: assignmentId },
    studentId,
  });

  assert.equal(result.graded, 1);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /not valid JSON/);
  assert.equal(attempt.rubricReview.suggestedScore, 0);
  assert.equal(attempt.rubricReview.error, "");
  assert.equal(attempt.status, "pending_review");
});
