import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import express from "express";
import mongoose from "mongoose";
import LiveGroup from "../models/LiveGroup.js";
import LiveResponse from "../models/LiveResponse.js";
import LiveSession from "../models/LiveSession.js";
import LiveSessionEvent from "../models/LiveSessionEvent.js";
import Student from "../models/Student.js";
import { checkLiveReplayAnswer, getLiveSessionReplay } from "../controllers/liveLessonController.js";
import liveLessonRoutes from "../routes/liveLessonRoutes.js";
import { buildLiveStudentQuestion, normalizeLiveQuestion } from "../services/liveLessonQuestionService.js";
import { buildStudentReplaySlides, checkReplayPracticeAnswer } from "../services/liveReplayPracticeService.js";

const sessionId = "507f1f77bcf86cd799439011";
const schoolId = "507f1f77bcf86cd799439012";
const studentId = "507f1f77bcf86cd799439014";
const supportGroupId = "507f1f77bcf86cd799439015";

const options = [{ id: "a", text: "gone" }, { id: "b", text: "went" }, { id: "c", text: "seen" }];
const questions = {
  mcq: { kind: "mcq", prompt: "Pick one.", options, correctOptionId: "a", explanation: "SECRET-WHY mcq" },
  tf: { kind: "tf", prompt: "True?", options: [{ id: "true", text: "True" }, { id: "false", text: "False" }], correctOptionId: "true" },
  multi_select: { kind: "multi_select", prompt: "Pick two.", options, correctOptionIds: ["a", "c"] },
  matching: { kind: "matching", prompt: "Match.", matchingPairs: [{ left: "go", right: "went" }, { left: "see", right: "saw" }] },
  ordering: {
    kind: "ordering",
    prompt: "Order.",
    orderingItems: ["one", "two", "three", "four", "five", "six"].map((text, index) => ({ id: `o${index + 1}`, text })),
  },
  fill_in_blank: { kind: "fill_in_blank", prompt: "She {{b1}} it.", blanks: [{ id: "b1", accepts: ["SECRET-saw"] }] },
  numeric: { kind: "numeric", prompt: "3 + 4?", numericRule: { mode: "exact", value: "7" } },
  text: { kind: "text", prompt: "Why?", criteria: "SECRET-CRITERIA", explanation: "A model answer." },
};
const right = {
  mcq: { selectedOptionId: "a" },
  tf: { selectedOptionId: "true" },
  multi_select: { response: ["a", "c"] },
  matching: { response: [{ left: "go", right: "went" }, { left: "see", right: "saw" }] },
  ordering: { response: ["o1", "o2", "o3", "o4", "o5", "o6"] },
  fill_in_blank: { response: [{ id: "b1", text: "SECRET-saw" }] },
  numeric: { response: "7" },
};
const wrong = {
  mcq: { selectedOptionId: "b" },
  tf: { selectedOptionId: "false" },
  multi_select: { response: ["b"] },
  matching: { response: [{ left: "go", right: "saw" }, { left: "see", right: "went" }] },
  ordering: { response: ["o6", "o5", "o4", "o3", "o2", "o1"] },
  fill_in_blank: { response: [{ id: "b1", text: "sawed" }] },
  numeric: { response: "8" },
};

const makeSession = (overrides = {}) => ({
  _id: sessionId,
  school: schoolId,
  classId: "507f1f77bcf86cd799439013",
  teacherId: "507f1f77bcf86cd799439016",
  status: "ended",
  replayAvailable: true,
  startedAt: new Date("2026-10-01T09:00:00.000Z"),
  endedAt: new Date("2026-10-01T09:40:00.000Z"),
  lessonSnapshot: {
    title: "Practice lesson",
    slides: [
      { _id: "intro", type: "content", title: "Hello" },
      ...Object.entries(questions).map(([kind, question]) => ({
        _id: `slide-${kind}`,
        type: "question",
        question: normalizeLiveQuestion(question),
      })),
    ],
  },
  ...overrides,
});

const query = (value) => ({
  sort() { return this; },
  select() { return this; },
  lean: async () => value,
  then: (resolve) => resolve(value),
});

/** Every way Mongoose can write, on every model, fails the test if it is reached. */
const forbidWrites = (t) => {
  const refuse = (name) => () => { throw new Error(`A replay practice answer tried to write: ${name}`); };
  const { Collection } = mongoose.mongo;
  for (const name of [
    "insertOne", "insertMany", "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany",
    "findOneAndUpdate", "findOneAndReplace", "findOneAndDelete", "bulkWrite",
  ]) t.mock.method(Collection.prototype, name, refuse(name));
  for (const name of ["save", "updateOne", "deleteOne"]) {
    t.mock.method(mongoose.Model.prototype, name, refuse(name));
  }
  for (const name of [
    "create", "insertMany", "updateOne", "updateMany", "replaceOne", "bulkWrite", "bulkSave",
    "findOneAndUpdate", "findByIdAndUpdate", "findOneAndReplace", "deleteOne", "deleteMany",
  ]) {
    for (const model of [LiveResponse, LiveSession, LiveSessionEvent, LiveGroup, Student]) {
      t.mock.method(model, name, refuse(`${model.modelName}.${name}`));
    }
  }
};

const mockReads = (t, session, { inClass = true, groups = [] } = {}) => {
  t.mock.method(LiveSession, "findOne", (filter) => {
    assert.equal(filter.school, schoolId, "The session is read inside the student's own school.");
    return query(session);
  });
  t.mock.method(Student, "exists", async () => inClass);
  t.mock.method(LiveGroup, "find", () => query(groups));
  t.mock.method(LiveSessionEvent, "find", () => query([]));
  t.mock.method(LiveResponse, "find", () => query([]));
};

const run = (handler, body = {}) => new Promise((resolve, reject) => {
  let code = 200;
  const res = {
    status(value) { code = value; return this; },
    json: (value) => resolve({ code, body: value }),
  };
  handler({ params: { id: sessionId }, body, user: { _id: studentId, role: "student" }, schoolId }, res, reject);
});

test("every auto-marked kind is checked right and wrong, with the fix shown only after answering", () => {
  const session = makeSession();
  for (const kind of Object.keys(right)) {
    const good = checkReplayPracticeAnswer(session, { slideId: `slide-${kind}`, data: right[kind] }).result;
    assert.equal(good.isCorrect, true, `${kind} right`);
    assert.equal(good.written, false);
    const bad = checkReplayPracticeAnswer(session, { slideId: `slide-${kind}`, data: wrong[kind] }).result;
    assert.equal(bad.isCorrect, false, `${kind} wrong`);
    assert.ok(bad.review, `${kind} shows what was wrong`);
  }
  const partly = checkReplayPracticeAnswer(session, {
    slideId: "slide-matching",
    data: { response: [{ left: "go", right: "went" }, { left: "see", right: "went" }] },
  }).result;
  assert.equal(partly.isCorrect, false);
  assert.equal(partly.partlyCorrect, true);
});

test("a written answer gets no verdict and keeps the marking notes private", () => {
  const { result } = checkReplayPracticeAnswer(makeSession(), {
    slideId: "slide-text",
    data: { response: "Because it rained." },
  });
  assert.equal(result.written, true);
  assert.equal(result.isCorrect, null);
  assert.equal(result.partlyCorrect, false);
  assert.equal(result.review, null);
  assert.deepEqual(result.answer, { text: "Because it rained." });
  assert.equal(result.explanation, "A model answer.");
  assert.equal(JSON.stringify(result).includes("SECRET-CRITERIA"), false);
});

test("an empty answer, a slide with no question and an unknown slide are refused", () => {
  const session = makeSession();
  assert.equal(checkReplayPracticeAnswer(session, { slideId: "slide-mcq", data: {} }).error, "EMPTY");
  assert.equal(checkReplayPracticeAnswer(session, { slideId: "intro", data: {} }).error, "NOT_FOUND");
  assert.equal(checkReplayPracticeAnswer(session, { slideId: "nope", data: {} }).error, "NOT_FOUND");
});

test("checking an answer of any kind writes nothing to the database", async (t) => {
  forbidWrites(t);
  const session = makeSession();
  const before = JSON.stringify(session);
  mockReads(t, session);
  const answers = [...Object.entries(right), ...Object.entries(wrong), ["text", { response: "My reason." }]];
  for (const [kind, data] of answers) {
    const { code, body } = await run(checkLiveReplayAnswer, { slideId: `slide-${kind}`, ...data });
    assert.equal(code, 200, `${kind}: ${JSON.stringify(body)}`);
    assert.equal(body.success, true);
  }
  assert.equal(JSON.stringify(session), before, "The recorded lesson is unchanged.");
});

test("a student can only practise a finished lesson that was shared with them", async (t) => {
  const cases = [
    [makeSession({ replayAvailable: false }), {}],
    [makeSession({ status: "live" }), {}],
    [makeSession(), { inClass: false }],
    [makeSession({ participantIds: ["507f1f77bcf86cd799439099"] }), {}],
  ];
  for (const [session, reads] of cases) {
    mockReads(t, session, reads);
    const { code, body } = await run(checkLiveReplayAnswer, { slideId: "slide-mcq", selectedOptionId: "b" });
    assert.equal(code, 403);
    assert.equal(JSON.stringify(body).includes("correctOptionIds"), false);
    t.mock.restoreAll();
  }
});

test("the replay page carries no key, and steps arrive shuffled, before the student answers", async (t) => {
  mockReads(t, makeSession());
  const { body } = await run(getLiveSessionReplay);
  const payload = JSON.stringify(body.data.lesson);
  for (const secret of ["SECRET", "correctOptionId", "matchingPairs", "blanks\"", "numericRule", "criteria", "explanation"]) {
    assert.equal(payload.includes(secret), false, `${secret} must stay on the server`);
  }
  const bySlide = new Map(body.data.lesson.slides.map((slide) => [slide._id, slide.question]));
  assert.notDeepEqual(bySlide.get("slide-ordering").orderingItems.map((item) => item.id), ["o1", "o2", "o3", "o4", "o5", "o6"]);
  assert.equal(bySlide.get("slide-ordering").orderingItems.length, 6);
  assert.deepEqual(bySlide.get("slide-matching").matchingColumns.terms, ["go", "see"]);
  assert.deepEqual(bySlide.get("slide-fill_in_blank").blankIds, ["b1"]);
});

test("a student practises the question written for their own level", () => {
  const session = makeSession();
  const slide = session.lessonSnapshot.slides[1];
  slide.variants = [{ groupId: supportGroupId, question: normalizeLiveQuestion({ ...questions.mcq, prompt: "Easier.", correctOptionId: "b" }) }];
  const shown = buildStudentReplaySlides(session, supportGroupId)[1];
  assert.equal(shown.question.prompt, "Easier.");
  assert.equal(shown.variants, undefined);
  const check = (groupId) => checkReplayPracticeAnswer(session, { slideId: "slide-mcq", groupId, data: { selectedOptionId: "b" } }).result.isCorrect;
  assert.equal(check(supportGroupId), true);
  assert.equal(check(null), false);
  assert.ok(buildLiveStudentQuestion(slide.question));
});

test("the check route exists for students and refuses a visitor who is not signed in", async (t) => {
  const layer = liveLessonRoutes.stack.find((item) => item.route?.path === "/sessions/:id/replay/check");
  assert.ok(layer?.route.methods.post);
  const [authorizeStudent] = layer.route.stack;
  let refused = 0;
  const res = { status(code) { refused = code; return this; }, json() { return this; } };
  authorizeStudent.handle({ user: { role: "teacher" } }, res, () => { refused = -1; });
  assert.equal(refused, 403);

  const app = express();
  app.use(express.json());
  app.use("/live", liveLessonRoutes);
  const server = http.createServer(app).listen(0);
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/live/sessions/${sessionId}/replay/check`, { method: "POST" });
  assert.equal(response.status, 401);
});
