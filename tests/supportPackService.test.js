import test from "node:test";
import assert from "node:assert/strict";

import {
  createSupportPackService,
  SUPPORT_PACK_DEFAULTS,
} from "../services/curriculumLoop/supportPackService.js";

const ids = {
  cycle: "507f1f77bcf86cd799439001",
  student1: "507f1f77bcf86cd799439011",
  student2: "507f1f77bcf86cd799439012",
  student3: "507f1f77bcf86cd799439013",
  class: "507f1f77bcf86cd799439021",
  subject: "507f1f77bcf86cd799439031",
  standard: "507f1f77bcf86cd799439041",
  teacher: "507f1f77bcf86cd799439051",
  practice: "507f1f77bcf86cd799439061",
  recheck: "507f1f77bcf86cd799439062",
};

const req = {
  schoolId: "school-1",
  academicYear: "2026/2027",
  user: { _id: "user-1", role: "teacher" },
};

const chain = (value) => {
  const proxy = { select: () => proxy, lean: async () => value };
  return proxy;
};

const poolQuestions = (count) =>
  Array.from({ length: count }, (_, index) => ({
    questionText: `Question ${index + 1}`,
    questionType: "multiple_choice",
  }));

const buildCycle = (overrides = {}) => ({
  _id: ids.cycle,
  school: "school-1",
  class: ids.class,
  subject: ids.subject,
  standard: ids.standard,
  academicYear: "2026/2027",
  status: "open",
  students: [ids.student1, ids.student2],
  actions: [],
  createdBy: "user-author",
  ...overrides,
});

const makeHarness = (overrides = {}) => {
  const state = {
    cycle: buildCycle(),
    standard: { _id: ids.standard, code: "RL.5.1", name: "Quote accurately" },
    classDoc: {
      _id: ids.class,
      name: "Grade 5A",
      grade: 5,
      section: "A",
      subjects: [{ subject: ids.subject, teacher: ids.teacher }],
    },
    subject: { _id: ids.subject, name: "English" },
    students: [
      { _id: ids.student1, firstName: "Areen", lastName: "A" },
      { _id: ids.student2, firstName: "Sara", lastName: "B" },
    ],
    pools: [{ questions: poolQuestions(12) }],
    attempts: [],
    cyclesForCount: [],
    teacherAuthor: null,
    ...overrides.state,
  };
  const calls = {
    createAssignment: [],
    assignments: [],
    generatePool: [],
    cycleUpdates: [],
    assignmentUpdates: [],
    policyLoaded: 0,
  };

  const models = {
    ReteachCycle: {
      findOne: () => chain(state.cycle),
      find: () => chain(state.cyclesForCount),
      updateOne: async (filter, update) => {
        calls.cycleUpdates.push({ filter, update });
        return { ok: 1 };
      },
    },
    StandardAssignment: {
      updateOne: async (filter, update) => {
        calls.assignmentUpdates.push({ filter, update });
        return { ok: 1 };
      },
    },
    StandardQuestionPool: { find: () => chain(state.pools) },
    PracticeAttempt: { find: () => chain(state.attempts) },
    Student: { find: () => chain(state.students) },
    Standard: { findOne: () => chain(state.standard) },
    Class: { findById: () => chain(state.classDoc) },
    Subject: { findById: () => chain(state.subject) },
    Teacher: { findOne: () => chain(state.teacherAuthor) },
  };

  const createAssignment = async (payload) => {
    calls.createAssignment.push(payload);
    if (overrides.failRecheck && payload.practiceConfig?.sessionType === "assessment") {
      throw new Error("recheck create failed");
    }
    const isRecheck = payload.practiceConfig?.sessionType === "assessment";
    const assignment = {
      _id: isRecheck ? ids.recheck : ids.practice,
      supportLink: null,
      save: async () => {},
    };
    calls.assignments.push(assignment);
    return { assignment };
  };

  const generatePool = async (payload) => {
    calls.generatePool.push(payload);
    return { questions: overrides.generatedQuestions || [] };
  };

  const service = createSupportPackService({
    models,
    createAssignment,
    generatePool,
    buildTitle: ({ sessionType }) => `Pack ${sessionType}`,
    sanitizeQuestions: (list) => ({
      questions: (Array.isArray(list) ? list : []).map((question) => ({ ...question })),
      error: null,
    }),
    assertAccess: overrides.assertAccess || (async () => {}),
    resolveTeacher: async () => ({ _id: ids.teacher }),
    canTeach: async () => true,
    policyLoader: async () => {
      calls.policyLoaded += 1;
      return overrides.policy || { reassessment: { maxPerStandard: 5 } };
    },
    now: () => new Date("2026-12-03T00:00:00Z"),
  });

  return { service, state, calls };
};

test("getPreview lists the students, splits ready questions, and counts the missed ones", async () => {
  const { service } = makeHarness({
    state: {
      attempts: [{ questionText: "Question 1", isCorrect: false, status: "answered" }],
    },
  });

  const preview = await service.getPreview({ req, id: ids.cycle });

  assert.equal(preview.students.length, 2);
  assert.deepEqual(preview.defaults, {
    practiceCount: SUPPORT_PACK_DEFAULTS.practiceCount,
    recheckCount: SUPPORT_PACK_DEFAULTS.recheckCount,
    sessionType: SUPPORT_PACK_DEFAULTS.sessionType,
  });
  assert.equal(preview.standard.code, "RL.5.1");
  assert.equal(preview.missedQuestionCount, 1);
  // One of the twelve ready questions was answered wrong, so eleven remain.
  assert.equal(preview.reuse.available, 11);
  assert.equal(preview.reuse.practice.length, 6);
  assert.equal(preview.reuse.recheck.length, 4);
  assert.equal(preview.alreadySent, false);
  assert.equal(preview.practiceSent, false);
  assert.equal(preview.capReached, false);
});

test("createPack reuses ready questions and books both items as published", async () => {
  const { service, calls } = makeHarness();

  const result = await service.createPack({ req, id: ids.cycle, body: {} });

  assert.equal(result.complete, true);
  assert.equal(result.recheckPendingApproval, false);
  assert.equal(result.practiceCount, 6);
  assert.equal(result.recheckCount, 4);
  assert.equal(result.studentCount, 2);

  assert.equal(calls.createAssignment.length, 2);
  const [practice, recheck] = calls.createAssignment;
  assert.equal(practice.practiceConfig.sessionType, "classwork");
  assert.equal(practice.practiceConfig.questionLimit, 6);
  assert.equal(practice.questionWorkflow.status, "published");
  assert.equal(practice.questionWorkflow.requireApprovalBeforeStudentAccess, false);
  assert.equal(practice.gradebookCategory, null);
  assert.equal(practice.notifyParents, false);
  assert.equal(practice.notifyStudents, true);
  assert.equal(practice.importedQuestions.length, 6);

  assert.equal(recheck.practiceConfig.sessionType, "assessment");
  assert.equal(recheck.practiceConfig.questionLimit, 4);
  assert.equal(recheck.questionWorkflow.status, "published");
  assert.equal(recheck.importedQuestions.length, 4);

  const recheckDoc = calls.assignments.find((doc) => doc._id === ids.recheck);
  assert.deepEqual(recheckDoc.supportLink, {
    reteachCycle: ids.cycle,
    unlockAfter: ids.practice,
  });

  assert.equal(calls.cycleUpdates.length, 1);
  const pushed = calls.cycleUpdates[0].update.$push.actions.$each;
  assert.deepEqual(
    pushed.map((action) => action.type),
    ["practice", "recheck"],
  );
});

test("the two question sets never overlap", async () => {
  const { service, calls } = makeHarness();
  await service.createPack({ req, id: ids.cycle, body: {} });

  const [practice, recheck] = calls.createAssignment;
  const practiceTexts = new Set(
    practice.importedQuestions.map((question) => question.questionText),
  );
  const overlap = recheck.importedQuestions.filter((question) =>
    practiceTexts.has(question.questionText),
  );
  assert.equal(overlap.length, 0);
});

test("draft_rest asks the AI only for the gap, with no student data", async () => {
  const { service, calls } = makeHarness({
    state: { pools: [{ questions: poolQuestions(6) }] },
    generatedQuestions: poolQuestions(4).map((question) => ({
      ...question,
      questionText: `Drafted ${question.questionText}`,
    })),
  });

  const result = await service.createPack({
    req,
    id: ids.cycle,
    body: { questionSource: "draft_rest" },
  });

  assert.equal(result.recheckPendingApproval, true);
  assert.equal(calls.generatePool.length, 1);
  const call = calls.generatePool[0];
  assert.equal(call.standard._id, ids.standard);
  assert.equal(call.subjectName, "English");
  assert.equal(call.questionCount, 4);
  assert.deepEqual(call.generationLanguages, ["en"]);

  const serialized = JSON.stringify(call);
  assert.equal(serialized.includes(ids.student1), false);
  assert.equal(serialized.includes(ids.student2), false);
  assert.equal(serialized.includes("Areen"), false);
  assert.equal(serialized.includes("Sara"), false);

  const recheck = calls.createAssignment.find(
    (payload) => payload.practiceConfig.sessionType === "assessment",
  );
  assert.equal(recheck.questionWorkflow.status, "draft");
  assert.equal(recheck.questionWorkflow.requireApprovalBeforeStudentAccess, true);
  assert.equal(recheck.importedQuestions.length, 4);
});

test("reuse-only mode refuses to send when there are not enough ready questions", async () => {
  const { service, calls } = makeHarness({
    state: { pools: [{ questions: poolQuestions(3) }] },
  });

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: {} }),
    (error) =>
      error.statusCode === 400 &&
      error.code === "SUPPORT_PACK_NOT_ENOUGH_QUESTIONS" &&
      error.details.item === "practice",
  );
  assert.equal(calls.createAssignment.length, 0);
});

test("a short AI draft is reported as a failure and nothing is sent", async () => {
  const { service, calls } = makeHarness({
    state: { pools: [{ questions: poolQuestions(6) }] },
    generatedQuestions: poolQuestions(2),
  });

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: { questionSource: "draft_rest" } }),
    (error) => error.statusCode === 502 && error.code === "AI_GENERATION_FAILED",
  );
  assert.equal(calls.createAssignment.length, 0);
});

test("a failed re-check booking is shown as partial, keeping the practice", async () => {
  const { service, calls } = makeHarness({ failRecheck: true });

  const result = await service.createPack({ req, id: ids.cycle, body: {} });

  assert.equal(result.complete, false);
  assert.equal(result.code, "SUPPORT_PACK_PARTIAL");
  assert.equal(result.practiceSent, true);
  assert.equal(result.recheckSent, false);
  assert.equal(result.practiceAssignmentId, ids.practice);
  assert.equal(result.recheckCount, 4);

  assert.equal(calls.cycleUpdates.length, 1);
  assert.equal(calls.cycleUpdates[0].update.$push.actions.type, "practice");
  // The re-check create threw before a document existed, so nothing to hide.
  assert.equal(calls.assignmentUpdates.length, 0);
});

test("the reassessment cap blocks the pack before anything is created", async () => {
  const { service, calls } = makeHarness({
    state: { cyclesForCount: [{ actions: [{ type: "recheck" }] }] },
    policy: { reassessment: { maxPerStandard: 1 } },
  });

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: {} }),
    (error) => error.statusCode === 409 && error.code === "REASSESSMENT_CAP_REACHED",
  );
  assert.equal(calls.createAssignment.length, 0);
});

test("a cycle that already has a pack cannot book a second one", async () => {
  const { service } = makeHarness({
    state: { cycle: buildCycle({ actions: [{ type: "recheck", refId: "x" }] }) },
  });

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: {} }),
    (error) => error.statusCode === 409 && error.code === "SUPPORT_PACK_EXISTS",
  );
});

test("a closed cycle cannot receive a pack", async () => {
  const { service } = makeHarness({
    state: { cycle: buildCycle({ status: "closed" }) },
  });

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: {} }),
    (error) => error.statusCode === 409 && error.code === "RETEACH_CYCLE_CLOSED",
  );
});

test("students outside the cycle are rejected", async () => {
  const { service, calls } = makeHarness();

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: { studentIds: [ids.student3] } }),
    (error) =>
      error.statusCode === 400 &&
      error.code === "SUPPORT_PACK_UNKNOWN_STUDENT" &&
      error.details.studentIds.includes(ids.student3),
  );
  assert.equal(calls.createAssignment.length, 0);
});

test("a cycle with no students and no explicit list is rejected", async () => {
  const { service } = makeHarness({
    state: { cycle: buildCycle({ students: [] }) },
  });

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: {} }),
    (error) => error.statusCode === 400 && error.code === "SUPPORT_PACK_NO_STUDENTS",
  );
});

test("a retry after a partial result reuses the practice and books only the re-check", async () => {
  const { service, calls } = makeHarness({
    state: {
      cycle: buildCycle({
        actions: [{ type: "practice", refModel: "StandardAssignment", refId: ids.practice }],
      }),
    },
  });

  const result = await service.createPack({ req, id: ids.cycle, body: {} });

  assert.equal(result.complete, true);
  assert.equal(calls.createAssignment.length, 1);
  assert.equal(calls.createAssignment[0].practiceConfig.sessionType, "assessment");

  const recheckDoc = calls.assignments.find((doc) => doc._id === ids.recheck);
  assert.equal(recheckDoc.supportLink.unlockAfter, ids.practice);

  const pushed = calls.cycleUpdates[0].update.$push.actions.$each;
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].type, "recheck");
});

test("counts are clamped into the allowed range", async () => {
  const { service, calls } = makeHarness({
    state: { pools: [{ questions: poolQuestions(25) }] },
  });
  await service.createPack({ req, id: ids.cycle, body: { practiceCount: 0, recheckCount: 999 } });

  const [practice, recheck] = calls.createAssignment;
  assert.equal(practice.practiceConfig.questionLimit, 1);
  assert.equal(recheck.practiceConfig.questionLimit, 20);
});

test("a missing cycle is a 404", async () => {
  const { service } = makeHarness({ state: { cycle: null } });

  await assert.rejects(
    () => service.getPreview({ req, id: ids.cycle }),
    (error) => error.statusCode === 404 && error.code === "RETEACH_CYCLE_NOT_FOUND",
  );
});

test("authorization failures propagate before any work", async () => {
  const { service } = makeHarness({
    assertAccess: async () => {
      const error = new Error("forbidden");
      error.statusCode = 403;
      throw error;
    },
  });

  await assert.rejects(
    () => service.createPack({ req, id: ids.cycle, body: {} }),
    (error) => error.statusCode === 403,
  );
});
