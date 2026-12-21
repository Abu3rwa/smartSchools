import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import process from "node:process";

import PracticeAttempt from "../models/PracticeAttempt.js";
import Student from "../models/Student.js";
import StandardQuestionPool from "../models/StandardQuestionPool.js";
import StandardsGradebookEntry from "../models/StandardsGradebookEntry.js";
import {
  approveInAppQuizStudent,
  approveSuggestedInAppQuizStudents,
  gradeAllInAppQuizStudents,
  gradeInAppQuizStudent,
  listInAppQuizReviews,
} from "../services/inAppQuizGradingService.js";
import { gradePracticeAnswer, matchesAnswerKey } from "../services/practiceAnswerGrading.js";
import { attemptEarnedScore, summarizeAttemptScores } from "../services/assessment/attemptScore.js";
import { buildAttemptView, shortAnswerReviewStatus } from "../services/assessment/attemptReviewView.js";

const schoolId = "507f1f77bcf86cd799439011";
const assignmentId = "507f1f77bcf86cd799439021";
const studentId = "507f1f77bcf86cd799439031";
const otherStudentId = "507f1f77bcf86cd799439032";
const actorId = "507f1f77bcf86cd799439041";
const assignment = { _id: assignmentId, school: schoolId, class: assignmentId };

let seq = 0;
const makeAttempt = (overrides = {}) => {
  seq += 1;
  return {
    _id: `507f1f77bcf86cd7994391${String(seq).padStart(2, "0")}`,
    school: schoolId,
    assignment: assignmentId,
    student: studentId,
    questionType: "short_answer",
    gradingMode: "normalized_match",
    questionText: "Which word joins the clauses?",
    acceptableAnswers: ["and"],
    correctAnswer: "and",
    studentAnswer: "but",
    status: "pending_review",
    score: null,
    isCorrect: null,
    rubricReview: {},
    save: async () => {},
    ...overrides,
  };
};

const thenable = (value) => {
  const chain = { then: (resolve) => resolve(value), lean: async () => value };
  chain.sort = () => chain;
  return chain;
};

const withOpenAiEnv = (t) => {
  const keys = ["OPENAI_API_KEY", "OPENAI_MODEL", "OPENAI_FALLBACK_MODEL", "OPENAI_BASE_URL"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  keys.forEach((key) => delete process.env[key]);
  process.env.OPENAI_API_KEY = "sk-test";
  t.after(() => keys.forEach((key) => {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }));
};

const openAiReply = (content) => ({
  ok: true,
  status: 200,
  json: async () => ({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }),
});

test("an answer counts as a match only when it equals the key, never when it merely contains it", () => {
  assert.equal(matchesAnswerKey("And.", ["and"]), true);
  assert.equal(matchesAnswerKey("  the  AND ", ["and"]), true);
  assert.equal(matchesAnswerKey("it is not and", ["and"]), false);
  assert.equal(matchesAnswerKey("", ["and"]), false);

  const old = gradePracticeAnswer({
    questionType: "short_answer",
    gradingMode: "normalized_match",
    studentAnswer: "it is not and",
    correctAnswer: "and",
    acceptableAnswers: ["and"],
  });
  assert.equal(old.isCorrect, false);
  assert.equal(old.requiresTeacherReview, false);
});

test("in-app quiz short answers always wait for the teacher, and a key match carries a suggestion flag", () => {
  const base = { questionType: "short_answer", gradingMode: "normalized_match", correctAnswer: "and", acceptableAnswers: ["and"], reviewShortAnswers: true };
  const match = gradePracticeAnswer({ ...base, studentAnswer: "And" });
  assert.equal(match.requiresTeacherReview, true);
  assert.equal(match.isCorrect, null);
  assert.equal(match.answerKeyMatch, true);
  const miss = gradePracticeAnswer({ ...base, studentAnswer: "or" });
  assert.equal(miss.requiresTeacherReview, true);
  assert.equal(miss.answerKeyMatch, false);
});

test("an answer-key match gets a full-mark suggestion with no AI call and stays unapproved", async (t) => {
  withOpenAiEnv(t);
  const attempt = makeAttempt({ studentAnswer: "And" });
  let fetches = 0;
  t.mock.method(PracticeAttempt, "find", () => thenable([attempt]));
  t.mock.method(globalThis, "fetch", async () => { fetches += 1; throw new Error("AI must not run"); });

  const result = await gradeInAppQuizStudent({ schoolId, assignment, studentId });

  assert.equal(result.graded, 1);
  assert.equal(fetches, 0);
  assert.equal(attempt.rubricReview.suggestedScore, 1);
  assert.equal(attempt.rubricReview.suggestedSource, "answer_key");
  assert.equal(attempt.status, "pending_review");
  assert.equal(attempt.score, null);
  assert.equal(attempt.rubricReview.approvedScore, undefined);
});

test("a short answer with no rubric still gets an AI suggestion, and the prompt holds no names", async (t) => {
  withOpenAiEnv(t);
  const attempt = makeAttempt({ studentAnswer: "Ahmed told Mary it is but, ahmed@example.test" });
  const prompts = [];
  t.mock.method(PracticeAttempt, "find", () => thenable([attempt]));
  t.mock.method(Student, "find", () => ({
    select: () => ({ lean: async () => [
      { _id: studentId, firstName: "Ahmed", lastName: "Ali", externalName: "" },
      { _id: otherStudentId, firstName: "Mary", lastName: "Smith", externalName: "" },
    ] }),
  }));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    prompts.push(JSON.parse(init.body).messages.at(-1).content);
    return openAiReply(JSON.stringify({ grades: [{ questionId: attempt._id, score: 0, feedback: "Not the joining word." }] }));
  });

  await gradeInAppQuizStudent({ schoolId, assignment, studentId });

  assert.equal(prompts.length, 1);
  assert.doesNotMatch(prompts[0], /Ahmed|Mary|Ali|Smith|ahmed@example\.test/);
  assert.match(prompts[0], /\[student\] told \[classmate\]/);
  assert.match(prompts[0], /and/);
  assert.equal(attempt.rubricReview.suggestedSource, "ai");
  assert.equal(attempt.status, "pending_review");
});

test("answers already suggested or approved are skipped unless the teacher asks for a re-grade", async (t) => {
  const suggested = makeAttempt({ rubricReview: { suggestedScore: 0.5, suggestedFor: "but" } });
  const approved = makeAttempt({ status: "answered", score: 1, rubricReview: { approvedScore: 1, reviewedAt: new Date() } });
  t.mock.method(PracticeAttempt, "find", () => thenable([suggested, approved]));
  const result = await gradeInAppQuizStudent({ schoolId, assignment, studentId });
  assert.equal(result.skipped, true);
  assert.equal(result.graded, 0);
});

test("a failed AI call stores an error and never a zero score", async (t) => {
  withOpenAiEnv(t);
  const attempt = makeAttempt({ studentAnswer: "perhaps so" });
  t.mock.method(PracticeAttempt, "find", () => thenable([attempt]));
  t.mock.method(Student, "find", () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(globalThis, "fetch", async () => { throw new Error("network down"); });

  await assert.rejects(() => gradeInAppQuizStudent({ schoolId, assignment, studentId }), /AI service request failed|AI grading failed/);
  assert.equal(attempt.rubricReview.suggestedScore, undefined);
  assert.equal(attempt.rubricReview.error, "AI grading failed. Try again.");
  assert.equal(shortAnswerReviewStatus(attempt), "failed");
});

test("grade-all runs a few students at a time, skips finished work and reports a partial failure", async (t) => {
  const rows = [
    { student: "s1", studentAnswer: "x" }, { student: "s2", studentAnswer: "x" },
    { student: "s3", studentAnswer: "x" }, { student: "s4", studentAnswer: "x" },
    { student: "done", studentAnswer: "x", rubricReview: { suggestedScore: 1, suggestedFor: "x" } },
  ].map((row) => makeAttempt(row));
  t.mock.method(PracticeAttempt, "find", () => thenable(rows));
  let running = 0;
  let peak = 0;
  const gradeOne = async ({ studentId: id }) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 10));
    running -= 1;
    if (id === "s3") throw Object.assign(new Error("AI grading failed. Try again."), { code: "GRADING_FAILED" });
    return { skipped: false, graded: 1 };
  };

  const summary = await gradeAllInAppQuizStudents({ schoolId, assignment, gradeOne });

  assert.equal(summary.total, 5);
  assert.equal(summary.graded, 3);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.failed, 1);
  assert.deepEqual(summary.failures.map((entry) => entry.studentId), ["s3"]);
  assert.ok(peak <= 3 && peak > 1, `concurrency was ${peak}`);
});

test("a double click on grade-all cannot start a second run and bill twice", async (t) => {
  const rows = [makeAttempt({ student: "s1" })];
  t.mock.method(PracticeAttempt, "find", () => thenable(rows));
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const gradeOne = async () => { calls += 1; await gate; return { graded: 1 }; };

  const first = gradeAllInAppQuizStudents({ schoolId, assignment, gradeOne });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await assert.rejects(
    () => gradeAllInAppQuizStudents({ schoolId, assignment, gradeOne }),
    (error) => error.statusCode === 409 && error.code === "GRADING_IN_PROGRESS",
  );
  release();
  await first;
  assert.equal(calls, 1);
});

test("approval accepts 0..1 in steps, records who and when, and can be updated later", async (t) => {
  const attempt = makeAttempt({ rubricReview: { suggestedScore: 0.5, suggestedFor: "but" } });
  t.mock.method(PracticeAttempt, "find", () => thenable([attempt]));

  await approveInAppQuizStudent({ schoolId, assignment, studentId, actorId, questions: [{ attemptId: attempt._id, score: 0.5, feedback: " Close. " }] });
  assert.equal(attempt.status, "answered");
  assert.equal(attempt.score, 0.5);
  assert.equal(attempt.rubricReview.approvedFeedback, "Close.");
  assert.equal(String(attempt.rubricReview.reviewedBy), actorId);
  const firstAt = attempt.rubricReview.reviewedAt;
  assert.ok(firstAt instanceof Date);

  await new Promise((resolve) => setTimeout(resolve, 5));
  await approveInAppQuizStudent({ schoolId, assignment, studentId, actorId, questions: [{ attemptId: attempt._id, score: 1, feedback: "Fixed." }] });
  assert.equal(attempt.score, 1);
  assert.equal(attempt.isCorrect, true);
  assert.ok(attempt.rubricReview.reviewedAt > firstAt);

  for (const bad of [-0.5, 1.5, "", null, "abc"]) {
    await assert.rejects(
      () => approveInAppQuizStudent({ schoolId, assignment, studentId, actorId, questions: [{ attemptId: attempt._id, score: bad }] }),
      /between 0 and 1/,
    );
  }
});

test("a suggestion made for an older answer is stale and blocks approval until graded again", async (t) => {
  const attempt = makeAttempt({ studentAnswer: "or", rubricReview: { suggestedScore: 1, suggestedFor: "and", suggestedSource: "answer_key" } });
  assert.equal(shortAnswerReviewStatus(attempt), "stale");
  t.mock.method(PracticeAttempt, "find", () => thenable([attempt]));
  await assert.rejects(
    () => approveInAppQuizStudent({ schoolId, assignment, studentId, actorId, questions: [{ attemptId: attempt._id, score: 1 }] }),
    (error) => error.statusCode === 409 && error.code === "GRADING_STALE",
  );
  assert.equal(attempt.status, "pending_review");
});

test("approve-all-suggested approves complete students and skips anyone with an error or a missing suggestion", async (t) => {
  const good = makeAttempt({ student: "good", rubricReview: { suggestedScore: 1, suggestedFeedback: "Yes.", suggestedFor: "but" } });
  const errored = makeAttempt({ student: "errored", rubricReview: { suggestedScore: 1, suggestedFor: "but", error: "AI grading failed. Try again." } });
  const partial = [
    makeAttempt({ student: "partial", rubricReview: { suggestedScore: 1, suggestedFor: "but" } }),
    makeAttempt({ student: "partial", rubricReview: {} }),
  ];
  t.mock.method(PracticeAttempt, "find", () => thenable([good, errored, ...partial]));

  const result = await approveSuggestedInAppQuizStudents({ schoolId, assignment, actorId });

  assert.equal(result.approved, 1);
  assert.deepEqual(result.studentIds, ["good"]);
  assert.equal(good.status, "answered");
  assert.equal(good.score, 1);
  assert.equal(errored.status, "pending_review");
  assert.equal(partial[0].status, "pending_review");
  assert.deepEqual(result.skipped.map((entry) => [entry.studentId, entry.reason]).sort(), [["errored", "failed"], ["partial", "pending"]]);
});

test("one scoring rule: a partly right short answer counts the same in totals, report and evidence", () => {
  const rows = [
    { status: "answered", isCorrect: true, teacherOverride: null, gradingMode: "exact_match" },
    { status: "answered", isCorrect: false, questionType: "short_answer", gradingMode: "normalized_match", rubricReview: { approvedScore: 0.5, reviewedAt: new Date() } },
    { status: "pending_review", isCorrect: null, gradingMode: "normalized_match" },
    { status: "answered", isCorrect: false, teacherOverride: { isCorrect: true }, gradingMode: "exact_match" },
  ];
  assert.deepEqual(summarizeAttemptScores(rows), { totalAnswered: 3, correctCount: 2, pendingReviewCount: 1, earnedScore: 2.5 });
  assert.equal(attemptEarnedScore(rows[1]), 0.5);
  assert.equal(attemptEarnedScore(rows[2]), null);
  // An old auto-marked answer keeps its stored right/wrong score until a teacher approves a change.
  assert.equal(attemptEarnedScore({ status: "answered", isCorrect: true, gradingMode: "normalized_match" }), 1);
  assert.equal(attemptEarnedScore({ status: "answered", isCorrect: false, gradingMode: "normalized_match" }), 0);
});

test("an already-published quiz: old auto-marked answers are listed for review with their score unchanged", async (t) => {
  const old = makeAttempt({ status: "answered", isCorrect: true, score: 1, studentAnswer: "and", questionId: "q1" });
  t.mock.method(PracticeAttempt, "find", () => thenable([old]));
  t.mock.method(Student, "find", () => ({ select: () => ({ lean: async () => [{ _id: studentId, firstName: "Sam", lastName: "Lee", studentId: "S-1" }] }) }));
  t.mock.method(StandardsGradebookEntry, "find", () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(StandardQuestionPool, "find", () => ({ select: () => ({ lean: async () => [] }) }));

  const data = await listInAppQuizReviews({ schoolId, assignment: { ...assignment, assessmentConfig: { maxMarks: 10 } } });

  assert.equal(data.items.length, 1);
  const [answer] = data.items[0].answers;
  assert.equal(answer.kind, "short");
  assert.equal(answer.reviewStatus, "auto");
  assert.equal(answer.earned, 1);
  assert.equal(data.items[0].totals.total.earned, 1);
  assert.equal(data.items[0].needsReview, false);
  assert.equal(old.score, 1);
  assert.equal(old.status, "answered");
});

test("the marked paper marks the pick, the key, blanks, partial scores and missing choices", () => {
  const choice = (overrides) => buildAttemptView({
    _id: "a1", questionType: "multiple_choice", questionText: "Which word is a preposition?",
    options: [{ label: "A", text: "cat" }, { label: "B", text: "jumped" }, { label: "C", text: "onto" }],
    correctAnswer: "C", studentAnswer: "A", status: "answered", isCorrect: false, ...overrides,
  }, { number: 14 });

  const wrong = choice({});
  assert.deepEqual(wrong.options.map((o) => [o.label, o.isChosen, o.isCorrect]), [["A", true, false], ["B", false, false], ["C", false, true]]);
  assert.equal(wrong.result, "incorrect");

  const right = choice({ studentAnswer: "C", isCorrect: true });
  assert.deepEqual(right.options.map((o) => [o.isChosen, o.isCorrect]), [[false, false], [false, false], [true, true]]);
  assert.equal(right.result, "correct");

  const blank = choice({ studentAnswer: "", isCorrect: null });
  assert.equal(blank.result, "not_answered");
  assert.equal(blank.options.some((o) => o.isChosen), false);
  assert.equal(blank.options.find((o) => o.isCorrect).label, "C");

  const noChoices = choice({ options: [] });
  assert.equal(noChoices.optionsMissing, true);
  assert.equal(noChoices.options.length, 0);

  const unjudged = choice({ isCorrect: null, status: "answered" });
  assert.equal(unjudged.result, "waiting");

  const tf = buildAttemptView({ _id: "t1", questionType: "true_false", questionText: "The sun is a star.", options: [], correctAnswer: "True", studentAnswer: "False", status: "answered", isCorrect: false });
  assert.deepEqual(tf.options.map((o) => [o.text, o.isChosen, o.isCorrect]), [["True", false, true], ["False", true, false]]);

  const partial = buildAttemptView({ _id: "s1", questionType: "short_answer", gradingMode: "rubric", questionText: "Why?", studentAnswer: "Because", status: "answered", rubricReview: { approvedScore: 0.5, reviewedAt: new Date() } });
  assert.equal(partial.result, "partial");
  assert.equal(partial.earned, 0.5);
  assert.equal(partial.reviewStatus, "approved");

  const waiting = buildAttemptView({ _id: "s2", questionType: "short_answer", questionText: "Why?", studentAnswer: "Because", status: "pending_review", rubricReview: { suggestedScore: 1, suggestedSource: "answer_key", suggestedFor: "Because" } });
  assert.equal(waiting.result, "waiting");
  assert.equal(waiting.suggestion.source, "answer_key");
});

test("overriding a waiting typed answer leaves the same review audit trail as an approval", async () => {
  const { applyAttemptOverride } = await import("../services/assessment/attemptOverride.js");
  const attempt = makeAttempt();
  applyAttemptOverride(attempt, { isCorrect: true, reason: "Accepted", userId: actorId });
  assert.equal(attempt.status, "answered");
  assert.equal(attempt.score, 1);
  assert.equal(attempt.rubricReview.approvedScore, 1);
  assert.equal(String(attempt.rubricReview.reviewedBy), actorId);
});

test("the review routes stay staff-only and never open to students or parents", () => {
  const routes = readFileSync(new URL("../routes/practiceRoutes.js", import.meta.url), "utf8");
  const lines = routes.split("\n").filter((line) => /rubric-(reviews|grade|grade-all|approve|approve-suggested)/.test(line));
  assert.equal(lines.length, 5);
  for (const line of lines) {
    assert.match(line, /authorize\('admin', 'teacher'\)/);
    assert.doesNotMatch(line, /student|parent/);
  }
});

test("a student's own result endpoints never select the answer key or review fields", () => {
  const controller = readFileSync(new URL("../controllers/standardsPracticeController.js", import.meta.url), "utf8");
  const start = controller.indexOf("export const getMyAssessmentResultDetail");
  assert.ok(start > 0);
  const end = controller.indexOf("\nexport const ", start + 10);
  const body = controller.slice(start, end);
  assert.doesNotMatch(body, /modelAnswer|rubricReview|suggestedScore|acceptableAnswers/);
});
