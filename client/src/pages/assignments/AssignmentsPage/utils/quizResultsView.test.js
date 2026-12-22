import test from "node:test";
import assert from "node:assert/strict";
import {
  filterStudents,
  overviewStats,
  resultTone,
  sortStudents,
} from "./quizResultsView.js";

const students = [
  { id: "1", fullName: "Zaid", status: "submitted", score: 8 },
  { id: "2", fullName: "Amal", status: "needs_review", score: null },
  { id: "3", fullName: "Basil", status: "not_started", score: null },
  { id: "4", fullName: "Dina", status: "needs_review", score: 3 },
];

test("sortStudents orders by name without mutating the source", () => {
  const sorted = sortStudents(students, "name");
  assert.deepEqual(sorted.map((student) => student.id), ["2", "3", "4", "1"]);
  assert.equal(students[0].id, "1");
});

test("sortStudents orders scores with unscored rows last", () => {
  assert.deepEqual(sortStudents(students, "score_low").map((student) => student.id), ["4", "1", "2", "3"]);
  assert.deepEqual(sortStudents(students, "score_high").map((student) => student.id), ["1", "4", "2", "3"]);
});

test("filterStudents selects needs review and not started", () => {
  assert.deepEqual(filterStudents(students, "needs_review").map((student) => student.id), ["2", "4"]);
  assert.deepEqual(filterStudents(students, "not_started").map((student) => student.id), ["3"]);
  assert.equal(filterStudents(students, "all").length, 4);
});

test("resultTone only allows supported result classes", () => {
  for (const tone of ["correct", "partial", "wrong", "pending", "unanswered"]) {
    assert.equal(resultTone(tone), tone);
  }
  assert.equal(resultTone("unknown"), "unanswered");
  assert.equal(resultTone(undefined), "unanswered");
});

test("overviewStats counts the class and averages scored work only", () => {
  const rows = students.map((student) => ({ ...student, maxScore: 10 }));
  assert.deepEqual(overviewStats(rows), { submitted: 3, notStarted: 1, needsReview: 2, average: 55 });
  assert.deepEqual(overviewStats([]), { submitted: 0, notStarted: 0, needsReview: 0, average: null });
});
