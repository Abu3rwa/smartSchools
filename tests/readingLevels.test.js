import assert from "node:assert/strict";
import test from "node:test";

import Class from "../models/Class.js";
import ReadingCompletion from "../models/ReadingCompletion.js";
import ReadingFluencyAttempt from "../models/ReadingFluencyAttempt.js";
import ReadingModelAudio from "../models/ReadingModelAudio.js";
import SimplifiedText from "../models/SimplifiedText.js";
import Student from "../models/Student.js";
import StudentReadingProfile from "../models/StudentReadingProfile.js";
import VocabWord from "../models/VocabWord.js";
import VocabWordSource from "../models/VocabWordSource.js";
import WordAudio from "../models/WordAudio.js";
import {
  buildLevelledReadingCsvTemplate,
  buildReadingCsvTemplate,
  parseReadingCsv
} from "../client/src/pages/teacher/reading/ReadingTextsListPage/readingCsvImport.js";
import readingRoutes from "../routes/readingRoutes.js";
import {
  createReadingFromCsv,
  getSimplifiedForStudent,
  updateReading
} from "../services/readingAssistantService.js";
import { buildSuggestedLevelSummary } from "../services/readingLevels.js";
import {
  buildLevelsForTextDocument,
  buildReadingLevels,
  readingBlocksFor
} from "../utils/readingBlocks.js";
import { closestVersion, recommendedWordCount } from "../services/readingGate/settings.js";

const schoolId = "507f1f77bcf86cd799439101";
const teacherId = "507f1f77bcf86cd799439102";
const studentId = "507f1f77bcf86cd799439103";
const classId = "507f1f77bcf86cd799439104";
const textId = "507f1f77bcf86cd799439106";

const query = (value) => {
  const chain = {
    select: () => chain,
    sort: () => chain,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  };
  return chain;
};

const meaning = (original, definition) => ({ original, simple: "", definition });
const LEVELS = [
  { level: 3, text: "The bird is small.", vocabularySubstitutions: [meaning("bird", "an animal that flies")] },
  { level: 4, text: "The bird is very small.", vocabularySubstitutions: [] },
  { level: 5, text: "The sparrow is a tiny bird.", vocabularySubstitutions: [meaning("bird", "a feathered animal")] }
];
const payload = (changes = {}) => ({
  title: "The Bird",
  originalText: LEVELS[2].text,
  vocabularySubstitutions: LEVELS[2].vocabularySubstitutions,
  questions: [{ type: "short_answer", question: "What is small?", prompt: "", order: 1 }],
  levels: LEVELS,
  ...changes
});

/** Real Mongoose documents, so what the schema keeps is part of the test. */
const imported = async (t, changes) => {
  let saved;
  t.mock.method(SimplifiedText, "create", async (document) => {
    saved = new SimplifiedText({ ...document, _id: textId });
    await saved.validate();
    return saved;
  });
  await createReadingFromCsv(schoolId, teacherId, payload(changes));
  return saved;
};

const openAs = async (t, text, { grade = null, measured } = {}) => {
  t.mock.method(SimplifiedText, "findOne", () => query(text));
  t.mock.method(StudentReadingProfile, "findOne", () => query(
    measured === undefined ? null : { currentReadingLevel: measured }
  ));
  t.mock.method(ReadingCompletion, "find", () => query([]));
  t.mock.method(ReadingFluencyAttempt, "find", () => query([]));
  t.mock.method(Student, "findOne", () => query({ currentClass: grade === null ? null : classId }));
  t.mock.method(Class, "findOne", () => query(grade === null ? null : { grade }));
  for (const model of [VocabWord, VocabWordSource, WordAudio]) t.mock.method(model, "find", () => query([]));
  return getSimplifiedForStudent(textId, studentId, schoolId);
};

test("an imported reading keeps every level with its own words, and one set of questions", async (t) => {
  const reading = await imported(t);
  assert.deepEqual(reading.simplifiedVersions.map((version) => version.targetLevel), [3, 4, 5]);
  assert.deepEqual(reading.simplifiedVersions.map((version) => version.simplifiedText), LEVELS.map(({ text }) => text));
  assert.equal(reading.simplifiedVersions[0].vocabularySubstitutions[0].definition, "an animal that flies");
  assert.equal(reading.originalText, LEVELS[2].text);
  assert.equal(reading.criticalThinkingQuestions.length, 1);
});

test("a CSV without levels is stored as before", async (t) => {
  const reading = await imported(t, { levels: undefined });
  assert.equal(reading.simplifiedVersions.length, 0);
  assert.equal(reading.originalText, LEVELS[2].text);
});

test("both templates the page offers can be imported", async (t) => {
  const create = async (csv) => {
    const parsed = parseReadingCsv(csv);
    return imported(t, { ...parsed, questions: parsed.questions });
  };
  const levelled = await create(buildLevelledReadingCsvTemplate());
  assert.deepEqual(levelled.simplifiedVersions.map((version) => version.targetLevel), [3, 4, 5]);
  assert.equal(levelled.comprehensionQuestions.length, 2);
  for (const version of levelled.simplifiedVersions) {
    assert.deepEqual(version.sections.map((section) => section.title), ["A Small Discovery", "A Kind Choice"]);
    assert.equal(version.sections.map((section) => section.text).join("\n\n"), version.simplifiedText);
  }
  const single = await create(buildReadingCsvTemplate());
  assert.equal(single.simplifiedVersions.length, 0);
  assert.deepEqual(single.sections.map((section) => section.title), ["A Small Discovery", "A Kind Choice"]);
});

test("level mistakes are refused", async (t) => {
  const refuse = (levels, pattern) => assert.rejects(imported(t, { levels }), (error) => {
    assert.equal(error.statusCode, 400);
    assert.match(error.message, pattern);
    return true;
  });
  await refuse([LEVELS[2]], /at least two levels/);
  await refuse([{ ...LEVELS[0], level: 13 }, LEVELS[2]], /from 1 to 12/);
  await refuse([{ ...LEVELS[0], level: 5 }, LEVELS[2]], /twice/);
  await refuse([{ ...LEVELS[0], text: " " }, LEVELS[2]], /needs a passage/);
  await refuse([{ ...LEVELS[0], text: LEVELS[2].text }, LEVELS[2]], /same passage/);
  await refuse([LEVELS[0], LEVELS[1]], /must be the highest level/);
  await refuse([{ ...LEVELS[1], vocabularySubstitutions: [meaning("whale", "a sea animal")] }, LEVELS[2]], /not found in the level 4 passage/);
});

test("a student opens the level closest to their class grade, and can see the others", async (t) => {
  const text = await imported(t);
  for (const [grade, level] of [[5, 5], [4, 4], [1, 3], [9, 5]]) {
    const view = await openAs(t, text, { grade });
    assert.equal(view.targetLevel, level);
    assert.equal(view.simplifiedContent, LEVELS.find((item) => item.level === level).text);
    assert.equal(view.levelIsRecommended, true);
    assert.deepEqual(view.readingLevels.map((item) => item.targetLevel), [3, 4, 5]);
  }
});

test("a measured level comes before the class grade; with neither, nothing is marked For you", async (t) => {
  const text = await imported(t);
  assert.equal((await openAs(t, text, { grade: 5, measured: 3 })).targetLevel, 3);
  const unknown = await openAs(t, text);
  assert.equal(unknown.targetLevel, 5);
  assert.equal(unknown.levelIsRecommended, false);
  // A profile that only holds a quiz score has no level yet.
  assert.equal((await openAs(t, text, { grade: 4, measured: null })).targetLevel, 4);
});

test("the word meaning a student sees is the one written for their level", async (t) => {
  const text = await imported(t);
  const definitionFor = async (grade) => (await openAs(t, text, { grade })).vocabularySubstitutions
    .find((item) => item.original === "bird").definition;
  assert.equal(await definitionFor(3), "an animal that flies");
  assert.equal(await definitionFor(5), "a feathered animal");
  const view = await openAs(t, text, { grade: 5 });
  assert.equal(view.levelsAreTeacherWritten, true);
  assert.deepEqual(
    view.readingLevels.map((level) => level.vocabularySubstitutions.map((item) => item.definition)),
    [["an animal that flies"], ["an animal that flies"], ["a feathered animal"]]
  );
});

test("a word explained in one level is not offered in a level that does not have it", async (t) => {
  const text = await imported(t, {
    levels: [LEVELS[0], { ...LEVELS[2], vocabularySubstitutions: [] }],
    vocabularySubstitutions: [meaning("sparrow", "a common bird")]
  });
  const view = await openAs(t, text, { grade: 3 });
  assert.deepEqual(view.vocabularySubstitutions.map((item) => item.original), ["bird"]);
  assert.deepEqual(view.readingLevels[1].vocabularySubstitutions.map((item) => item.original).sort(), ["bird", "sparrow"]);
});

test("older AI versions still open, at the version nearest the class grade", async (t) => {
  const text = new SimplifiedText({
    _id: textId, school: schoolId, title: "Old", originalText: "The original.",
    simplifiedVersions: [6, 8, 10].map((targetLevel) => ({ targetLevel, simplifiedText: `Version ${targetLevel}.` }))
  });
  assert.equal((await openAs(t, text, { grade: 5 })).simplifiedContent, "Version 6.");
  assert.equal((await openAs(t, text)).simplifiedContent, "Version 8.");
});

const edit = async (t, reading, changes) => {
  t.mock.method(SimplifiedText, "findOne", () => query(reading));
  t.mock.method(reading, "save", async () => reading);
  t.mock.method(ReadingModelAudio, "find", () => query([]));
  t.mock.method(ReadingModelAudio, "deleteMany", async () => ({ deletedCount: 0 }));
  await updateReading(textId, schoolId, teacherId, false, { ...payload({ levels: undefined }), ...changes });
  return reading.simplifiedVersions.map((version) => version.simplifiedText);
};

test("editing the main passage keeps the teacher's other levels", async (t) => {
  const reading = await imported(t);
  const texts = await edit(t, reading, { originalText: "The sparrow is a very tiny bird." });
  assert.deepEqual(texts, [LEVELS[0].text, LEVELS[1].text, "The sparrow is a very tiny bird."]);
  assert.equal(reading.simplifiedVersions[0].vocabularySubstitutions.length, 1);
  // It is still known as the main level, so a second edit works the same way.
  assert.equal((await edit(t, reading, { originalText: "One tiny bird." }))[2], "One tiny bird.");
});

test("another level can be edited, and keeps only the words still in it", async (t) => {
  const reading = await imported(t);
  const texts = await edit(t, reading, { levelTexts: [{ level: 3, text: "It is small." }] });
  assert.deepEqual(texts, ["It is small.", LEVELS[1].text, LEVELS[2].text]);
  assert.equal(reading.simplifiedVersions[0].vocabularySubstitutions.length, 0);
  await assert.rejects(edit(t, reading, { levelTexts: [{ level: 3, text: "" }] }), /Level 3 needs a passage/);
});

test("AI versions are still cleared when their passage changes", async (t) => {
  const reading = await imported(t, { levels: undefined });
  reading.simplifiedVersions = [{ targetLevel: 6, simplifiedText: "An AI version." }];
  assert.deepEqual(await edit(t, reading, {}), ["An AI version."]);
  assert.deepEqual(await edit(t, reading, { originalText: "A new bird." }), []);
});

const SECTIONS = {
  3: [{ order: 1, title: "Start", text: "A small bird." }, { order: 2, title: "", text: "It flies." }],
  5: [{ order: 1, title: "The start", text: "A tiny sparrow." }, { order: 2, title: "The end", text: "It flies away." }]
};
const joined = (level) => SECTIONS[level].map((section) => section.text).join("\n\n");
const withSections = () => ({
  originalText: joined(5),
  sections: SECTIONS[5],
  vocabularySubstitutions: [],
  levels: [3, 5].map((level) => ({ level, text: joined(level), sections: SECTIONS[level], vocabularySubstitutions: [] }))
});

test("students see the section titles of the level they read, and read aloud uses the same sections", async (t) => {
  const text = await imported(t, withSections());
  const view = await openAs(t, text, { grade: 5 });
  assert.deepEqual(view.readingLevels.map((level) => level.sections), [SECTIONS[3], SECTIONS[5]]);
  const blocks = (levels) => levels.map((level) => readingBlocksFor(level).map(({ key, title }) => [key, title]));
  assert.deepEqual(blocks(buildLevelsForTextDocument(text)), [
    [["s-1", "Start"], ["s-2", ""]],
    [["s-1", "The start"], ["s-2", "The end"]]
  ]);
  assert.deepEqual(blocks(buildReadingLevels(view)), blocks(buildLevelsForTextDocument(text)));
});

test("an edit keeps every level's section titles, and can change them", async (t) => {
  const reading = await imported(t, withSections());
  const titles = () => reading.simplifiedVersions.map((version) => version.sections.map((section) => section.title));
  const same = { originalText: undefined, sections: SECTIONS[5], vocabularySubstitutions: [] };
  await edit(t, reading, same);
  assert.deepEqual(titles(), [["Start", ""], ["The start", "The end"]]);
  const texts = await edit(t, reading, {
    ...same,
    sections: [{ order: 1, title: "New", text: "A tiny sparrow." }, SECTIONS[5][1]],
    levelTexts: [{ level: 3, sections: [SECTIONS[3][0], { order: 2, title: "Last", text: "It can fly." }] }]
  });
  assert.deepEqual(titles(), [["Start", "Last"], ["New", "The end"]]);
  assert.equal(texts[0], "A small bird.\n\nIt can fly.");
});

test("a level without sections stays plain text after an edit", async (t) => {
  const reading = await imported(t);
  await edit(t, reading, { sections: [{ order: 1, title: "", text: LEVELS[2].text }] });
  assert.deepEqual(reading.simplifiedVersions.map((version) => version.sections.length), [0, 0, 0]);
  await assert.rejects(imported(t, {
    levels: [{ ...LEVELS[0], sections: [{ order: 2, title: "", text: LEVELS[0].text }] }, LEVELS[2]]
  }), /Level 3: Section orders must start at 1/);
});

test("between two equally near levels the easier one wins, for the page and the timer", () => {
  const versions = [{ targetLevel: 6, simplifiedText: "a b c" }, { targetLevel: 4, simplifiedText: "a" }];
  assert.equal(closestVersion(versions, 5).targetLevel, 4);
  assert.equal(recommendedWordCount({ originalText: "a b c", simplifiedVersions: versions }, 5), 1);
});

test("suggested level uses the last three results and both score thresholds", async (t) => {
  t.mock.method(ReadingCompletion, "find", () => query([
    { assignment: "a-1", level: 4, correctCount: 9, totalCount: 10, completedAt: new Date("2026-01-08") },
    { assignment: "a-2", level: 4, correctCount: 9, totalCount: 10, completedAt: new Date("2026-01-07") },
    { assignment: "a-3", level: 4, correctCount: 9, totalCount: 10, completedAt: new Date("2026-01-06") },
    { assignment: "a-4", level: 5, correctCount: 9, totalCount: 10, completedAt: new Date("2026-01-05") },
    { assignment: "a-5", level: 5, correctCount: 9, totalCount: 10, completedAt: new Date("2026-01-04") },
  ]));
  t.mock.method(ReadingFluencyAttempt, "find", () => query([
    { assignment: "a-1", level: 4, accuracy: 96, createdAt: new Date("2026-01-08") },
    { assignment: "a-2", level: 4, accuracy: 95, createdAt: new Date("2026-01-07") },
    { assignment: "a-3", level: 4, accuracy: 96, createdAt: new Date("2026-01-06") },
  ]));

  const summary = await buildSuggestedLevelSummary({ schoolId, studentId });

  assert.equal(summary.suggestedLevel, 4);
  assert.equal(summary.insufficientData, false);
  assert.equal(summary.levels.find((row) => row.level === 4)?.eligible, true);
  assert.equal(summary.levels.find((row) => row.level === 5)?.enoughResults, false);
});

test("suggested level reports not-enough-data when every level has fewer than three results", async (t) => {
  t.mock.method(ReadingCompletion, "find", () => query([
    { assignment: "a-1", level: 3, correctCount: 10, totalCount: 10, completedAt: new Date("2026-01-08") },
    { assignment: "a-2", level: 3, correctCount: 9, totalCount: 10, completedAt: new Date("2026-01-07") },
  ]));
  t.mock.method(ReadingFluencyAttempt, "find", () => query([]));

  const summary = await buildSuggestedLevelSummary({ schoolId, studentId });

  assert.equal(summary.suggestedLevel, null);
  assert.equal(summary.insufficientData, true);
});

test("the level check and the upload page have no address any more", () => {
  const paths = readingRoutes.stack.map((layer) => layer.route?.path).filter(Boolean);
  for (const gone of ["/upload-text", "/assess-level", "/student-level/:studentId"]) assert.ok(!paths.includes(gone));
  for (const kept of ["/import-csv", "/assignments", "/simplify/:textId", "/evaluate-answer"]) assert.ok(paths.includes(kept));
});
