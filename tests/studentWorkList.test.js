import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPracticeProgress,
  getMyAssignmentsPaginated,
} from "../controllers/assignmentController.js";
import Assignment from "../models/Assignment.js";
import Class from "../models/Class.js";
import GrammarTest from "../models/GrammarTest.js";
import PracticeAttempt from "../models/PracticeAttempt.js";
import PracticeSession from "../models/PracticeSession.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import Student from "../models/Student.js";
import WritingAssignment from "../models/WritingAssignment.js";
import { stubNoGradebookSetup } from "./fixtures/yearStubs.js";

const NOW = new Date("2026-12-25T09:00:00.000Z");
const entry = (status, extra = {}) => ({ status, score: 60, maxScore: 100, totalAnswered: 5, ...extra });
const testProgress = (assessmentConfig, row) =>
  buildPracticeProgress({ sessionType: "assessment", assessmentConfig, entry: row, now: NOW });

test("a handed-in test shows its score when results are immediate", () => {
  const progress = testProgress({ resultsVisibility: "immediate" }, entry("submitted"));
  assert.equal(progress.state, "released");
  assert.equal(progress.score, 60);
});

test("a test still being taken is never released and never shows a score", () => {
  for (const config of [
    { resultsVisibility: "immediate" },
    { resultsVisibility: "manual_release", resultsReleaseAt: "2026-12-01T00:00:00.000Z" },
  ]) {
    const progress = testProgress(config, entry("in_progress"));
    assert.equal(progress.state, "in_progress");
    assert.equal(progress.isReleased, false);
    assert.equal(progress.score, null);
    assert.equal(progress.maxScore, null);
  }
});

test("a test waiting for the teacher to mark an answer hides its score", () => {
  for (const status of ["submitted", "released"]) {
    const progress = testProgress(
      { resultsVisibility: "immediate" },
      entry(status, { metadata: { pendingReviewCount: 1 } }),
    );
    assert.equal(progress.state, "awaiting_release");
    assert.equal(progress.score, null);
  }
});

test("manual release waits for the teacher or the release date", () => {
  const manual = { resultsVisibility: "manual_release" };
  assert.equal(testProgress(manual, entry("submitted")).state, "awaiting_release");
  assert.equal(testProgress(manual, entry("released")).score, 60);
  assert.equal(
    testProgress({ ...manual, resultsReleaseAt: "2026-12-24T00:00:00.000Z" }, entry("submitted")).score,
    60,
  );
});

const id = (tail) => `507f1f77bcf86cd7994390${tail}`;
const standard = { _id: id("31"), code: "L.5.1a", name: "Explain conjunctions", masteryThreshold: 80, masteryMinQuestions: 5 };

const chain = (rows) => {
  const query = {};
  for (const step of ["populate", "sort", "select", "limit"]) query[step] = () => query;
  query.lean = async () => rows;
  return query;
};

const practice = (tail, extra = {}) => ({
  _id: id(tail),
  title: `Practice: L.5.1a Explain conjunctions ${tail}`,
  standard,
  isActive: true,
  createdAt: new Date(`2026-12-${tail}T00:00:00.000Z`),
  practiceConfig: { sessionType: "practice", questionLimit: 6 },
  ...extra,
});

const requestList = (t, rows, query, entries = []) => {
  stubNoGradebookSetup(t);
  t.mock.method(Student, "findOne", () => chain({ _id: id("21"), currentClass: id("11") }));
  t.mock.method(Class, "find", () => chain([{ _id: id("11") }]));
  t.mock.method(Assignment, "find", () => chain([]));
  t.mock.method(GrammarTest, "find", () => chain([]));
  t.mock.method(WritingAssignment, "find", () => chain([]));
  t.mock.method(StandardAssignment, "find", () => chain(rows));
  t.mock.method(StandardQuestionPool, "find", () => {
    throw new Error("the list must not read question texts");
  });
  t.mock.method(StandardQuestionPool, "aggregate", async () => [{ assignment: id("10"), size: 4 }]);
  t.mock.method(PracticeAttempt, "find", () => chain([]));
  t.mock.method(PracticeAttempt, "aggregate", async () => []);
  t.mock.method(PracticeSession, "find", () => chain([]));
  let entryFields = "";
  t.mock.method(StandardsGradebookEntry, "find", () => ({
    select: (fields) => {
      entryFields = fields;
      return { lean: async () => entries };
    },
  }));
  return new Promise((resolve, reject) => {
    const req = { user: { _id: "u1", role: "student" }, schoolId: "s1", academicYear: "2026-2027", query, body: {}, headers: {} };
    getMyAssignmentsPaginated(req, { json: (body) => resolve({ ...body, entryFields }), status: () => ({ json: reject }) }, reject);
  });
};

const manyRows = Array.from({ length: 14 }, (_, index) => practice(String(index + 10)));

test("view=all returns the whole list once and says so", async (t) => {
  const { data } = await requestList(t, manyRows, { view: "all", page: "3" });
  assert.equal(data.view, "all");
  assert.equal(data.items.length, 14);
  assert.equal(data.pagination.hasMore, false);
  assert.deepEqual(data.sourceErrors, []);
  assert.equal(data.items[0].practiceProgress.questionCount, 6);
  // A practice with fewer questions than its limit says the real number.
  assert.equal(data.items.at(-1).practiceProgress.questionCount, 4);
  assert.equal(data.items[0].skill, "Explain conjunctions");
  assert.ok(!JSON.stringify(data).includes("L.5.1a"));
  assert.ok(data.items.every((item) => !item.title.includes("L.5.1a")));
});

test("the paged list keeps its shape for a client that has not updated", async (t) => {
  const { data } = await requestList(t, manyRows, { page: "1", limit: "10" });
  assert.equal("view" in data, false);
  assert.equal(data.items.length, 10);
  assert.equal(data.pagination.hasMore, true);
  assert.equal("practiceProgress" in data.items[0], false);
});

test("the list reads a test's results setting from its assessment settings", async (t) => {
  const rows = [practice("10", {
    practiceConfig: { sessionType: "assessment" },
    assessmentConfig: { resultsVisibility: "manual_release" },
  })];
  const { data, entryFields } = await requestList(t, rows, { view: "all" }, [
    { assignment: id("10"), ...entry("submitted") },
  ]);
  assert.match(entryFields, /metadata\.pendingReviewCount/);
  assert.equal(data.items[0].practiceConfig.resultsVisibility, "manual_release");
  assert.equal(data.items[0].studentProgress.state, "awaiting_release");
  assert.equal(data.items[0].studentProgress.score, null);
});
