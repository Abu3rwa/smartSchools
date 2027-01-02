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
  StandardEvidenceSetAside: { find: () => chain(state.setAsides || []) },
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

test("each evidence entry carries the identity a set-aside action needs", async () => {
  const { service } = makeHarness({ rows: [row({ sourceType: "in_app_quiz", sourceId: ids.quiz })] });

  const result = await service.getHistory({
    req,
    classId: ids.class,
    subjectId: ids.subject,
    academicYear: "2026/2027",
    unitKey: "u1",
    standardId: ids.standard,
    studentId: ids.student,
  });

  assert.equal(result.entries[0].studentId, ids.student);
  assert.equal(result.entries[0].standardId, ids.standard);
  assert.equal(result.entries[0].sourceId, ids.quiz);
  assert.equal(result.entries[0].setAside, null);
});

test("a set-aside answer set is listed greyed with its reason and who set it aside", async () => {
  const { service } = makeHarness({
    rows: [row({ date: new Date("2026-10-01T10:00:00Z") })],
    setAsides: [{
      _id: "setaside-doc-1",
      sourceType: "gradebook_assessment",
      sourceId: ids.quiz,
      sourceTitle: "Fractions quiz",
      evidenceDate: new Date("2026-10-05T10:00:00Z"),
      percent: 40,
      reason: "Student was absent for this quiz",
      setAsideByName: "Nadia Saleh",
      setAsideAt: new Date("2026-10-06T09:00:00Z"),
    }],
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

  assert.equal(result.entries.length, 2);
  const setAsideEntry = result.entries[0];
  assert.equal(setAsideEntry.id, "set_aside:setaside-doc-1");
  assert.equal(setAsideEntry.date, "2026-10-05T10:00:00.000Z");
  assert.equal(setAsideEntry.sourceType, "gradebook_assessment");
  assert.equal(setAsideEntry.sourceId, ids.quiz);
  assert.equal(setAsideEntry.sourceTitle, "Fractions quiz");
  assert.equal(setAsideEntry.countsYear, false);
  assert.equal(setAsideEntry.percent, 40);
  assert.equal(setAsideEntry.setAside.reason, "Student was absent for this quiz");
  assert.equal(setAsideEntry.setAside.byName, "Nadia Saleh");
  assert.equal(setAsideEntry.setAside.id, "setaside-doc-1");
  // The live row is still listed alongside the greyed record.
  assert.equal(result.entries[1].setAside, null);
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

test("a missed question shows the chosen and correct answers with their option text", async () => {
  const { service } = makeHarness({
    rows: [
      row({
        questions: [
          {
            questionKey: "Which sentence uses a comma correctly?",
            isCorrect: false,
            chosenOption: "D",
            correctAnswer: "B",
            options: [
              { label: "B", text: "Yes, I will come." },
              { label: "D", text: "Yes I, will come." },
            ],
          },
          { questionKey: "Typed answer", isCorrect: false, chosenOption: "yes", correctAnswer: "no", options: [] },
        ],
      }),
    ],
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

  const [choice, typed] = result.entries[0].missedQuestions;
  assert.equal(choice.chosenOption, "D");
  assert.equal(choice.chosenAnswer, "D. Yes I, will come.");
  assert.equal(choice.correctAnswer, "B. Yes, I will come.");
  assert.equal(typed.chosenAnswer, "yes");
  assert.equal(typed.correctAnswer, "no");
  assert.equal(typed.optionsMissing, false);
});

const historyOf = async (rows) => {
  const { service } = makeHarness({ rows });
  const { entries } = await service.getHistory({
    req,
    classId: ids.class,
    subjectId: ids.subject,
    academicYear: "2026/2027",
    unitKey: "u1",
    standardId: ids.standard,
    studentId: ids.student,
  });
  return entries;
};

test("a true/false answer is not repeated as 'True. True'", async () => {
  const [entry] = await historyOf([
    row({
      questions: [{
        questionKey: "The sun is a star.", isCorrect: false, chosenOption: "False", correctAnswer: "True",
        options: [{ label: "True", text: "True" }, { label: "False", text: "False" }],
      }],
    }),
  ]);
  assert.equal(entry.missedQuestions[0].chosenAnswer, "False");
  assert.equal(entry.missedQuestions[0].correctAnswer, "True");
});

test("each entry also lists the questions the student got right, with their wording", async () => {
  const [entry] = await historyOf([row()]);
  assert.deepEqual(entry.correctQuestions, [{ questionKey: "What is erosion?", questionText: "What is erosion?" }]);
  assert.equal(entry.missedQuestions.length, 1);
});

test("an app-quiz miss lists every option in order with the choice and the answer marked", async () => {
  const [entry] = await historyOf([
    row({
      sourceType: "in_app_quiz",
      questions: [{
        questionKey: "q1", questionNumber: 14, questionType: "multiple_choice",
        questionText: 'Which word is a preposition? "The cat jumped onto the table."',
        isCorrect: false, chosenOption: "A", correctAnswer: "C",
        options: [{ label: "A", text: "cat" }, { label: "B", text: "jumped" }, { label: "C", text: "onto" }, { label: "D", text: "table" }],
      }],
    }),
  ]);
  const [miss] = entry.missedQuestions;
  assert.equal(miss.number, 14);
  assert.deepEqual(
    miss.options.map((option) => [option.label, option.text, option.isChosen, option.isCorrect]),
    [["A", "cat", true, false], ["B", "jumped", false, false], ["C", "onto", false, true], ["D", "table", false, false]]
  );
  assert.equal(miss.chosenAnswer, "A. cat");
  assert.equal(miss.correctAnswer, "C. onto");
  assert.equal(miss.isBlank, false);
  assert.equal(miss.optionsMissing, false);
});

test("a Google Form miss stores words, not letters; the options still get A, B, C, D and the marks", async () => {
  const [entry] = await historyOf([
    row({
      sourceType: "google_form",
      sourceId: ids.form,
      questions: [{
        questionKey: "f1", questionText: "Pick the conjunction: She wanted tea, but there was none.",
        questionType: "multiple_choice", isCorrect: false, chosenOption: "wanted", correctAnswer: "but",
        options: [{ label: "", text: "She" }, { label: "", text: "wanted" }, { label: "", text: "but" }, { label: "", text: "none" }],
      }],
    }),
  ]);
  const [miss] = entry.missedQuestions;
  assert.deepEqual(miss.options.map((option) => option.label), ["A", "B", "C", "D"]);
  assert.deepEqual(miss.options.map((option) => option.isChosen), [false, true, false, false]);
  assert.deepEqual(miss.options.map((option) => option.isCorrect), [false, false, true, false]);
  assert.equal(miss.chosenAnswer, "B. wanted");
  assert.equal(miss.correctAnswer, "C. but");
  assert.equal(miss.number, null);
});

test("a live-lesson miss shows letters instead of the stored option ids", async () => {
  const [entry] = await historyOf([
    row({
      sourceType: "live_lesson",
      questions: [{
        questionKey: "slide-1", questionText: "Which is a verb?", isCorrect: false, chosenOption: "table", correctAnswer: "run",
        options: [{ label: "opt_9f2", text: "run" }, { label: "opt_1c7", text: "table" }],
      }],
    }),
  ]);
  const [miss] = entry.missedQuestions;
  assert.deepEqual(miss.options.map((option) => [option.label, option.isChosen, option.isCorrect]), [["A", false, true], ["B", true, false]]);
  assert.equal(miss.chosenAnswer, "B. table");
});

test("a reading lesson question shows its own text, never its id", async () => {
  const { service } = makeHarness({
    rows: [row({
      sourceType: "reading_lesson",
      sourceId: "assignment-1",
      questions: [{
        questionKey: "507f1f77bcf86cd799439099", isCorrect: false, questionType: "multiple_choice", questionNumber: 2,
        questionText: "Where did Mina go?", chosenOption: "Home", correctAnswer: "The shelter",
        options: [{ label: "A", text: "Home" }, { label: "B", text: "The shelter" }],
      }],
    })],
  });
  const history = await service.getHistory({
    req, classId: ids.class, subjectId: ids.subject, academicYear: "2026/2027", unitKey: "u1",
    standardId: ids.standard, studentId: ids.student,
  });
  const shown = JSON.stringify(history.entries[0]);
  assert.match(shown, /Where did Mina go\?/);
  assert.match(shown, /A\. Home/);
  assert.match(shown, /B\. The shelter/);
  assert.doesNotMatch(shown, /"questionText":"507f/);
});

test("a blank answer is flagged, and missing options or typed answers are told apart", async () => {
  const [entry] = await historyOf([
    row({
      questions: [
        { questionKey: "blank", isCorrect: false, chosenOption: null, correctAnswer: "B", questionType: "multiple_choice",
          options: [{ label: "A", text: "x" }, { label: "B", text: "y" }] },
        { questionKey: "old-import", isCorrect: false, chosenOption: "C", correctAnswer: "B", questionType: "multiple_choice", options: [] },
        { questionKey: "short", isCorrect: false, chosenOption: "the cat", correctAnswer: "onto", questionType: "short_answer", options: [] },
      ],
    }),
  ]);
  const [blank, oldImport, short] = entry.missedQuestions;
  assert.equal(blank.isBlank, true);
  assert.equal(blank.chosenAnswer, "");
  assert.equal(blank.options.find((option) => option.isCorrect).label, "B");
  assert.equal(oldImport.optionsMissing, true);
  assert.equal(oldImport.options.length, 0);
  assert.equal(oldImport.chosenAnswer, "C");
  assert.equal(short.optionsMissing, false);
  assert.equal(short.chosenAnswer, "the cat");
  assert.equal(short.correctAnswer, "onto");
});
