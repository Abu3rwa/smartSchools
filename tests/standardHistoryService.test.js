import test from "node:test";
import assert from "node:assert/strict";

import { createStandardHistoryService } from "../services/curriculumLoop/standardHistoryService.js";

const ids = {
  class: "507f1f77bcf86cd799439021",
  subject: "507f1f77bcf86cd799439031",
  standard: "507f1f77bcf86cd799439041",
  student: "507f1f77bcf86cd799439011",
  otherStudent: "507f1f77bcf86cd799439012",
  practice: "507f1f77bcf86cd799439051",
  quiz: "507f1f77bcf86cd799439052",
  session: "507f1f77bcf86cd799439053",
  form: "507f1f77bcf86cd799439054",
  test: "507f1f77bcf86cd799439055",
};

const req = {
  schoolId: "school-1",
  user: { _id: "user-1", role: "teacher" },
};

const chain = (value) => {
  const proxy = { select: () => proxy, lean: async () => value };
  return proxy;
};

const makeModels = (state) => ({
  PracticeAttempt: { find: () => chain(state.attempts || []) },
  StandardQuestionPool: { find: () => chain(state.pools || []) },
  LiveSession: { find: () => chain(state.sessions || []) },
  Assignment: { find: () => chain(state.forms || []) },
  ReteachCycle: { find: () => chain(state.cycles || []) },
  Standard: { findOne: () => chain(state.standardDoc || null) },
});

const makeHarness = (overrides = {}) => {
  const state = {
    students: [{ id: ids.student, name: "Aisha Khan" }],
    rows: [],
    attempts: [],
    pools: [],
    sessions: [],
    forms: [],
    cycles: [],
    standardDoc: { _id: ids.standard, code: "RL.5.1", name: "Quote accurately" },
    unit: {
      unitKey: "u1",
      title: "Unit 1",
      items: [{ standards: [{ standardId: ids.standard, code: "RL.5.1", title: "Quote accurately" }] }],
    },
    ...overrides,
  };

  let evidencePayload = null;
  const events = [];

  const service = createStandardHistoryService({
    models: makeModels(state),
    assertAccess: async () => { events.push("access"); },
    loadUnit: async () => {
      events.push("loadUnit");
      return { map: { academicYear: "2026/2027" }, unit: state.unit };
    },
    evidenceLoader: async (payload) => {
      events.push("evidence");
      evidencePayload = payload;
      return { standards: [], students: state.students, rows: state.rows, sources: [] };
    },
  });

  return { service, state, events, getEvidencePayload: () => evidencePayload };
};

const row = (overrides = {}) => ({
  studentId: ids.student,
  standardId: ids.standard,
  sourceType: "standards_test",
  sourceId: ids.test,
  sourceTitle: "Unit test",
  date: new Date("2026-10-01T10:00:00Z"),
  percent: 40,
  precision: "question",
  purpose: "summative",
  teachingOnly: false,
  questions: [
    { questionKey: "Which landform is formed by a river?", isCorrect: false, chosenOption: "B" },
    { questionKey: "What is erosion?", isCorrect: true, chosenOption: "A" },
  ],
  ...overrides,
});

test("history resolves missed questions to authored text and flags year counting", async () => {
  const { service, state, getEvidencePayload } = makeHarness({
    rows: [
      row({ sourceType: "in_app_quiz", sourceId: ids.quiz, date: new Date("2026-10-05T10:00:00Z"), purpose: "formative", teachingOnly: true, questions: [
        { questionKey: "q1", isCorrect: false, chosenOption: "2" },
      ] }),
      row({ sourceType: "standards_practice", sourceId: ids.practice, date: new Date("2026-10-03T10:00:00Z"), purpose: "formative", questions: [
        { questionKey: "p1", isCorrect: false, chosenOption: null },
      ] }),
      row({ date: new Date("2026-10-01T10:00:00Z") }),
    ],
    attempts: [
      { assignment: ids.quiz, questionId: "q1", questionText: "Which number is prime?" },
      { assignment: ids.practice, questionId: "p1", questionText: "Name one cause of erosion." },
    ],
  });
  state.pools = [{ assignment: ids.quiz, questions: [] }];

  const result = await service.getHistory({
    req,
    classId: ids.class,
    subjectId: ids.subject,
    academicYear: "2026/2027",
    unitKey: "u1",
    standardId: ids.standard,
    studentId: ids.student,
  });

  assert.equal(result.student.name, "Aisha Khan");
  assert.equal(result.standard.code, "RL.5.1");
  assert.equal(result.entries.length, 3);
  // Newest first (the loader sorts desc; the service preserves order).
  assert.equal(result.entries[0].sourceType, "in_app_quiz");
  assert.equal(result.entries[0].countsYear, false);
  assert.equal(result.entries[0].missedQuestions[0].questionText, "Which number is prime?");
  assert.equal(result.entries[1].missedQuestions[0].questionText, "Name one cause of erosion.");
  // A standards-test key is already the authored text.
  assert.equal(result.entries[2].countsYear, true);
  assert.equal(result.entries[2].missedQuestions[0].questionText, "Which landform is formed by a river?");
  // Only the missed question is listed, never the correct one.
  assert.equal(result.entries[2].missedQuestions.length, 1);

  const payload = getEvidencePayload();
  assert.deepEqual(payload.studentIds, [ids.student]);
  assert.equal(payload.academicYear, "2026/2027");
});

test("live slide ids and form question ids resolve to their prompts", async () => {
  const { service } = makeHarness({
    rows: [
      row({ sourceType: "live_lesson", sourceId: ids.session, purpose: "formative", questions: [
        { questionKey: "slide-1", isCorrect: false, chosenOption: "x" },
      ] }),
      row({ sourceType: "google_form", sourceId: ids.form, purpose: "summative", questions: [
        { questionKey: "fq1", isCorrect: false, chosenOption: "y" },
      ], date: new Date("2026-09-30T10:00:00Z") }),
    ],
    sessions: [{ _id: ids.session, lessonSnapshot: { slides: [{ _id: "slide-1", question: { prompt: "Which planet is hottest?" } }] } }],
    forms: [{ _id: ids.form, metadata: { googleForm: { questions: [{ questionId: "fq1", title: "What is the water cycle?" }] } } }],
  });

  const result = await service.getHistory({
    req,
    classId: ids.class,
    subjectId: ids.subject,
    academicYear: "2026/2027",
    unitKey: "u1",
    standardId: ids.standard,
    studentId: ids.student,
  });

  assert.equal(result.entries[0].missedQuestions[0].questionText, "Which planet is hottest?");
  assert.equal(result.entries[1].missedQuestions[0].questionText, "What is the water cycle?");
});

test("a row from a recorded support action is marked From support", async () => {
  const { service } = makeHarness({
    rows: [row({ sourceType: "standards_test", sourceId: ids.practice })],
    cycles: [{ actions: [{ refId: ids.practice }, { refId: ids.quiz }] }],
  });

  const result = await service.getHistory({
    req,
    classId: ids.class,
    subjectId: ids.subject,
    academicYear: "2026/2027",
    unitKey: "u1",
    standardId: ids.standard,
    studentId: ids.student,
  });

  assert.equal(result.entries[0].fromSupport, true);
});

test("All standards mode resolves the standard and scopes evidence to one standard", async () => {
  const { service, events, getEvidencePayload } = makeHarness({ rows: [] });

  const result = await service.getHistory({
    req,
    classId: ids.class,
    subjectId: ids.subject,
    academicYear: "2026/2027",
    unitKey: "",
    standardId: ids.standard,
    studentId: ids.student,
  });

  assert.equal(events.includes("loadUnit"), false);
  assert.equal(result.standard.code, "RL.5.1");
  assert.deepEqual(result.entries, []);
  const unit = getEvidencePayload().unit;
  assert.deepEqual(unit.items[0].standards, [{ standardId: ids.standard }]);
});

test("a student who is not in the class is a 404, not an empty history", async () => {
  const { service } = makeHarness({ students: [] });

  await assert.rejects(
    () => service.getHistory({
      req,
      classId: ids.class,
      subjectId: ids.subject,
      academicYear: "2026/2027",
      unitKey: "u1",
      standardId: ids.standard,
      studentId: ids.student,
    }),
    (error) => error.statusCode === 404 && error.code === "STUDENT_NOT_IN_CLASS"
  );
});

test("access is checked before any evidence is collected", async () => {
  let evidenceCalled = false;
  const service = createStandardHistoryService({
    models: makeModels({}),
    assertAccess: async () => {
      const error = new Error("Forbidden");
      error.statusCode = 403;
      throw error;
    },
    loadUnit: async () => ({ map: { academicYear: "2026/2027" }, unit: {} }),
    evidenceLoader: async () => { evidenceCalled = true; return { standards: [], students: [], rows: [], sources: [] }; },
  });

  await assert.rejects(
    () => service.getHistory({
      req,
      classId: ids.class,
      subjectId: ids.subject,
      academicYear: "2026/2027",
      unitKey: "u1",
      standardId: ids.standard,
      studentId: ids.student,
    }),
    (error) => error.statusCode === 403
  );
  assert.equal(evidenceCalled, false);
});
