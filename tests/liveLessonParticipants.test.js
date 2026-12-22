import assert from "node:assert/strict";
import { createServer } from "node:http";
import process from "node:process";
import test from "node:test";
import WebSocket from "ws";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
process.env.ALLOWED_ORIGINS = "http://localhost:3000";
process.env.LIVE_LESSONS_ENABLED = "true";

const { default: jwt } = await import("jsonwebtoken");
const { default: LiveLesson } = await import("../models/LiveLesson.js");
const { default: LiveSession } = await import("../models/LiveSession.js");
const { default: LiveSessionEvent } = await import("../models/LiveSessionEvent.js");
const { default: Student } = await import("../models/Student.js");
const { default: User } = await import("../models/User.js");
const service = await import("../services/liveLessonService.js");
const controller = await import("../controllers/liveLessonController.js");
const { initLiveLessonsGateway, LIVE_LESSONS_UPGRADE_PATH } = await import("../realtime/liveLessonsGateway.js");

const id = (digit) => String(digit).repeat(24);
const SCHOOL = id(1);
const CLASS = id(2);
const SESSION = id(3);
const LINA = id(4);
const OMAR = id(5);
const TEACHER = id(6);

const chain = (value) => {
  const query = Object.fromEntries(["select", "sort", "limit", "populate", "lean", "setOptions"].map((name) => [name, () => query]));
  query.then = (resolve, reject) => Promise.resolve(value).then(resolve, reject);
  return query;
};

/** Lina and Omar are both in the class. */
const mockClass = (t) => {
  t.mock.method(Student, "exists", async ({ user }) => ([LINA, OMAR].includes(String(user)) ? { _id: "x" } : null));
  t.mock.method(Student, "find", () => chain([
    { user: { _id: LINA, toString: () => LINA }, firstName: "Lina", lastName: "S" },
    { user: { _id: OMAR, toString: () => OMAR }, firstName: "Omar", lastName: "K" },
  ]));
  t.mock.method(Student, "findOne", () => chain({ currentClass: CLASS, enrolledClasses: [] }));
};

const call = (handler, req) => new Promise((resolve, reject) => {
  const answer = (status) => (body) => resolve({ status, ...body });
  handler(req, { status: (code) => ({ json: answer(code) }), json: answer(200) }, reject);
});
const asStudent = (userId, extra = {}) => ({
  schoolId: SCHOOL, user: { _id: userId, role: "student", school: SCHOOL }, params: { id: SESSION }, body: {}, query: {}, ...extra,
});
const session = (overrides = {}) => ({
  _id: SESSION, school: SCHOOL, classId: CLASS, teacherId: TEACHER, status: "live", participantIds: [LINA], ...overrides,
});

test("only chosen students may join, and a session with no choice stays open to the class", async (t) => {
  mockClass(t);
  assert.equal(await service.mayStudentJoin(session(), LINA), true);
  assert.equal(await service.mayStudentJoin(session(), OMAR), false);
  assert.equal(await service.mayStudentJoin(session({ participantIds: undefined }), OMAR), true);
  assert.equal(await service.mayStudentJoin(session({ participantIds: [] }), OMAR), true);
  assert.equal(await service.mayStudentJoin(session({ participantIds: [id(9)] }), id(9)), false, "chosen but left the class");
  assert.deepEqual([...(await service.listAllowedUserIds(session()))], [LINA]);
  assert.deepEqual(await service.buildSessionRoster(session()), [{ studentId: LINA, name: "Lina S" }]);
});

test("the pop-up, the code, the link and the replay all refuse a student who was not chosen", async (t) => {
  mockClass(t);
  let current = session();
  t.mock.method(LiveSession, "findOne", () => chain(current));
  assert.equal((await call(controller.joinLiveSessionById, asStudent(OMAR))).status, 403);
  assert.equal((await call(controller.joinLiveSession, asStudent(OMAR, { body: { joinCode: "ABCDEF" } }))).status, 403);
  assert.equal((await call(controller.getLiveSession, asStudent(OMAR))).status, 403);
  assert.equal((await call(controller.joinLiveSessionById, asStudent(LINA))).status, 200);
  current = session({ status: "ended", replayAvailable: true });
  assert.equal((await call(controller.getLiveSessionReplay, asStudent(OMAR))).status, 403);
});

test("the student's lists ask only for sessions they may join", async (t) => {
  mockClass(t);
  const filters = [];
  t.mock.method(LiveSession, "find", (filter) => {
    filters.push(filter);
    return chain([]);
  });
  await call(controller.listAvailableLiveSessions, asStudent(OMAR));
  await service.listReviewLessons({ schoolId: SCHOOL, user: { _id: OMAR } });
  assert.equal(filters.length, 3);
  filters.forEach((filter) => assert.deepEqual(filter.$or, service.openToStudentFilter(OMAR).$or));
});

test("a review lesson for other students answers not found", async (t) => {
  mockClass(t);
  t.mock.method(LiveSession, "findOne", () => chain(session({ status: "ended", lessonSnapshot: { slides: [] } })));
  await assert.rejects(service.getReviewLesson({ schoolId: SCHOOL, user: { _id: OMAR }, sessionId: SESSION }), { statusCode: 404 });
});

test("letting one more student in adds them to the session and its student list", async (t) => {
  mockClass(t);
  let current = session({ rosterCapturedAt: new Date(), rosterSnapshot: [] });
  const updates = [];
  t.mock.method(LiveSession, "findOne", () => chain(current));
  t.mock.method(LiveSession, "updateOne", async (_filter, update) => { updates.push(update); });
  const add = (studentId) => call(controller.addLiveSessionParticipant, {
    schoolId: SCHOOL, user: { _id: TEACHER }, params: { id: SESSION }, body: { studentId },
  });
  assert.equal((await add(OMAR)).status, 200);
  assert.deepEqual(updates, [
    { $addToSet: { participantIds: OMAR } },
    { $push: { rosterSnapshot: { studentId: OMAR, name: "Omar K" } } },
  ]);
  assert.equal((await add(id(9))).status, 400, "not in the class");
  current = session({ participantIds: undefined });
  assert.equal((await add(OMAR)).status, 409, "the whole class can already join");
});

test("starting refuses bad student ids instead of opening the lesson to everyone", async (t) => {
  const find = t.mock.method(LiveLesson, "findOne", () => chain(null));
  const result = await call(controller.createLiveSession, {
    schoolId: SCHOOL, user: { _id: TEACHER }, body: { lessonId: id(7), classId: CLASS, participantIds: ["nope"] },
  });
  assert.equal(result.status, 400);
  assert.equal(find.mock.callCount(), 0);
});

test("the live connection turns away a student who was not chosen", async (t) => {
  mockClass(t);
  const current = {
    ...session({ rosterCapturedAt: new Date(), rosterSnapshot: [], startedAt: new Date(), createdAt: new Date() }),
    currentSlideIndex: 0,
    revealedSlideIds: [],
    lessonSnapshot: { slides: [{ _id: "slide-1", type: "content", title: "Commas" }] },
    set: () => undefined,
    unmarkModified: () => undefined,
  };
  t.mock.method(User, "findById", (userId) => chain({ _id: userId, role: "student", school: SCHOOL, isActive: true }));
  t.mock.method(LiveSession, "findOne", () => chain(current));
  t.mock.method(LiveSession, "findOneAndUpdate", async () => ({ eventSeq: 1 }));
  t.mock.method(LiveSessionEvent, "create", async () => ({}));

  const server = createServer();
  const gateway = initLiveLessonsGateway(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    gateway?.close?.();
    server.closeAllConnections?.();
    server.close();
  });
  const client = new WebSocket(`ws://127.0.0.1:${server.address().port}${LIVE_LESSONS_UPGRADE_PATH}`, { origin: "http://localhost:3000" });
  t.after(() => client.terminate());
  await new Promise((resolve) => client.once("open", resolve));
  const answer = new Promise((resolve) => client.on("message", (raw) => {
    const message = JSON.parse(String(raw));
    if (message.type === "authenticated") client.send(JSON.stringify({ type: "join", sessionId: SESSION }));
    else resolve(message);
  }));
  client.send(JSON.stringify({ type: "auth", token: jwt.sign({ id: OMAR }, process.env.JWT_SECRET) }));
  assert.match(JSON.stringify(await answer), /FORBIDDEN/);
});
