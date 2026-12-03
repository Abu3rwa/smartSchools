import test from "node:test";
import assert from "node:assert/strict";

import {
  createSupportPromptService,
  buildSupportPrompt,
  assignStudentRefs,
  aggregateMissedQuestions,
  SUPPORT_PROMPT_CSV_HEADERS,
  SUPPORT_PROMPT_MAX_QUESTIONS,
} from "../services/curriculumLoop/supportPromptService.js";
import { CSV_HEADERS } from "../client/src/pages/standards/StandardAssignPage/utils/questionImportCsv.js";

const ids = {
  cycle: "507f1f77bcf86cd799439001",
  student1: "507f1f77bcf86cd799439011",
  student2: "507f1f77bcf86cd799439012",
  student3: "507f1f77bcf86cd799439013",
  class: "507f1f77bcf86cd799439021",
  subject: "507f1f77bcf86cd799439031",
  standard: "507f1f77bcf86cd799439041",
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

const buildCycle = (overrides = {}) => ({
  _id: ids.cycle,
  school: "school-1",
  class: ids.class,
  subject: ids.subject,
  standard: ids.standard,
  academicYear: "2026/2027",
  status: "open",
  students: [ids.student1, ids.student2, ids.student3],
  ...overrides,
});

const authoredWrongAttempt = (studentId, answerText) => ({
  student: studentId,
  questionText: "Which landform is formed by a river?",
  correctAnswer: "A valley",
  options: [
    { label: "A", text: "A valley" },
    { label: "B", text: "A mountain" },
    { label: "C", text: "A dune" },
  ],
  studentAnswer: answerText,
  isCorrect: false,
  teacherOverride: null,
});

const makeHarness = (overrides = {}) => {
  const state = {
    cycle: buildCycle(),
    standard: { _id: ids.standard, code: "RL.5.1", name: "Quote accurately" },
    classDoc: { _id: ids.class, grade: 5, name: "Grade 5A" },
    subject: { _id: ids.subject, name: "English" },
    students: [
      { _id: ids.student1, firstName: "Aisha", lastName: "Khan" },
      { _id: ids.student2, firstName: "Bilal", lastName: "Omar" },
      { _id: ids.student3, firstName: "Cyra", lastName: "Ali" },
    ],
    attempts: [
      // A student typing their own name into a short-answer box: name must never leak.
      authoredWrongAttempt(ids.student1, "Aisha Khan"),
      authoredWrongAttempt(ids.student2, "A mountain"),
    ],
    mastery: {
      [ids.student1]: { isMastered: false, percentage: 10 },
      [ids.student2]: { isMastered: false, percentage: 20 },
      [ids.student3]: { isMastered: true, percentage: 100 },
    },
    ...overrides.state,
  };

  const accessCalls = [];

  const models = {
    ReteachCycle: { findOne: () => chain(state.cycle) },
    Standard: { findOne: () => chain(state.standard) },
    Class: { findById: () => chain(state.classDoc) },
    Subject: { findById: () => chain(state.subject) },
    Student: { find: () => chain(state.students) },
    PracticeAttempt: { find: () => chain(state.attempts) },
  };

  const service = createSupportPromptService({
    models,
    assertAccess:
      overrides.assertAccess ||
      (async (args) => {
        accessCalls.push(args);
      }),
    resolveMastery:
      overrides.resolveMastery ||
      (async (studentId) => state.mastery[studentId] || { isMastered: false, percentage: 0 }),
    shuffle: overrides.shuffle,
  });

  return { service, state, accessCalls };
};

test("prompt carries no student name, id or typed answer", async () => {
  const { service } = makeHarness();
  const { prompt } = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 });

  for (const pii of ["Aisha", "Khan", "Bilal", "Omar", "Cyra", "Ali"]) {
    assert.ok(!prompt.includes(pii), `prompt must not contain ${pii}`);
  }
  for (const rawId of Object.values(ids)) {
    assert.ok(!prompt.includes(rawId), "prompt must not contain a raw ObjectId");
  }
  // The authored wrong option is forwarded; the typed name is only counted.
  assert.match(prompt, /"A mountain"/);
  assert.match(prompt, /Other incorrect answers \(wording withheld\): 1/);
});

test("students appear only as S-refs with status and latest percent", async () => {
  const { service } = makeHarness({ shuffle: (list) => [...list] });
  const { prompt, refs } = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 });

  assert.deepEqual(
    refs.map((entry) => entry.studentId),
    [ids.student1, ids.student2, ids.student3]
  );
  assert.match(prompt, /S1 — not yet — latest 10%/);
  assert.match(prompt, /S2 — not yet — latest 20%/);
  assert.match(prompt, /S3 — met — latest 100%/);
});

test("refs are reshuffled between calls and the mapping follows", async () => {
  let call = 0;
  const shuffle = (list) => (call++ === 0 ? [...list] : [...list].reverse());
  const { service } = makeHarness({ shuffle });

  const first = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 });
  const second = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 });

  assert.deepEqual(
    first.refs.map((entry) => entry.studentId),
    [ids.student1, ids.student2, ids.student3]
  );
  assert.deepEqual(
    second.refs.map((entry) => entry.studentId),
    [ids.student3, ids.student2, ids.student1]
  );
  // After the reverse, S1 is now the met student at 100%.
  assert.match(second.prompt, /S1 — met — latest 100%/);
});

test("question output lists exactly the client CSV headers", async () => {
  assert.deepEqual(SUPPORT_PROMPT_CSV_HEADERS, CSV_HEADERS);
  const { service } = makeHarness();
  const { prompt } = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 5 });
  assert.match(prompt, new RegExp(`Produce 5 questions`));
  assert.ok(prompt.includes(CSV_HEADERS.join(",")), "prompt must print the import headers verbatim");
});

test("Arabic output instruction is present when lang is ar", async () => {
  const { service } = makeHarness();
  const { prompt } = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "ar", count: 5 });
  assert.match(prompt, /Modern Standard Arabic/);
});

test("lesson and task output contracts differ from the CSV contract", async () => {
  const lesson = buildSupportPrompt({ standard: { code: "X" }, kind: "lesson", lang: "en", count: 5 });
  const task = buildSupportPrompt({ standard: { code: "X" }, kind: "task", lang: "en", count: 5 });
  assert.match(lesson, /numbered plain-text steps/);
  assert.doesNotMatch(lesson, /question_type,question_text/);
  assert.match(task, /0–4 rubric/);
  assert.doesNotMatch(task, /question_type,question_text/);
});

test("question count is clamped into 1..20", async () => {
  const { service } = makeHarness({ state: { attempts: [] } });
  const high = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 999 });
  const low = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 0 });
  assert.match(high.prompt, /Practice questions \(20\)/);
  assert.match(low.prompt, /Practice questions \(1\)/);
});

test("teacherOverride flips a marked-wrong answer to correct, so it is not a missed question", async () => {
  const attempt = { ...authoredWrongAttempt(ids.student1, "A mountain"), teacherOverride: { isCorrect: true } };
  const { service } = makeHarness({ state: { attempts: [attempt] } });
  const { prompt } = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 });
  assert.match(prompt, /No question-level answers were recorded for these students yet\./);
});

test("a cycle from another school or a bad id is a 404", async () => {
  const { service } = makeHarness({ state: { cycle: null } });
  await assert.rejects(
    () => service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 }),
    (error) => error.statusCode === 404 && error.code === "RETEACH_CYCLE_NOT_FOUND"
  );
});

test("access is checked before any evidence is read", async () => {
  const { service, accessCalls } = makeHarness();
  await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 });
  assert.equal(accessCalls.length, 1);
  assert.equal(String(accessCalls[0].classId), ids.class);
  assert.equal(String(accessCalls[0].subjectId), ids.subject);
});

test("authorization failures propagate and no prompt is built", async () => {
  const denied = async () => {
    const error = new Error("forbidden");
    error.statusCode = 403;
    throw error;
  };
  const { service } = makeHarness({ assertAccess: denied });
  await assert.rejects(
    () => service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 }),
    (error) => error.statusCode === 403
  );
});

test("only the most-missed questions are kept, capped at the prompt maximum", async () => {
  const attempts = [];
  for (let index = 0; index < SUPPORT_PROMPT_MAX_QUESTIONS + 4; index += 1) {
    attempts.push({
      student: ids.student1,
      questionText: `Question ${index + 1}`,
      correctAnswer: "A valley",
      options: [{ label: "A", text: "A valley" }, { label: "B", text: "A mountain" }],
      studentAnswer: "A mountain",
      isCorrect: false,
      teacherOverride: null,
    });
  }
  const { service } = makeHarness({ state: { attempts } });
  const { prompt } = await service.getPrompt({ req, id: ids.cycle, kind: "questions", lang: "en", count: 4 });
  const blockCount = (prompt.match(/Question \d+:/g) || []).length;
  assert.equal(blockCount, SUPPORT_PROMPT_MAX_QUESTIONS);
});

test("assignStudentRefs and aggregateMissedQuestions are pure and ordered", () => {
  const { refs } = assignStudentRefs([ids.student1, ids.student2], (list) => list);
  assert.deepEqual(refs, [
    { ref: "S1", studentId: ids.student1 },
    { ref: "S2", studentId: ids.student2 },
  ]);

  const refByStudent = new Map([[ids.student1, "S1"], [ids.student2, "S2"]]);
  const [stat] = aggregateMissedQuestions(
    [authoredWrongAttempt(ids.student1, "A mountain"), authoredWrongAttempt(ids.student2, "A dune")],
    refByStudent
  );
  assert.equal(stat.incorrect, 2);
  assert.deepEqual(
    stat.wrongChoices.map((choice) => choice.text).sort(),
    ["A dune", "A mountain"]
  );
});
