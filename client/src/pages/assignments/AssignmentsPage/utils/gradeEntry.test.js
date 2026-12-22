import test from "node:test";
import assert from "node:assert/strict";
import {
  getChangedStudentIds,
  getMarkState,
  getRowMaxMarks,
  isMarkError,
  summarizeGradeEntry,
} from "./gradeEntry.js";

const assignment = { maxMarks: 10 };
const students = ["a", "b", "c", "d", "e"].map((id) => ({ id }));

test("a mark is valid from zero up to the maximum, decimals included", () => {
  for (const marks of [0, "0", "7.5", 10, "10"]) {
    assert.equal(getMarkState({ marks }, 10), "valid");
  }
  assert.equal(getMarkState({ marks: "-1" }, 10), "negative");
  assert.equal(getMarkState({ marks: "10.5" }, 10), "aboveMax");
  assert.equal(getMarkState({ marks: "" }, 10), "blank");
  assert.equal(getMarkState(undefined, 10), "blank");
});

test("text the number field cannot read is an error, not a blank mark", () => {
  const state = getMarkState({ marks: "", marksUnreadable: true }, 10);
  assert.equal(state, "notNumber");
  assert.equal(isMarkError(state), true);
  assert.equal(isMarkError("blank"), false);
});

test("a row keeps the maximum its mark was saved with", () => {
  assert.equal(getRowMaxMarks({ maxMarks: 20 }, assignment), 20);
  assert.equal(getRowMaxMarks({}, assignment), 10);
  assert.equal(getRowMaxMarks(undefined, {}), 10);
});

test("the count leaves out excused students and does not count invalid marks", () => {
  const summary = summarizeGradeEntry(
    students,
    {
      a: { marks: 0 },
      b: { marks: "12" },
      c: { marks: "" },
      d: { marks: "", excused: true },
    },
    assignment,
  );
  assert.deepEqual(summary, {
    total: 4,
    graded: 1,
    ungradedIds: ["b", "c", "e"],
    invalidIds: ["b"],
  });
});

test("only real changes count as unsaved", () => {
  const saved = {
    a: { marks: 8, remarks: "Good" },
    b: { marks: "", remarks: "" },
    c: { marks: 5, remarks: "" },
    d: { marks: "", remarks: "" },
    e: { marks: "", remarks: "" },
  };
  assert.deepEqual(
    getChangedStudentIds(
      {
        a: { marks: "8.0", remarks: "Good " },
        b: { marks: "0", remarks: "" },
        c: { marks: "", remarks: "" },
        d: { marks: "", remarks: "", excused: true },
        e: { marks: "", remarks: "", marksUnreadable: true },
      },
      saved,
    ),
    ["b", "c", "e"],
  );
  assert.deepEqual(getChangedStudentIds(saved, saved), []);
});

test("a remark on its own is an unsaved change", () => {
  assert.deepEqual(
    getChangedStudentIds({ a: { marks: 8, remarks: "New" } }, { a: { marks: 8 } }),
    ["a"],
  );
});
