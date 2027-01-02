import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";

import { getSimplifiedForCurrentStudent } from "../controllers/readingController.js";
import ReadingAssignment from "../models/ReadingAssignment.js";
import ReadingAnswerDraft from "../models/ReadingAnswerDraft.js";
import ReadingCompletion from "../models/ReadingCompletion.js";
import ReadingModelAudio from "../models/ReadingModelAudio.js";
import ReadingProgressState from "../models/ReadingProgressState.js";
import SimplifiedText from "../models/SimplifiedText.js";
import Standard from "../models/Standard.js";
import Student from "../models/Student.js";
import StudentReadingProfile from "../models/StudentReadingProfile.js";
import VocabWord from "../models/VocabWord.js";
import WordAudio from "../models/WordAudio.js";
import {
  createAssignment,
  createReadingFromCsv,
  getAssignmentResults,
  getAssignmentsForStudent,
  getAssignmentsForTeacher,
  updateAssignmentEvidenceUse,
  updateReading
} from "../services/readingAssistantService.js";

const schoolId = "507f1f77bcf86cd799439301";
const teacherId = "507f1f77bcf86cd799439302";
const studentId = "507f1f77bcf86cd799439303";
const textId = "507f1f77bcf86cd799439304";
const checkId = "507f1f77bcf86cd799439311";
const thinkId = "507f1f77bcf86cd799439312";

const query = (value) => {
  const chain = {
    populate: () => chain,
    select: () => chain,
    sort: () => chain,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  };
  return chain;
};

const mockStandards = (t, ...active) => {
  const asked = [];
  t.mock.method(Standard, "find", (filter) => {
    asked.push(filter);
    return query(active.filter((code) => filter.code.$in.includes(code)).map((code) => ({ code })));
  });
  return asked;
};

const questions = (checkCode, thinkCode) => [
  {
    _id: checkId, type: "multiple_choice", question: "Color?", options: ["Blue", "Red"], correctIndex: 0, order: 1,
    ...(checkCode === undefined ? {} : { standardCode: checkCode })
  },
  {
    _id: thinkId, type: "short_answer", question: "Why?", order: 2,
    ...(thinkCode === undefined ? {} : { standardCode: thinkCode })
  }
];
const payload = (...codes) => ({ title: "Sky", originalText: "The sky is blue.", questions: questions(...codes) });

const saved = () => ({
  _id: textId, school: schoolId, createdBy: teacherId, title: "Sky", originalText: "The sky is blue.", language: "en",
  simplifiedVersions: [],
  comprehensionQuestions: [{ ...questions("RL.5.1")[0] }],
  criticalThinkingQuestions: [{ ...questions(undefined, "RL.5.2")[1] }],
  save() { return Promise.resolve(this); }
});

const mockSaved = (t) => {
  t.mock.method(SimplifiedText, "findOne", () => query(saved()));
  t.mock.method(ReadingModelAudio, "deleteMany", async () => ({ deletedCount: 0 }));
};

const codesOf = (reading) => [
  reading.comprehensionQuestions[0].standardCode, reading.criticalThinkingQuestions[0].standardCode
];

test("an imported reading keeps its codes, checked against the school's active standards", async (t) => {
  const asked = mockStandards(t, "RL.5.1", "RL.5.2");
  t.mock.method(SimplifiedText, "create", async (document) => document);
  assert.deepEqual(codesOf(await createReadingFromCsv(schoolId, teacherId, payload(" rl.5.1 ", "RL.5.2"))), ["RL.5.1", "RL.5.2"]);
  assert.equal(asked[0].school, schoolId);
  assert.equal(asked[0].isActive, true);
});

test("an unknown code stops the import and names the question and the code", async (t) => {
  mockStandards(t, "RL.5.1");
  const create = t.mock.method(SimplifiedText, "create", async (document) => document);
  await assert.rejects(
    createReadingFromCsv(schoolId, teacherId, payload("RL.5.1", "RL.9.9")),
    (error) => error.statusCode === 400 && /Question 2/.test(error.message) && /RL\.9\.9/.test(error.message)
  );
  assert.equal(create.mock.callCount(), 0);
});

test("a reading without codes never looks up standards", async (t) => {
  const asked = mockStandards(t);
  t.mock.method(SimplifiedText, "create", async (document) => document);
  await createReadingFromCsv(schoolId, teacherId, payload());
  assert.equal(asked.length, 0);
});

test("codes survive an edit, even from a page that does not send them, and can be cleared", async (t) => {
  mockStandards(t);
  mockSaved(t);
  const edit = (...codes) => updateReading(textId, schoolId, teacherId, false, payload(...codes));
  // No standard is active here, as after archiving, and the saved codes still pass.
  assert.deepEqual(codesOf(await edit("RL.5.1", "RL.5.2")), ["RL.5.1", "RL.5.2"]);
  assert.deepEqual(codesOf(await edit()), ["RL.5.1", "RL.5.2"]);
  assert.deepEqual(codesOf(await edit("", "")), ["", ""]);
  await assert.rejects(edit("RL.5.7", "RL.5.2"), (error) => error.statusCode === 400 && /RL\.5\.7/.test(error.message));
});

test("a student never receives a code or the right answer", async (t) => {
  const document = saved();
  t.mock.method(Student, "findOne", () => query({ _id: studentId }));
  t.mock.method(SimplifiedText, "findOne", () => query({ ...document, toObject: () => ({ ...document }) }));
  t.mock.method(StudentReadingProfile, "findOne", () => query(null));
  t.mock.method(ReadingAssignment, "findOne", () => query({
    _id: "a1", text: textId, isPublished: true, evidenceUse: "reported_level"
  }));
  t.mock.method(ReadingCompletion, "findOne", () => query(null));
  t.mock.method(ReadingAnswerDraft, "findOne", () => query(null));
  t.mock.method(ReadingProgressState, "findOne", () => query(null));
  t.mock.method(VocabWord, "find", () => query([]));
  t.mock.method(WordAudio, "find", () => query([]));
  let body = null;
  let failure = null;
  const res = { status: () => res, json: (value) => { body = value; return res; } };
  getSimplifiedForCurrentStudent({
    user: { _id: teacherId, role: "student" }, schoolId, headers: {}, params: { textId },
    query: { assignmentId: "a1" }, body: {}, academicYear: "2026-2027"
  }, res, (error) => { failure = error; });
  for (let turn = 0; turn < 200 && !body && !failure; turn += 1) await tick();
  assert.equal(failure, null);
  assert.equal(body.data.comprehensionQuestions.length, 1);
  assert.equal(body.data.criticalThinkingQuestions.length, 1);
  assert.doesNotMatch(JSON.stringify(body), /standardCode|correctIndex|RL\.5|evidenceUse/);
});

const mockAssign = (t) => {
  t.mock.method(SimplifiedText, "findOne", () => query(saved()));
  t.mock.method(Student, "find", () => query([{ _id: studentId }]));
  return t.mock.method(ReadingAssignment, "create", async (document) => ({ ...document, populate: async () => document }));
};
const assign = (extra) => createAssignment(schoolId, { textId, studentIds: [studentId], ...extra }, teacherId);

test("a new assignment is teaching status only unless the teacher chose more", async (t) => {
  mockAssign(t);
  assert.equal((await assign({})).evidenceUse, "teaching_only");
  assert.equal((await assign({ evidenceUse: "reported_level" })).evidenceUse, "reported_level");
  assert.equal(new ReadingAssignment({}).evidenceUse, "teaching_only");
});

test("any other choice is refused and nothing is assigned", async (t) => {
  const create = mockAssign(t);
  for (const evidenceUse of ["off", "", null, { $ne: 1 }]) {
    await assert.rejects(assign({ evidenceUse }), (error) => error.statusCode === 400);
  }
  assert.equal(create.mock.callCount(), 0);
});

test("the owner or an admin can change the choice later, and nobody else", async (t) => {
  const assignment = { _id: "a1", assignedBy: teacherId, saves: 0, save() { this.saves += 1; return Promise.resolve(this); } };
  const filters = [];
  t.mock.method(ReadingAssignment, "findOne", (filter) => { filters.push(filter); return query(assignment); });
  const change = (user, isAdmin, evidenceUse) => updateAssignmentEvidenceUse(schoolId, "a1", user, isAdmin, { evidenceUse });

  await assert.rejects(change(studentId, false, "reported_level"), (error) => error.statusCode === 403);
  await assert.rejects(change(teacherId, false, undefined), (error) => error.statusCode === 400);
  assert.equal(assignment.saves, 0);
  assert.deepEqual(await change(teacherId, false, "reported_level"), { _id: "a1", evidenceUse: "reported_level" });
  assert.equal((await change(studentId, true, "teaching_only")).evidenceUse, "teaching_only");
  assert.equal(assignment.saves, 2);
  filters.forEach((filter) => assert.equal(filter.school, schoolId));
});

test("a missing assignment is a 404", async (t) => {
  t.mock.method(ReadingAssignment, "findOne", () => query(null));
  await assert.rejects(
    updateAssignmentEvidenceUse(schoolId, "a1", teacherId, true, { evidenceUse: "teaching_only" }),
    (error) => error.statusCode === 404
  );
});

test("teachers see the choice, old assignments read as teaching only, and students never see it", async (t) => {
  const assignments = [{ _id: "a1", text: {}, students: [] }, { _id: "a2", text: {}, students: [], evidenceUse: "reported_level" }];
  t.mock.method(ReadingAssignment, "find", () => query(assignments));
  t.mock.method(ReadingAssignment, "findOne", () => query(assignments[0]));
  t.mock.method(ReadingCompletion, "find", () => query([]));
  t.mock.method(ReadingProgressState, "find", () => query([]));
  t.mock.method(Student, "find", () => query([]));
  assert.deepEqual((await getAssignmentsForTeacher(schoolId)).map((item) => item.evidenceUse), ["teaching_only", "reported_level"]);
  assert.equal((await getAssignmentResults(schoolId, "a1")).assignment.evidenceUse, "teaching_only");
  assert.doesNotMatch(JSON.stringify(await getAssignmentsForStudent(studentId, schoolId)), /evidenceUse/);
});
