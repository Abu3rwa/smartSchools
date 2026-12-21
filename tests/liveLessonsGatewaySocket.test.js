import assert from "node:assert/strict";
import { createServer } from "node:http";
import process from "node:process";
import test from "node:test";
import WebSocket from "ws";

// The gateway reads these at import; no database is touched before sign-in.
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
process.env.ALLOWED_ORIGINS = "http://localhost:3000";

const { initLiveLessonsGateway, LIVE_LESSONS_UPGRADE_PATH } = await import("../realtime/liveLessonsGateway.js");
const { LIVE_SOCKET_DEFLATE } = await import("../realtime/socketSafety.js");

const start = async (t) => {
  const server = createServer((request, response) => response.end("ok"));
  const wss = initLiveLessonsGateway(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    for (const client of wss.clients) client.terminate();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });
  return `ws://127.0.0.1:${server.address().port}${LIVE_LESSONS_UPGRADE_PATH}`;
};

test("the live lesson socket negotiates compression for messages over 1 KB", async (t) => {
  const url = await start(t);
  const client = new WebSocket(url, { origin: "http://localhost:3000" });
  await new Promise((resolve, reject) => {
    client.once("open", resolve);
    client.once("error", reject);
  });
  assert.ok(client.extensions.includes("permessage-deflate"), `extensions: ${client.extensions}`);
  assert.equal(LIVE_SOCKET_DEFLATE.threshold, 1024);
  assert.equal(LIVE_SOCKET_DEFLATE.serverNoContextTakeover, true);
  client.terminate();
});

test("a message over 64 KB closes only that socket", async (t) => {
  const url = await start(t);
  const client = new WebSocket(url, { origin: "http://localhost:3000", perMessageDeflate: false });
  await new Promise((resolve) => client.once("open", resolve));
  const closed = new Promise((resolve) => client.once("close", (code) => resolve(code)));
  client.send("x".repeat(70 * 1024));
  assert.equal(await closed, 1009);
});

test("a student joining gets the lesson state without it being re-sent to the rest of the room", async (t) => {
  const { default: jwt } = await import("jsonwebtoken");
  const { default: User } = await import("../models/User.js");
  const { default: Student } = await import("../models/Student.js");
  const { default: LiveSession } = await import("../models/LiveSession.js");
  const { default: LiveSessionEvent } = await import("../models/LiveSessionEvent.js");
  const { default: LiveResponse } = await import("../models/LiveResponse.js");

  const sessionId = "507f1f77bcf86cd799439011";
  const session = {
    _id: sessionId,
    school: "school-1",
    classId: "class-1",
    teacherId: "teacher-1",
    status: "live",
    currentSlideIndex: 0,
    revealedSlideIds: [],
    lessonSnapshot: { slides: [{ _id: "slide-1", type: "content", title: "Present perfect" }] },
    rosterCapturedAt: new Date(),
    rosterSnapshot: [{ studentId: "student-1", name: "A" }, { studentId: "student-2", name: "B" }],
    startedAt: new Date(),
    createdAt: new Date(),
    set(path, value) {
      this[path] = value;
    },
    unmarkModified: () => undefined,
  };
  const chain = (value) => {
    const query = { select: () => query, setOptions: () => query, lean: () => query, sort: () => query };
    query.then = (resolve, reject) => Promise.resolve(value).then(resolve, reject);
    return query;
  };
  const originals = {
    userFind: User.findById, studentExists: Student.exists, studentFind: Student.find,
    sessionFind: LiveSession.findOne, sessionUpdate: LiveSession.findOneAndUpdate,
    eventCreate: LiveSessionEvent.create, responseFind: LiveResponse.find,
  };
  t.after(() => {
    User.findById = originals.userFind;
    Student.exists = originals.studentExists;
    Student.find = originals.studentFind;
    LiveSession.findOne = originals.sessionFind;
    LiveSession.findOneAndUpdate = originals.sessionUpdate;
    LiveSessionEvent.create = originals.eventCreate;
    LiveResponse.find = originals.responseFind;
  });
  User.findById = (id) => chain({ _id: id, role: "student", school: "school-1", isActive: true });
  Student.exists = async () => true;
  Student.find = () => chain([{ user: "student-1" }, { user: "student-2" }]);
  LiveSession.findOne = () => chain(session);
  LiveSession.findOneAndUpdate = async () => ({ eventSeq: 1 });
  LiveSessionEvent.create = async () => ({});
  LiveResponse.find = () => chain([]);

  const url = await start(t);
  const join = async (studentId) => {
    const client = new WebSocket(url, { origin: "http://localhost:3000" });
    const states = [];
    client.on("message", (raw) => {
      const message = JSON.parse(String(raw));
      if (message.type === "session:state") states.push(message.data);
    });
    await new Promise((resolve) => client.once("open", resolve));
    client.send(JSON.stringify({ type: "auth", token: jwt.sign({ id: studentId }, process.env.JWT_SECRET) }));
    await new Promise((resolve) => {
      client.on("message", (raw) => {
        if (JSON.parse(String(raw)).type === "authenticated") resolve();
      });
    });
    client.send(JSON.stringify({ type: "join", sessionId }));
    const deadline = Date.now() + 3000;
    while (!states.length && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    return { client, states };
  };

  const first = await join("student-1");
  assert.equal(first.states.length, 1);
  assert.equal(first.states[0].slide.title, "Present perfect");
  const second = await join("student-2");
  assert.equal(second.states.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(first.states.length, 1, "the first student did not get the state again");
  first.client.terminate();
  second.client.terminate();
});
