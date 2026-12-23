import test from "node:test";
import assert from "node:assert/strict";
import { filterSupportWork, supportWorkInScope } from "./supportWork.js";

const items = [
  { id: "1", title: "Conjunctions practice", classId: "z", className: "Grade 5-Z", subjectId: "ela", subjectName: "English", sentAt: "2026-12-23T08:00:00", dueDate: "2027-01-03T08:00:00" },
  { id: "2", title: "Quick check", classId: "z", className: "Grade 5-Z", subjectId: "ela", subjectName: "English", sentAt: "2026-12-23T08:00:00", dueDate: null },
  { id: "3", title: "Commas", classId: "r", className: "Grade 5-R", subjectId: "ela", subjectName: "English", sentAt: "2026-11-02T08:00:00" },
];
const ids = (list) => list.map((item) => item.id);

test("the chosen class and subject limit the list and its count", () => {
  assert.deepEqual(ids(supportWorkInScope(items, { classId: "z", subjectId: "" })), ["1", "2"]);
  assert.deepEqual(ids(supportWorkInScope(items, { classId: "z", subjectId: "math" })), []);
  assert.deepEqual(ids(supportWorkInScope(items, {})), ["1", "2", "3"]);
});

test("a month matches the due date, or the day it was sent when there is none", () => {
  assert.deepEqual(ids(filterSupportWork(items, { month: 1 })), ["1"]);
  assert.deepEqual(ids(filterSupportWork(items, { month: 12 })), ["2"]);
  assert.deepEqual(ids(filterSupportWork(items, { month: "" })), ["1", "2", "3"]);
});

test("search looks at the title, class and subject", () => {
  assert.deepEqual(ids(filterSupportWork(items, { search: " COMMAS " })), ["3"]);
  assert.deepEqual(ids(filterSupportWork(items, { search: "5-z" })), ["1", "2"]);
});
