import assert from "node:assert/strict";
import test from "node:test";

import Grade from "../models/Grade.js";
import GradebookConfig from "../models/GradebookConfig.js";
import logger from "../utils/logger.js";
import {
  gradeTypeFromGradebookCategory,
  normalizeGradebookCategoryKey,
} from "../utils/gradebookCategories.js";
import {
  isGradebookCategoryTest,
  syncGeneralTestGrade,
} from "../services/generalTestGradebookService.js";

const assignment = {
  _id: "507f1f77bcf86cd799439011",
  class: "507f1f77bcf86cd799439021",
  subject: "507f1f77bcf86cd799439031",
  teacher: "507f1f77bcf86cd799439041",
  academicYear: "2026-2027",
  gradebookCategory: "homework",
  title: "Chapter 4 test",
  instructions: "Answer every question.",
  dueDate: new Date("2026-11-20T10:00:00Z"),
  assessmentConfig: { maxMarks: 10, passMarks: 5, resultsVisibility: "immediate" },
};

const releasedEntry = {
  student: "507f1f77bcf86cd799439051",
  status: "released",
  score: 8,
  maxScore: 10,
  submittedAt: new Date("2026-11-21T09:00:00Z"),
};

test("category keys normalise spaces and hyphens", () => {
  assert.equal(normalizeGradebookCategoryKey(" Midterm Exam "), "midterm_exam");
  assert.equal(normalizeGradebookCategoryKey("final-exam"), "final_exam");
  assert.equal(normalizeGradebookCategoryKey(null), "");
});

test("known categories map to their grade types and customs fall back to other", () => {
  assert.equal(gradeTypeFromGradebookCategory("homework"), "homework");
  assert.equal(gradeTypeFromGradebookCategory("test"), "monthly_test");
  assert.equal(gradeTypeFromGradebookCategory("project"), "project");
  assert.equal(gradeTypeFromGradebookCategory("book_club"), "other");
});

test("only assignments with a category are gradebook category tests", () => {
  assert.equal(isGradebookCategoryTest(assignment), true);
  assert.equal(isGradebookCategoryTest({ ...assignment, gradebookCategory: null }), false);
});

test("a withheld or in-progress score never creates a grade", async () => {
  assert.equal(
    await syncGeneralTestGrade({ schoolId: "school-1", assignment, entry: { ...releasedEntry, status: "in_progress" } }),
    null,
  );

  assert.equal(
    await syncGeneralTestGrade({
      schoolId: "school-1",
      assignment,
      entry: { ...releasedEntry, metadata: { pendingReviewCount: 1 } },
    }),
    null,
  );

  const manualRelease = { ...assignment, assessmentConfig: { maxMarks: 10, resultsVisibility: "manual_release" } };
  assert.equal(
    await syncGeneralTestGrade({ schoolId: "school-1", assignment: manualRelease, entry: { ...releasedEntry, status: "submitted" } }),
    null,
  );
});

const noGradebookConfig = (t) =>
  t.mock.method(GradebookConfig, "findOne", () => ({
    sort: () => ({ lean: async () => null }),
  }));

test("a released score writes one grade under the chosen category", async (t) => {
  noGradebookConfig(t);
  t.mock.method(Grade, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  let saved = null;
  t.mock.method(Grade.prototype, "save", async function save() {
    saved = this;
    return this;
  });

  const result = await syncGeneralTestGrade({
    schoolId: "school-1",
    assignment,
    entry: releasedEntry,
  });

  assert.ok(result);
  assert.equal(saved.category, "homework");
  assert.equal(saved.gradeType, "homework");
  assert.equal(saved.marks, 8);
  assert.equal(saved.maxMarks, 10);
  assert.equal(saved.gradingSource, "standard_test");
  assert.equal(String(saved.standardAssignment), assignment._id);
  assert.equal(String(saved.teacher), assignment.teacher);
});

test("a new grade carries month and semester because validation runs before the pre-save hook", async (t) => {
  noGradebookConfig(t);
  t.mock.method(Grade, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  let saved = null;
  t.mock.method(Grade.prototype, "save", async function save() {
    saved = this;
    return this;
  });

  await syncGeneralTestGrade({ schoolId: "school-1", assignment, entry: releasedEntry });

  const errors = saved.validateSync()?.errors || {};
  assert.equal(errors.month, undefined);
  assert.equal(errors.semester, undefined);
  assert.equal(saved.month, 11);
  assert.equal(saved.semester, 1);
});

test("an existing grade row is updated, not duplicated", async (t) => {
  noGradebookConfig(t);
  t.mock.method(Grade, "findOne", () => ({ select: () => ({ lean: async () => ({ _id: "grade-1" }) }) }));
  let updated = null;
  t.mock.method(Grade, "findByIdAndUpdate", async (id, update) => {
    updated = { id, ...update.$set };
    return updated;
  });

  const result = await syncGeneralTestGrade({
    schoolId: "school-1",
    assignment: { ...assignment, gradebookCategory: "quiz" },
    entry: { ...releasedEntry, score: 9 },
  });

  assert.equal(updated.id, "grade-1");
  assert.equal(updated.category, "quiz");
  assert.equal(updated.gradeType, "quiz");
  assert.equal(updated.marks, 9);
  assert.ok(result);
});

test("a sync failure is logged and never throws into the assessment flow", async (t) => {
  const errors = [];
  noGradebookConfig(t);
  t.mock.method(logger, "error", (message, meta) => errors.push({ message, meta }));
  t.mock.method(Grade, "findOne", () => ({ select: () => ({ lean: async () => null }) }));
  t.mock.method(Grade.prototype, "save", async () => {
    throw new Error("write failed");
  });

  const result = await syncGeneralTestGrade({
    schoolId: "school-1",
    assignment,
    entry: releasedEntry,
  });

  assert.equal(result, null);
  assert.equal(errors[0].message, "general_test_grade_sync_failed");
});