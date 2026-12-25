import test from "node:test";
import assert from "node:assert/strict";
import { classLabel, pickScope } from "./teachingScope.js";

const classes = [
  { _id: "c1", name: "5-Z", subjects: [{ _id: "s1" }, { _id: "s2" }] },
  { _id: "c2", name: "4-Z", subjects: [{ _id: "s2" }] }
];

test("the address decides first, then the last class used, then the first one", () => {
  assert.deepEqual(pickScope(classes, { classId: "c2", subjectId: "s2" }, { classId: "c1" }), { classId: "c2", subjectId: "s2" });
  assert.deepEqual(pickScope(classes, {}, { classId: "c1", subjectId: "s2" }), { classId: "c1", subjectId: "s2" });
  assert.deepEqual(pickScope(classes, { classId: "gone" }), { classId: "c1", subjectId: "s1" });
});

test("a subject the new class does not have falls back to one it has", () => {
  assert.deepEqual(pickScope(classes, { classId: "c2", subjectId: "s1" }), { classId: "c2", subjectId: "s2" });
  assert.equal(pickScope([]), null);
});

test("a section is added only when the name does not say it", () => {
  assert.equal(classLabel({ name: "5-Z", section: "Z" }), "5-Z");
  assert.equal(classLabel({ name: "Grade 5-Z", section: "Z" }), "Grade 5-Z");
  assert.equal(classLabel({ name: "5R", section: "R" }), "5R");
  assert.equal(classLabel({ name: "Grade 5", section: "Red" }), "Grade 5 Red");
  assert.equal(classLabel({ name: "Grade 5", section: "A" }), "Grade 5 A");
  assert.equal(classLabel({ name: "Grade 5" }), "Grade 5");
});
