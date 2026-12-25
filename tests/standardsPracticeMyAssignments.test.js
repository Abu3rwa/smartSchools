import assert from "node:assert/strict";
import test from "node:test";

import {
  getAssignmentProgress,
  getMyAssignments,
} from "../controllers/standardsPracticeController.js";
import Class from "../models/Class.js";
import PracticeAttempt from "../models/PracticeAttempt.js";
import PracticeSession from "../models/PracticeSession.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import Student from "../models/Student.js";
import logger from "../utils/logger.js";
import { stubNoGradebookSetup, stubNoMovedOnStudents } from "./fixtures/yearStubs.js";

const classId = "507f1f77bcf86cd799439011";
const studentId = "507f1f77bcf86cd799439021";
const standardId = "507f1f77bcf86cd799439031";
const orphanAssignmentId = "507f1f77bcf86cd799439041";

const assignmentRow = (id, standard) => ({
  _id: id,
  standard,
  practiceConfig: {},
  toObject: () => ({ _id: id, standard }),
});

const populatedStandard = {
  _id: standardId,
  code: "READ-1",
  name: "Read closely",
  masteryThreshold: 80,
  masteryMinQuestions: 5,
};

const leanRows = (rows) => ({ select: () => ({ lean: async () => rows }) });

const stubSources = (t, rows, { sessions = [], pools = [], attempts = [] } = {}) => {
  const queries = { sessions: 0, pools: 0, attempts: 0 };
  const masteryStandardIds = [];
  const warnings = [];

  stubNoGradebookSetup(t);
  t.mock.method(Student, "findOne", () => ({
    populate: async () => ({ _id: studentId, currentClass: { _id: classId } }),
  }));
  t.mock.method(Class, "find", () => ({
    select: () => ({ lean: async () => [{ _id: classId }] }),
  }));
  t.mock.method(StandardAssignment, "find", () => {
    const chain = {
      populate: () => chain,
      sort: async () => rows,
    };
    return chain;
  });
  t.mock.method(StandardsGradebookEntry, "find", () => ({
    select: () => ({ lean: async () => [] }),
  }));
  const answerWith = (name, model, result) =>
    t.mock.method(model, "find", () => {
      queries[name] += 1;
      return leanRows(result);
    });
  answerWith("sessions", PracticeSession, sessions);
  answerWith("pools", StandardQuestionPool, pools);
  answerWith("attempts", PracticeAttempt, attempts);
  t.mock.method(PracticeAttempt, "calculateMastery", async (sid, standard) => {
    masteryStandardIds.push(String(standard));
    return { totalAttempts: 4, isMastered: false };
  });
  t.mock.method(logger, "warn", (message, meta) =>
    warnings.push({ message, meta }),
  );

  return { masteryStandardIds, warnings, queries };
};

const requestMyAssignments = () =>
  new Promise((resolve, reject) => {
    const req = {
      user: { _id: "user-1", role: "student" },
      schoolId: "school-1",
      academicYear: "2026-2027",
      query: {},
      body: {},
      headers: {},
    };
    getMyAssignments(req, { json: resolve }, reject);
  });

test("a live standard reference still reports mastery progress", async (t) => {
  const { masteryStandardIds, warnings } = stubSources(t, [
    assignmentRow("507f1f77bcf86cd799439051", populatedStandard),
  ]);

  const payload = await requestMyAssignments();

  assert.equal(payload.data.assignments.length, 1);
  assert.equal(payload.data.assignments[0].progressStatus, "in_progress");
  assert.deepEqual(masteryStandardIds, [standardId]);
  assert.deepEqual(warnings, []);
});

const recheckRow = {
  ...assignmentRow("507f1f77bcf86cd799439052", populatedStandard),
  supportLink: {
    reteachCycle: "507f1f77bcf86cd799439091",
    unlockAfter: "507f1f77bcf86cd799439061",
  },
};

// The page list and the practice lookup both read StandardAssignment; only the
// lookup asks by id.
const stubSupportPractice = (t, { sessions = [], practice = {} } = {}) => {
  const listAssignments = StandardAssignment.find;
  t.mock.method(StandardAssignment, "find", (filter) => {
    if (!filter._id) return listAssignments(filter);
    const rows = [
      {
        _id: "507f1f77bcf86cd799439061",
        title: "Conjunctions, prepositions, interjections",
        isActive: true,
        class: classId,
        students: [studentId],
        questionWorkflow: { status: "published" },
        practiceConfig: { questionLimit: 6 },
        ...practice,
      },
    ];
    const found = { select: () => found, populate: () => found, lean: async () => rows };
    return found;
  });
  const chain = {
    select: () => chain,
    sort: () => chain,
    lean: async () =>
      sessions.map((row) => ({
        assignment: "507f1f77bcf86cd799439061",
        ...row,
      })),
  };
  t.mock.method(PracticeSession, "find", () => chain);
};

test("a support re-check is listed with the practice that opens it", async (t) => {
  stubSources(t, [recheckRow]);
  stubSupportPractice(t);

  const payload = await requestMyAssignments();

  assert.equal(payload.data.assignments.length, 1);
  assert.deepEqual(payload.data.assignments[0].supportLock, {
    locked: true,
    practiceAssignmentId: "507f1f77bcf86cd799439061",
    practice: {
      title: "Conjunctions, prepositions, interjections",
      questionsDone: 0,
      questionsTotal: 6,
      canOpen: true,
    },
  });
});

test("practice progress comes from one query per collection, and finished is not mastered", async (t) => {
  const finishedId = "507f1f77bcf86cd799439051";
  const openId = "507f1f77bcf86cd799439053";
  const question = (questionText) => ({
    questionText, questionType: "short_answer", options: [], correctAnswer: "and", instruction: "", explanation: "",
  });
  const filler = question("Which option best matches the key idea in READ-1: Reading?");
  const { queries } = stubSources(
    t,
    [assignmentRow(finishedId, populatedStandard), assignmentRow(openId, populatedStandard)],
    {
      sessions: [
        { assignment: finishedId, status: "completed", questionsAnswered: 6, correctCount: 4, createdAt: "2026-12-01" },
        { assignment: openId, status: "active", questionsAnswered: 1, correctCount: 1, createdAt: "2026-12-01" },
      ],
      pools: [{ assignment: openId, questions: [question("One?"), filler, question("Two?"), question("Two?")] }],
      attempts: [{ assignment: openId, isCorrect: true, ...question("One?") }],
    },
  );

  const { data } = await requestMyAssignments();
  const [finished, open] = data.assignments;

  assert.deepEqual(finished.practiceProgress, { isComplete: true, answered: 6, correct: 4, questionCount: 6 });
  assert.equal(finished.progressStatus, "in_progress");
  assert.equal(finished.mastery.isMastered, false);
  // Filler and the repeated question do not count: 2 good questions are left of 4.
  assert.deepEqual(open.practiceProgress, { isComplete: false, answered: 1, correct: 1, questionCount: 2 });
  assert.deepEqual(queries, { sessions: 1, pools: 1, attempts: 1 });
});

test("a started practice shows its real count on the locked re-check", async (t) => {
  stubSources(t, [recheckRow]);
  stubSupportPractice(t, {
    sessions: [{ status: "active", questionsAnswered: 4 }],
  });

  const payload = await requestMyAssignments();
  const { supportLock } = payload.data.assignments[0];

  assert.equal(supportLock.locked, true);
  assert.equal(supportLock.practice.questionsDone, 4);
  assert.equal(supportLock.practice.questionsTotal, 6);
});

test("a finished practice unlocks the re-check", async (t) => {
  stubSources(t, [recheckRow]);
  stubSupportPractice(t, {
    sessions: [{ status: "completed", questionsAnswered: 6 }],
  });

  const payload = await requestMyAssignments();

  assert.deepEqual(payload.data.assignments[0].supportLock, {
    locked: false,
    practiceAssignmentId: "507f1f77bcf86cd799439061",
  });
});

test("a re-check whose practice this student cannot open stays locked", async (t) => {
  for (const practice of [
    { isActive: false },
    { students: ["507f1f77bcf86cd799439022"] },
  ]) {
    stubSources(t, [recheckRow]);
    stubSupportPractice(t, { practice });

    const payload = await requestMyAssignments();
    const { supportLock } = payload.data.assignments[0];

    assert.equal(supportLock.locked, true);
    assert.equal(supportLock.practice.canOpen, false);
    t.mock.restoreAll();
  }
});

test("no linked re-check means no lock and no extra reads", async (t) => {
  const { queries } = stubSources(t, [
    assignmentRow("507f1f77bcf86cd799439051", populatedStandard),
  ]);

  const payload = await requestMyAssignments();

  assert.equal(payload.data.assignments[0].supportLock, null);
  // The one read is for the practice's own progress, not for a lock.
  assert.equal(queries.sessions, 1);
});

test("an assignment whose standard was deleted is skipped, not served broken", async (t) => {
  const { masteryStandardIds, warnings } = stubSources(t, [
    assignmentRow(orphanAssignmentId, null),
    assignmentRow("507f1f77bcf86cd799439051", populatedStandard),
  ]);

  const payload = await requestMyAssignments();

  assert.deepEqual(
    payload.data.assignments.map((row) => String(row._id)),
    ["507f1f77bcf86cd799439051"],
  );
  assert.deepEqual(masteryStandardIds, [standardId]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].message, "practice_assignment_standard_missing");
  assert.deepEqual(warnings[0].meta.assignmentIds, [orphanAssignmentId]);
});

test("an empty dashboard is a valid answer when no standard survives", async (t) => {
  stubSources(t, [assignmentRow(orphanAssignmentId, null)]);

  const payload = await requestMyAssignments();

  assert.deepEqual(payload.data.assignments, []);
});

test("assignment progress preserves attempt counts when its standard was deleted", async (t) => {
  stubNoMovedOnStudents(t);
  const assignment = {
    _id: orphanAssignmentId,
    standard: null,
    class: { _id: classId, academicYear: "2026-2027" },
    students: [],
    practiceConfig: {},
    populated: () => standardId,
  };
  t.mock.method(StandardAssignment, "findById", () => {
    const chain = {
      populate: () => chain,
      then: (resolve) => resolve(assignment),
    };
    return chain;
  });
  t.mock.method(Student, "find", () => ({
    select: async () => [
      { _id: studentId, toObject: () => ({ _id: studentId }) },
    ],
  }));
  t.mock.method(
    PracticeAttempt,
    "calculateMastery",
    async (student, standard) => {
      assert.equal(standard, standardId);
      return { totalAttempts: 4, correctCount: 3, isMastered: true };
    },
  );
  t.mock.method(PracticeAttempt, "countDocuments", async () => 4);

  const requestProgress = () =>
    new Promise((resolve, reject) => {
      getAssignmentProgress(
        {
          params: { assignmentId: orphanAssignmentId },
          user: { role: "admin" },
          schoolId: "school-1",
          academicYear: "2026-2027",
        },
        { json: resolve },
        reject,
      );
    });

  const payload = await requestProgress();
  assert.equal(payload.data.standardMissing, true);
  assert.equal(payload.data.studentsProgress[0].totalAttempts, 4);
  assert.equal(payload.data.studentsProgress[0].mastery.correctCount, 3);
  assert.equal(payload.data.studentsProgress[0].mastery.isMastered, null);
  assert.equal(payload.data.studentsProgress[0].progressStatus, "unavailable");
  assert.equal(payload.data.summary.unavailable, 1);
  assert.equal(payload.data.summary.notStarted, 0);
  assert.equal(payload.data.summary.masteryRate, null);

  assignment.practiceConfig.sessionType = "assessment";
  t.mock.method(StandardsGradebookEntry, "find", () => ({
    select: () => ({
      lean: async () => [
        {
          student: studentId,
          status: "submitted",
          totalAnswered: 4,
          correctCount: 3,
        },
      ],
    }),
  }));
  const assessment = await requestProgress();
  assert.equal(
    assessment.data.studentsProgress[0].assessmentProgress.isComplete,
    true,
  );
  assert.equal(assessment.data.studentsProgress[0].mastery.isMastered, null);
  assert.equal(
    assessment.data.studentsProgress[0].progressStatus,
    "unavailable",
  );

  assignment.practiceConfig.sessionType = "practice";
  assignment.standard = populatedStandard;
  const normal = await requestProgress();
  assert.equal(normal.data.standardMissing, false);
  assert.equal(normal.data.studentsProgress[0].progressStatus, "mastered");
  assert.equal(normal.data.summary.masteryRate, 100);
});
