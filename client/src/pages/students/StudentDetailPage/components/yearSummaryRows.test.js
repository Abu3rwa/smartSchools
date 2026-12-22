import assert from "node:assert/strict";
import test from "node:test";
import { buildSubjectTables } from "./yearSummaryRows.js";

const row = (month, category, marks, maxMarks, count = 1) => ({
  subject: "s1", subjectName: "English", month, category, marks, maxMarks, count, semester: month >= 8 ? 1 : 2,
});

test("a year is shown month by month in school order, with totals both ways", () => {
  const [english] = buildSubjectTables([
    row(1, "quiz", 5, 10), row(9, "quiz", 15, 20, 2), row(9, "homework", 8, 10),
  ]);
  assert.deepEqual(english.categories, ["homework", "quiz"]);
  assert.deepEqual(english.months.map(({ month }) => month), [9, 1]);
  assert.deepEqual(english.months[0].total, { count: 3, marks: 23, maxMarks: 30, percent: 77 });
  assert.equal(english.months[1].cells[0], null);
  assert.deepEqual(english.totals.map(({ percent }) => percent), [80, 67]);
  assert.deepEqual(english.total, { count: 4, marks: 28, maxMarks: 40, percent: 70 });
});

test("an empty year has no tables", () => {
  assert.deepEqual(buildSubjectTables([]), []);
});
