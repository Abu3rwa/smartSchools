import test from "node:test";
import assert from "node:assert/strict";
import PracticeAttempt from "../models/PracticeAttempt.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import Grade from "../models/Grade.js";
import GradebookConfig from "../models/GradebookConfig.js";
import {
  approveInAppQuizReview,
  approveSuggestedInAppQuizReviews,
  getInAppQuizReviews,
  gradeAllInAppQuizReviews,
  overrideAttemptGrading,
} from "../controllers/standardsPracticeController.js";

const studentId = "507f1f77bcf86cd799439021";
const assignmentId = "507f1f77bcf86cd799439041";
const standardId = "507f1f77bcf86cd799439031";
const sessionId = "507f1f77bcf86cd799439071";
const entryId = "507f1f77bcf86cd799439091";
const attemptId = "507f1f77bcf86cd799439051";

const leanChain = (value) => {
  const proxy = {
    select: () => proxy,
    sort: () => proxy,
    limit: () => proxy,
    populate: () => proxy,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return proxy;
};

// Two answered rows (one flipped correct by a teacher override) plus one row
// still waiting on review: the recount must keep the review row out of the
// score but surface it as pendingReviewCount.
const attemptRows = [
  { status: "answered", isCorrect: true, teacherOverride: null },
  { status: "answered", isCorrect: false, teacherOverride: { isCorrect: true } },
  { status: "pending_review", isCorrect: null, teacherOverride: null },
];

const invoke = async (t, { entrySession = sessionId, rows = attemptRows, maxMarks = 10 } = {}) => {
  const captures = { countFilter: null, updates: [] };
  const attempt = {
    _id: attemptId,
    student: studentId,
    assignment: assignmentId,
    standard: standardId,
    status: "pending_review",
    isCorrect: null,
    teacherOverride: null,
    save: async () => {},
  };

  t.mock.method(PracticeAttempt, "findOne", () => leanChain(attempt));
  t.mock.method(StandardAssignment, "findById", () =>
    leanChain({
      _id: assignmentId,
      class: "class-1",
      subject: "subject-1",
      standard: standardId,
      academicYear: "2026/2027",
      assessmentConfig: { maxMarks },
    }),
  );
  t.mock.method(StandardsGradebookEntry, "findOne", () =>
    leanChain({
      _id: entryId,
      maxScore: 10,
      manualScore: null,
      isManualEntry: false,
      session: entrySession,
    }),
  );
  t.mock.method(PracticeAttempt, "find", (filter) => {
    captures.countFilter = filter;
    return leanChain(rows);
  });
  t.mock.method(StandardsGradebookEntry, "findByIdAndUpdate", async (id, update) => {
    captures.updates.push({ id, update });
    return {};
  });
  t.mock.method(PracticeAttempt, "calculateMastery", async () => ({
    isMastered: false,
    totalAttempts: 2,
    correctCount: 2,
    percentage: 100,
  }));

  const response = { statusCode: 200, body: null };
  let resolveResponse;
  let rejectResponse;
  const responseDone = new Promise((resolve, reject) => {
    resolveResponse = resolve;
    rejectResponse = reject;
  });
  response.status = function setStatus(code) {
    this.statusCode = code;
    return this;
  };
  response.json = function sendJson(payload) {
    this.body = payload;
    resolveResponse();
    return this;
  };
  overrideAttemptGrading(
    {
      params: { attemptId },
      body: { isCorrect: true, reason: "Accepted meaning" },
      schoolId: "school-1",
      user: { _id: "user-1", role: "admin" },
    },
    response,
    (error) => rejectResponse(error),
  );
  await responseDone;
  return { response, captures, attempt };
};

test("a review override recounts with the recorded session scope and teacher overrides", async (t) => {
  const { response, captures } = await invoke(t);

  assert.equal(response.statusCode, 200);
  assert.equal(captures.countFilter.session, sessionId);
  assert.deepEqual(captures.countFilter.status, {
    $in: ["answered", "pending_review"],
  });
  assert.equal(captures.updates.length, 1);
  assert.equal(captures.updates[0].id, entryId);
  const set = captures.updates[0].update.$set;
  assert.equal(set.totalAnswered, 2);
  assert.equal(set.correctCount, 2);
  assert.equal(set["metadata.pendingReviewCount"], 1);
  assert.equal(set.percentage, 100);
  assert.equal(set.effectiveScore, 4);
});

test("an entry without a recorded session recounts across the whole assignment", async (t) => {
  const { response, captures } = await invoke(t, { entrySession: null });

  assert.equal(response.statusCode, 200);
  assert.equal(captures.countFilter.session, undefined);
  assert.equal(captures.updates[0].update.$set.totalAnswered, 2);
});

test('approved rubric partial credit counts as earned points instead of binary correctness', async (t) => {
  const rows = [
    { status: "answered", isCorrect: true, teacherOverride: null, gradingMode: "exact_match" },
    {
      status: "answered",
      isCorrect: false,
      teacherOverride: null,
      gradingMode: "rubric",
      rubricReview: { approvedScore: 0.5 },
    },
    { status: "pending_review", isCorrect: null, teacherOverride: null, gradingMode: "rubric" },
  ];
  const { response, captures } = await invoke(t, { rows });

  assert.equal(response.statusCode, 200);
  const set = captures.updates[0].update.$set;
  assert.equal(set.totalAnswered, 2);
  assert.equal(set.correctCount, 1);
  assert.equal(set["metadata.pendingReviewCount"], 1);
  assert.equal(set.percentage, 75);
  assert.equal(set.score, 7.5);
  assert.equal(set.effectiveScore, 3);
});

test("approving the last rubric answer releases and syncs an immediate general test", async (t) => {
  const attempt = {
    _id: attemptId,
    student: studentId,
    assignment: assignmentId,
    gradingMode: "rubric",
    questionText: "Explain diffusion.",
    status: "answered",
    isCorrect: false,
    score: 0.5,
    rubricReview: { approvedScore: 0.5 },
    save: async () => {},
  };
  const entry = {
    _id: entryId,
    student: studentId,
    status: "submitted",
    score: 5,
    maxScore: 10,
    submittedAt: new Date("2026-11-21T09:00:00Z"),
    metadata: { pendingReviewCount: 0 },
  };
  t.mock.method(StandardAssignment, "findById", () => leanChain({
    _id: assignmentId,
    class: { _id: "class-1", academicYear: "2026-2027" },
    subject: "subject-1",
    standard: standardId,
    academicYear: "2026-2027",
    gradebookCategory: "homework",
    practiceConfig: { sessionType: "assessment" },
    assessmentConfig: { maxMarks: 10, resultsVisibility: "immediate" },
  }));
  t.mock.method(PracticeAttempt, "find", () => leanChain([attempt]));
  t.mock.method(StandardsGradebookEntry, "findOne", () => leanChain({
    _id: entryId,
    maxScore: 10,
    manualScore: null,
    isManualEntry: false,
    session: null,
  }));
  let updateCount = 0;
  t.mock.method(StandardsGradebookEntry, "findByIdAndUpdate", async () => {
    updateCount += 1;
    return updateCount === 1 ? entry : { ...entry, status: "released", releasedAt: entry.submittedAt };
  });
  t.mock.method(Grade, "findOne", () => leanChain(null));
  t.mock.method(GradebookConfig, "findOne", () => leanChain(null));
  let savedGrade = null;
  t.mock.method(Grade.prototype, "save", async function save() {
    savedGrade = this;
    return this;
  });

  const response = { statusCode: 200, body: null };
  let resolveResponse;
  const responseDone = new Promise((resolve) => { resolveResponse = resolve; });
  response.status = function setStatus(code) { this.statusCode = code; return this; };
  response.json = function sendJson(payload) { this.body = payload; resolveResponse(); return this; };
  approveInAppQuizReview({
    params: { assignmentId },
    body: { studentId, questions: [{ attemptId, score: 0.5, feedback: "Partial." }] },
    schoolId: "school-1",
    academicYear: "2026-2027",
    user: { _id: "user-1", role: "admin" },
  }, response, (error) => { throw error; });
  await responseDone;

  assert.equal(response.statusCode, 200, JSON.stringify(response.body));
  assert.equal(response.body.success, true);
  assert.equal(updateCount, 2);
  assert.ok(savedGrade);
  assert.equal(savedGrade.marks, 5);
  assert.equal(savedGrade.category, "homework");
  assert.equal(savedGrade.gradingSource, "standard_test");
});

test("another school's quiz is a 404 on every review endpoint, before any attempt is read", async (t) => {
  t.mock.method(StandardAssignment, "findById", () => leanChain({
    _id: assignmentId,
    school: "other-school",
    class: { _id: "class-1", academicYear: "2026-2027" },
    subject: "subject-1",
    standard: standardId,
    practiceConfig: { sessionType: "assessment" },
  }));
  let attemptReads = 0;
  t.mock.method(PracticeAttempt, "find", () => { attemptReads += 1; return leanChain([]); });

  for (const handler of [getInAppQuizReviews, gradeAllInAppQuizReviews, approveSuggestedInAppQuizReviews]) {
    const response = { statusCode: 200, body: null };
    let done;
    const finished = new Promise((resolve) => { done = resolve; });
    response.status = function setStatus(code) { this.statusCode = code; return this; };
    response.json = function sendJson(payload) { this.body = payload; done(); return this; };
    handler({
      params: { assignmentId },
      query: {},
      body: {},
      schoolId: "school-1",
      academicYear: "2026-2027",
      user: { _id: "user-1", role: "admin" },
    }, response, (error) => { throw error; });
    await finished;
    assert.equal(response.statusCode, 404);
    assert.equal(response.body.success, false);
  }
  assert.equal(attemptReads, 0);
});