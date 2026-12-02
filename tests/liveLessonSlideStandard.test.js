import assert from "node:assert/strict";
import test from "node:test";
import Standard from "../models/Standard.js";
import {
  resolveImportedSlideStandards,
  validateSlideStandards,
} from "../controllers/liveLessonController.js";

const schoolId = "507f1f77bcf86cd799439012";
const subjectId = "507f1f77bcf86cd799439013";
const localStandardId = "507f1f77bcf86cd799439014";
const foreignStandardId = "507f1f77bcf86cd799439015";

const questionSlide = (question) => ({ type: "question", question });

// The resolver queries Standard twice: once for ids, once for codes. Answer each filter honestly
// so a wrong scope (another school, subject or grade) simply matches nothing.
const mockStandardFind = (t, { idDocs = [], codeDocs = [] } = {}) => {
  const filters = [];
  t.mock.method(Standard, "find", (filter) => {
    filters.push(filter);
    const rows = filter._id ? idDocs : codeDocs;
    return { select: () => ({ lean: () => Promise.resolve(rows) }) };
  });
  return filters;
};

const scopedFilter = (filters) => filters[0];

test("a standard from another school is rejected before the lesson is saved", async (t) => {
  const filters = mockStandardFind(t); // nothing matches: the id is not in this school's scope
  const errors = await validateSlideStandards({
    slides: [questionSlide({ kind: "mcq", prompt: "Pick one.", standardId: foreignStandardId })],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });

  assert.equal(errors.length, 1);
  assert.equal(errors[0].field, "question standard");
  assert.match(errors[0].message, new RegExp(foreignStandardId));
  const filter = scopedFilter(filters);
  assert.equal(filter.school, schoolId, "the lookup is scoped to this school");
  assert.equal(filter.subject, subjectId, "and to the class subject");
  assert.equal(filter.gradeLevel, 5, "and to the class grade");
});

test("a standard in this school, subject and grade is accepted", async (t) => {
  mockStandardFind(t, { idDocs: [{ _id: localStandardId }] });
  const errors = await validateSlideStandards({
    slides: [questionSlide({ kind: "mcq", prompt: "Pick one.", standardId: localStandardId })],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });
  assert.deepEqual(errors, []);
});

test("a lesson with no tagged standards needs no lookup", async (t) => {
  const filters = mockStandardFind(t);
  const errors = await validateSlideStandards({
    slides: [questionSlide({ kind: "mcq", prompt: "Pick one." })],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });
  assert.deepEqual(errors, []);
  assert.equal(filters.length, 0);
});

test("an imported standard code is resolved to the school's standard id", async (t) => {
  mockStandardFind(t, { codeDocs: [{ _id: localStandardId, code: "RL.5.2" }] });
  const question = { kind: "mcq", prompt: "Pick one.", standard: "RL.5.2" };
  const errors = await resolveImportedSlideStandards({
    slides: [questionSlide(question)],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });

  assert.deepEqual(errors, []);
  assert.equal(question.standardId, localStandardId);
  assert.equal("standard" in question, false, "the portable code is not stored on the question");
});

test("an unknown standard code rejects the import and leaves the cell data intact", async (t) => {
  mockStandardFind(t); // no standard owns this code in the scope
  const question = { kind: "mcq", prompt: "Pick one.", standard: "ZZ.9.9" };
  const errors = await resolveImportedSlideStandards({
    slides: [questionSlide(question)],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });

  assert.equal(errors.length, 1);
  assert.equal(errors[0].field, "question_standard");
  assert.equal(question.standardId, undefined);
  assert.equal(question.standard, "ZZ.9.9");
});

test("a Standard: code in the speaker notes tags the question", async (t) => {
  mockStandardFind(t, { codeDocs: [{ _id: localStandardId, code: "RL.5.2" }] });
  const question = { kind: "mcq", prompt: "Pick one." };
  const errors = await resolveImportedSlideStandards({
    slides: [{ type: "question", speakerNotes: "Do this.\nStandard: RL.5.2", question }],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });

  assert.deepEqual(errors, []);
  assert.equal(question.standardId, localStandardId);
  assert.equal("standard" in question, false);
});

test("an explicit question code wins over a conflicting note code", async (t) => {
  mockStandardFind(t, { codeDocs: [{ _id: localStandardId, code: "RL.5.2" }] });
  const question = { kind: "mcq", prompt: "Pick one.", standard: "RL.5.2" };
  const errors = await resolveImportedSlideStandards({
    slides: [{ type: "question", speakerNotes: "Standard: ZZ.9.9", question }],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });

  assert.deepEqual(errors, []);
  assert.equal(question.standardId, localStandardId);
});

test("a variant question inherits the slide note code", async (t) => {
  mockStandardFind(t, { codeDocs: [{ _id: localStandardId, code: "RL.5.2" }] });
  const variantQuestion = { kind: "mcq", prompt: "Easier." };
  const errors = await resolveImportedSlideStandards({
    slides: [{
      type: "question",
      speakerNotes: "Standard: RL.5.2",
      variants: [{ group: "g", question: variantQuestion }],
    }],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });

  assert.deepEqual(errors, []);
  assert.equal(variantQuestion.standardId, localStandardId);
});

test("an unmatched note code is dropped without error or a tag", async (t) => {
  mockStandardFind(t); // nothing matches the note code
  const question = { kind: "mcq", prompt: "Pick one." };
  const errors = await resolveImportedSlideStandards({
    slides: [{ type: "question", speakerNotes: "Standard: ZZ.9.9", question }],
    schoolId,
    subjectId,
    gradeLevel: 5,
  });

  assert.deepEqual(errors, []);
  assert.equal(question.standardId, undefined);
  assert.equal("standard" in question, false);
});
