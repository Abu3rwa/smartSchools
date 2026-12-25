import test from "node:test";
import assert from "node:assert/strict";
import PracticeAttempt from "../models/PracticeAttempt.js";
import PracticeSession from "../models/PracticeSession.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import Student from "../models/Student.js";
import { generateQuestion } from "../controllers/standardsPracticeController.js";

const studentId = "507f1f77bcf86cd799439021";
const assignmentId = "507f1f77bcf86cd799439041";
const standardId = "507f1f77bcf86cd799439031";
const classId = "507f1f77bcf86cd799439061";
const sessionId = "507f1f77bcf86cd799439071";
const pendingAttemptId = "507f1f77bcf86cd799439051";
const practiceId = "507f1f77bcf86cd799439092";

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

const buildPendingAttempt = () => ({
  _id: pendingAttemptId,
  instruction: "Choose the best answer.",
  questionText: "The question already served",
  questionType: "multiple_choice",
  options: [
    { label: "A", text: "One" },
    { label: "B", text: "Two" },
  ],
  difficulty: "medium",
  grammarLevel: null,
  skill: "Reading",
  subskill: "Details",
  attemptNumber: 3,
  passageSnapshot: null,
  toObject() {
    return { ...this };
  },
});

const answeredAttempt = (questionText) => ({
  questionId: null,
  questionText,
  questionType: "multiple_choice",
  options: [
    { label: "A", text: "First" },
    { label: "B", text: "Second" },
  ],
  status: "answered",
  isCorrect: true,
});

const poolQuestion = (text, correctLabel) => ({
  instruction: "Choose the best answer.",
  questionText: text,
  questionType: "multiple_choice",
  options: [
    { label: "A", text: "First" },
    { label: "B", text: "Second" },
  ],
  correctAnswer: correctLabel,
  explanation: "Because.",
  difficulty: "medium",
  skill: "Reading",
  subskill: "Details",
  gradingMode: "exact",
});

const invoke = async (
  t,
  {
    sessionType = "practice",
    pendingAttempt = null,
    pool = null,
    consumed = [],
    supportLink = null,
    practiceSessions = [],
  } = {},
) => {
  const captures = { findOneFilter: null, consumedFilter: null, creates: [] };

  t.mock.method(Student, "findOne", () =>
    leanChain({ _id: studentId, firstName: "Areen", currentClass: classId }),
  );
  t.mock.method(StandardAssignment, "findById", () =>
    leanChain({
      _id: assignmentId,
      isActive: true,
      instructions: null,
      students: [],
      class: { _id: classId, academicYear: "2026/2027" },
      subject: { _id: "subject-1", name: "English" },
      standard: {
        _id: standardId,
        name: "Standard",
        masteryThreshold: 80,
        masteryMinQuestions: 5,
      },
      practiceConfig: { sessionType },
      assessmentConfig: { resultsVisibility: "immediate" },
      supportLink,
    }),
  );
  t.mock.method(PracticeSession, "find", () => leanChain(practiceSessions));
  t.mock.method(StandardAssignment, "find", () =>
    leanChain([
      {
        _id: practiceId,
        title: "Conjunctions, prepositions, interjections",
        isActive: true,
        class: classId,
        students: [],
        questionWorkflow: { status: "published" },
        practiceConfig: { questionLimit: 6 },
        questions: [{ correctAnswer: "A" }],
      },
    ]),
  );
  t.mock.method(StandardQuestionPool, "findOne", () => leanChain(pool));
  t.mock.method(StandardQuestionPool, "find", () => leanChain([]));
  t.mock.method(StandardsGradebookEntry, "findOne", () => leanChain(null));
  t.mock.method(PracticeAttempt, "calculateMastery", async () => ({
    isMastered: false,
    totalAttempts: 0,
    correctCount: 0,
    percentage: 0,
  }));
  t.mock.method(PracticeSession, "findOne", () =>
    leanChain({
      _id: sessionId,
      status: "active",
      sessionType,
      questionLimit: null,
      timeLimitSeconds: null,
      questionsAnswered: consumed.length,
      correctCount: 0,
      startedAt: new Date(),
    }),
  );
  t.mock.method(PracticeSession, "create", async () => {
    throw new Error("session create should not run when one is active");
  });
  t.mock.method(PracticeAttempt, "findOne", (filter) => {
    captures.findOneFilter = filter;
    return leanChain(pendingAttempt);
  });
  t.mock.method(PracticeAttempt, "find", (filter) => {
    if (!filter.status?.$in) return leanChain([]);
    captures.consumedFilter = filter;
    return leanChain(consumed);
  });
  t.mock.method(PracticeAttempt, "create", async (doc) => {
    captures.creates.push(doc);
    return {
      ...doc,
      _id: "507f1f77bcf86cd799439081",
      toObject() {
        return { ...this };
      },
    };
  });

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
  generateQuestion(
    {
      body: { assignmentId },
      schoolId: "school-1",
      academicYear: "2026/2027",
      user: { _id: "user-1", role: "student" },
    },
    response,
    (error) => rejectResponse(error),
  );
  await responseDone;
  return { response, captures };
};

test("a refresh re-serves the pending attempt instead of minting a new one", async (t) => {
  const { response, captures } = await invoke(t, {
    pendingAttempt: buildPendingAttempt(),
    consumed: [answeredAttempt("Earlier one"), answeredAttempt("Earlier two")],
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.status, "question");
  assert.equal(response.body.data.question.attemptId, pendingAttemptId);
  assert.equal(
    response.body.data.question.questionText,
    "The question already served",
  );
  assert.equal(captures.creates.length, 0);
  assert.equal(captures.findOneFilter.status, "pending");
  assert.equal(captures.findOneFilter.session, sessionId);
});

// This test used to expect the first questions again once the pool was used up
// (3 answers in a pool of 2 gave "index 3 % 2 = 1"). That restart was the bug:
// the next question is now the first one the student has not answered.
test("only answered questions are used up; pending rows never are", async (t) => {
  const { response, captures } = await invoke(t, {
    sessionType: "assessment",
    pendingAttempt: null,
    consumed: [answeredAttempt("Pool question one")],
    pool: {
      questions: [
        poolQuestion("Pool question one", "A"),
        poolQuestion("Pool question two", "B"),
        poolQuestion("Pool question three", "A"),
      ],
    },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(captures.consumedFilter.status, {
    $in: ["answered", "pending_review"],
  });
  assert.equal(captures.creates.length, 1);
  assert.equal(captures.creates[0].questionText, "Pool question two");
  assert.equal(captures.creates[0].attemptNumber, 2);
  assert.equal(response.body.data.question.attemptNumber, 2);
});

test("a support re-check refuses to open and says which practice opens it", async (t) => {
  const { response, captures } = await invoke(t, {
    sessionType: "assessment",
    supportLink: {
      reteachCycle: "507f1f77bcf86cd799439091",
      unlockAfter: practiceId,
    },
    practiceSessions: [
      { assignment: practiceId, status: "active", questionsAnswered: 4 },
    ],
  });

  assert.equal(response.statusCode, 403);
  assert.equal(response.body.code, "SUPPORT_RECHECK_LOCKED");
  assert.deepEqual(response.body.data, {
    supportLock: {
      locked: true,
      practiceAssignmentId: practiceId,
      practice: {
        title: "Conjunctions, prepositions, interjections",
        questionsDone: 4,
        questionsTotal: 6,
        canOpen: true,
      },
    },
  });
  assert.equal(captures.creates.length, 0);
});

test("a support re-check opens once its practice is finished", async (t) => {
  const { response } = await invoke(t, {
    sessionType: "assessment",
    supportLink: {
      reteachCycle: "507f1f77bcf86cd799439091",
      unlockAfter: practiceId,
    },
    practiceSessions: [
      { assignment: practiceId, status: "completed", questionsAnswered: 6 },
    ],
    pendingAttempt: buildPendingAttempt(),
    pool: { questions: [poolQuestion("Pool question one", "A")] },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.status, "question");
});
