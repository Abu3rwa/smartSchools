import test from "node:test";
import assert from "node:assert/strict";
import PracticeAttempt from "../models/PracticeAttempt.js";
import StandardAssignment from "../models/StandardAssignment.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import Student from "../models/Student.js";
import { getPracticeHistory } from "../controllers/standardsPracticeController.js";
import { buildPracticeProgress } from "../controllers/assignmentController.js";
import { progressView } from "../client/src/utils/studentWork.js";
import { query } from "./fixtures/practiceStore.js";

const assignmentId = "6b2b67565f534dae75b1c96e";
const rows = [
  { _id: "1", status: "answered", isCorrect: true, correctAnswer: "A", options: [] },
  { _id: "2", status: "pending_review", isCorrect: null, correctAnswer: "KEY", explanation: "KEY", feedbackParts: { displayAnswer: "KEY" } },
];

const history = async (t, { config = {}, entry = null } = {}) => {
  let filter;
  t.mock.method(Student, "findOne", () => query({ _id: "s1" }));
  t.mock.method(StandardAssignment, "findOne", (asked) => {
    assert.equal(asked.school, "school-1");
    return query({ _id: assignmentId, standard: "507f1f77bcf86cd799439031", ...config });
  });
  t.mock.method(StandardsGradebookEntry, "findOne", () => query(entry));
  t.mock.method(PracticeAttempt, "find", (asked) => {
    filter = asked;
    const chain = query(rows);
    chain.skip = () => chain;
    return chain;
  });
  t.mock.method(PracticeAttempt, "countDocuments", async () => rows.length);
  t.mock.method(PracticeAttempt, "calculateMastery", async () => ({ isMastered: false, totalAttempts: 1, correctCount: 1, percentage: 100 }));
  const { data } = await new Promise((resolve, reject) => {
    getPracticeHistory({
      params: { standardId: "assignment" }, query: { assignmentId, semester: "2" }, headers: {},
      schoolId: "school-1", academicYear: "2026/2027", user: { _id: "u1" },
    }, { json: resolve, status: () => ({ json: resolve }) }, reject);
  });
  return { data, filter };
};

test("the history of a practice has every answer, whatever the semester or skill", async (t) => {
  const { data, filter } = await history(t);
  assert.equal(data.attempts.length, 2);
  assert.deepEqual(filter, {
    school: "school-1", student: "s1", assignment: assignmentId, status: { $in: ["answered", "pending_review"] },
  });
  assert.ok(!JSON.stringify(data.attempts[1]).includes("KEY"), "an unread answer shows no key");
});

test("a quiz with hidden results shows no answers in its history", async (t) => {
  const config = { practiceConfig: { sessionType: "assessment" }, assessmentConfig: { resultsVisibility: "manual_release" } };
  const hidden = await history(t, { config, entry: { status: "submitted" } });
  assert.deepEqual([hidden.data.attempts, hidden.data.resultsVisible], [[], false]);
  assert.equal((await history(t, { config, entry: { status: "released" } })).data.attempts.length, 2);
});

test("answers waiting for the teacher count as done in My work", () => {
  const studentProgress = buildPracticeProgress({
    sessionType: "assessment",
    assessmentConfig: { resultsVisibility: "manual_release" },
    practiceConfig: { sessionType: "assessment", questionLimit: 15 },
    entry: { status: "in_progress", totalAnswered: 13, metadata: { pendingReviewCount: 1 } },
  });
  assert.equal(studentProgress.answeredCount, 14);
  assert.deepEqual(progressView({ studentProgress }).values, { part: 14, whole: 15 });
});
