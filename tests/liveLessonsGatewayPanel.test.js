import assert from "node:assert/strict";
import { createServer } from "node:http";
import process from "node:process";
import test from "node:test";
import WebSocket from "ws";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
process.env.ALLOWED_ORIGINS = "http://localhost:3000";

const { default: jwt } = await import("jsonwebtoken");
const { default: User } = await import("../models/User.js");
const { default: Student } = await import("../models/Student.js");
const { default: LiveSession } = await import("../models/LiveSession.js");
const { default: LiveSessionEvent } = await import("../models/LiveSessionEvent.js");
const { default: LiveResponse } = await import("../models/LiveResponse.js");
const { initLiveLessonsGateway, LIVE_LESSONS_UPGRADE_PATH } = await import("../realtime/liveLessonsGateway.js");

const SESSION_ID = "507f1f77bcf86cd799439012";
const ORIGIN = "http://localhost:3000";

const chain = (value) => {
  const query = { select: () => query, setOptions: () => query, lean: () => query, sort: () => query };
  query.then = (resolve, reject) => Promise.resolve(typeof value === "function" ? value() : value).then(resolve, reject);
  return query;
};

const deepFreeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
};

const makeSession = () => {
  const revealed = [];
  revealed.addToSet = (value) => {
    if (!revealed.includes(value)) revealed.push(value);
  };
  return {
    _id: SESSION_ID,
    school: "school-1",
    classId: "class-1",
    teacherId: "teacher-1",
    status: "live",
    paused: false,
    currentSlideIndex: 0,
    questionOpen: true,
    allowAnswerChange: true,
    questionTimer: { slideId: "", endsAt: null },
    revealedSlideIds: revealed,
    // Frozen like the shared cached copy: any code path that edits the lesson copy fails here.
    lessonSnapshot: deepFreeze({
      slides: [{
        _id: "slide-q",
        type: "content",
        speakerNotes: "Ask why A is wrong.",
        question: {
          kind: "mcq",
          prompt: "Which sentence is correct?",
          options: [{ id: "a", text: "She has finish." }, { id: "b", text: "They have visited." }],
          correctOptionId: "b",
        },
      }, { _id: "slide-2", title: "Since and for" }],
    }),
    rosterCapturedAt: new Date(),
    rosterSnapshot: [{ studentId: "student-1", name: "Adam" }, { studentId: "student-2", name: "Lina" }],
    startedAt: new Date(),
    createdAt: new Date(),
    save: async () => undefined,
    // Mongoose document methods the gateway uses to attach the cached lesson copy.
    set(path, value) {
      this[path] = value;
    },
    unmarkModified: () => undefined,
  };
};

const setup = async (t) => {
  const session = makeSession();
  const responses = new Map();
  const originals = {
    userFind: User.findById, studentExists: Student.exists, studentFind: Student.find,
    sessionFind: LiveSession.findOne, sessionUpdate: LiveSession.findOneAndUpdate,
    eventCreate: LiveSessionEvent.create, eventFind: LiveSessionEvent.findOne, eventInsert: LiveSessionEvent.insertMany,
    responseCreate: LiveResponse.create, responseUpdate: LiveResponse.findOneAndUpdate, responseFind: LiveResponse.find,
  };
  const events = [];
  User.findById = (id) => chain({ _id: id, role: id.startsWith("teacher") ? "teacher" : "student", school: "school-1", isActive: true });
  Student.exists = async () => true;
  Student.find = () => chain([{ user: "student-1" }, { user: "student-2" }]);
  LiveSession.findOne = () => chain(session);
  LiveSession.findOneAndUpdate = async () => ({ eventSeq: events.length + 1 });
  LiveSessionEvent.create = async (event) => {
    events.push(event);
    return event;
  };
  LiveSessionEvent.insertMany = async (rows) => {
    events.push(...rows);
    return rows;
  };
  LiveSessionEvent.findOne = () => chain(null);
  LiveResponse.create = async (doc) => {
    const key = `${doc.studentId}:${doc.slideId}`;
    if (responses.has(key)) throw Object.assign(new Error("duplicate"), { code: 11000 });
    responses.set(key, { ...doc, changeCount: 0 });
    return responses.get(key);
  };
  LiveResponse.findOneAndUpdate = async (filter, update) => {
    const key = `${filter.studentId}:${filter.slideId}`;
    const current = responses.get(key);
    if (!current) return null;
    const next = { ...current, ...update.$set, changeCount: current.changeCount + (update.$inc?.changeCount || 0) };
    responses.set(key, next);
    return next;
  };
  LiveResponse.find = () => chain(() => [...responses.values()]);
  t.after(() => {
    User.findById = originals.userFind;
    Student.exists = originals.studentExists;
    Student.find = originals.studentFind;
    LiveSession.findOne = originals.sessionFind;
    LiveSession.findOneAndUpdate = originals.sessionUpdate;
    LiveSessionEvent.create = originals.eventCreate;
    LiveSessionEvent.findOne = originals.eventFind;
    LiveSessionEvent.insertMany = originals.eventInsert;
    LiveResponse.create = originals.responseCreate;
    LiveResponse.findOneAndUpdate = originals.responseUpdate;
    LiveResponse.find = originals.responseFind;
  });

  const server = createServer((request, response) => response.end("ok"));
  const wss = initLiveLessonsGateway(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    for (const client of wss.clients) client.terminate();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });
  const url = `ws://127.0.0.1:${server.address().port}${LIVE_LESSONS_UPGRADE_PATH}`;

  const connect = async (userId, { caps } = {}) => {
    const client = new WebSocket(url, { origin: ORIGIN });
    const inbox = [];
    const waiters = [];
    client.on("message", (raw) => {
      const message = JSON.parse(String(raw));
      inbox.push(message);
      for (const waiter of [...waiters]) {
        if (waiter.match(message)) {
          waiters.splice(waiters.indexOf(waiter), 1);
          waiter.resolve(message);
        }
      }
    });
    const next = (match, timeoutMs = 3000) => {
      const found = inbox.find((message) => match(message) && !message.__taken);
      if (found) {
        found.__taken = true;
        return Promise.resolve(found);
      }
      return new Promise((resolve, reject) => {
        const waiter = { match, resolve: (message) => { message.__taken = true; resolve(message); } };
        waiters.push(waiter);
        setTimeout(() => reject(new Error(`Timed out waiting for a message for ${userId}`)), timeoutMs).unref();
      });
    };
    await new Promise((resolve) => client.once("open", resolve));
    client.send(JSON.stringify({ type: "auth", token: jwt.sign({ id: userId }, process.env.JWT_SECRET) }));
    await next((message) => message.type === "authenticated");
    client.send(JSON.stringify({ type: "join", sessionId: SESSION_ID, ...(caps ? { caps } : {}) }));
    await next((message) => message.type === "joined");
    let seq = 0;
    const act = (action, data = {}) => {
      seq += 1;
      const requestId = `${userId}-${seq}`;
      client.send(JSON.stringify({ type: "action", action, data, requestId }));
      return next((message) => message.type === "ack" && message.requestId === requestId);
    };
    return { client, inbox, next, act };
  };
  return { session, responses, events, connect };
};

test("the teacher sees answers arrive, and a student can change an answer until release", async (t) => {
  const { connect, events, responses } = await setup(t);
  const teacher = await connect("teacher-1");
  const firstState = await teacher.next((message) => message.type === "teacher:state");
  assert.equal(firstState.data.speakerNotes, "Ask why A is wrong.");
  assert.deepEqual(firstState.data.slideOutline.map((row) => row.title), ["Which sentence is correct?", "Since and for"]);
  assert.equal(firstState.data.answerSummary.answered, 0);
  assert.deepEqual(firstState.data.answerSummary.notAnswered, ["student-1", "student-2"]);

  const student = await connect("student-1");
  const studentState = await student.next((message) => message.type === "session:state");
  assert.equal(studentState.data.allowAnswerChange, true);
  assert.equal(studentState.data.slideOutline, undefined);
  assert.equal(studentState.data.speakerNotes, undefined);

  const first = await student.act("answer:submit", { slideId: "slide-q", selectedOptionId: "a" });
  assert.equal(first.ok, true);
  assert.deepEqual(first.data, { locked: false, changed: false });
  const update = await teacher.next((message) => message.type === "answers:update");
  assert.equal(update.data.answered, 1);
  assert.deepEqual(update.data.options.find((option) => option.id === "a").studentIds, ["student-1"]);

  const second = await student.act("answer:submit", { slideId: "slide-q", selectedOptionId: "b" });
  assert.equal(second.ok, true);
  assert.equal(second.data.changed, true);
  assert.equal(responses.get("student-1:slide-q").selectedOptionId, "b");
  assert.equal(responses.get("student-1:slide-q").isCorrect, true);
  const later = await teacher.next((message) => message.type === "answers:update" && message.data.changed === 1, 4000);
  assert.equal(later.data.options.find((option) => option.id === "b").count, 1);
  assert.equal(later.data.options.find((option) => option.id === "a").count, 0);
  // Answer events are written in a batch a moment later.
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.ok(events.some((event) => event.type === "answer:changed"));

  const lockedOff = await teacher.act("settings:update", { allowAnswerChange: false });
  assert.equal(lockedOff.ok, true);
  const third = await student.act("answer:submit", { slideId: "slide-q", selectedOptionId: "a" });
  assert.equal(third.ok, false);
  assert.equal(third.error.code, "ALREADY_ANSWERED");
});

test("a question timer releases the results when it ends", async (t) => {
  const { connect, session } = await setup(t);
  const teacher = await connect("teacher-1");
  const student = await connect("student-1");
  await student.act("answer:submit", { slideId: "slide-q", selectedOptionId: "b" });

  const tooShort = await teacher.act("question:timer", { seconds: 2 });
  assert.equal(tooShort.ok, false);
  assert.equal(tooShort.error.code, "VALIDATION");

  const started = await teacher.act("question:timer", { seconds: 5 });
  assert.equal(started.ok, true);
  const timed = await student.next((message) => message.type === "session:state" && message.data.questionEndsAt);
  assert.ok(new Date(timed.data.questionEndsAt).getTime() > Date.now());

  const revealed = await student.next((message) => message.type === "results:revealed", 8000);
  assert.equal(revealed.data.myIsCorrect, true);
  assert.equal(session.questionOpen, false);
  assert.deepEqual([...session.revealedSlideIds], ["slide-q"]);
  assert.equal(session.questionTimer.endsAt, null);
});

test("a client that keeps slides gets each slide once, and students hear when the teacher drops out", async (t) => {
  const { connect } = await setup(t);
  const student = await connect("student-1", { caps: ["slideCache"] });
  const first = await student.next((message) => message.type === "session:state");
  assert.ok(first.data.slide, "the first state carries the slide");
  assert.equal(first.data.slideKey, "class:slide-q");
  assert.equal(first.data.teacherOnline, false);

  const teacher = await connect("teacher-1");
  const online = await student.next((message) => message.type === "teacher:presence");
  assert.equal(online.data.online, true);

  await teacher.act("slide:hide", { hidden: true });
  const again = await student.next((message) => message.type === "session:state" && message.data.slideHidden === true);
  assert.equal(again.data.slide, null, "the same slide is not sent twice");
  assert.equal(again.data.slideKey, "class:slide-q");

  const resync = await student.act("state:resync");
  assert.equal(resync.ok, true);
  const full = await student.next((message) => message.type === "session:state" && message.data.slide);
  assert.equal(full.data.slide._id, "slide-q");

  const plain = await connect("student-2");
  const plainState = await plain.next((message) => message.type === "session:state");
  assert.ok(plainState.data.slide, "a client without the cache always gets the slide");
  assert.equal(plainState.data.slideKey, undefined);

  teacher.client.close();
  const offline = await student.next((message) => message.type === "teacher:presence" && message.data.online === false);
  assert.equal(offline.data.online, false);
});

test("students can signal stuck or too fast, the teacher sees who, and a new slide clears it", async (t) => {
  const { connect } = await setup(t);
  const teacher = await connect("teacher-1");
  const student = await connect("student-1");
  const bad = await student.act("signal:set", { kind: "bored" });
  assert.equal(bad.ok, false);
  const stuck = await student.act("signal:set", { kind: "stuck" });
  assert.equal(stuck.ok, true);
  const update = await teacher.next((message) => message.type === "signals:update" && message.data.stuck.length === 1);
  assert.deepEqual(update.data, { stuck: ["student-1"], tooFast: [] });
  const teacherOnly = student.inbox.some((message) => message.type === "signals:update");
  assert.equal(teacherOnly, false, "students never see other students' signals");
  await teacher.act("slide:change", { index: 1 });
  const cleared = await teacher.next((message) => message.type === "signals:update" && message.data.stuck.length === 0);
  assert.deepEqual(cleared.data, { stuck: [], tooFast: [] });
});

test("the lesson copy is read once and then served from memory", async () => {
  const { default: LiveSession } = await import("../models/LiveSession.js");
  const { loadLiveSessionDoc, liveSnapshotCacheStats } = await import("../realtime/liveLessonsGateway.js");
  const original = LiveSession.findOne;
  const id = "64b0000000000000000000aa";
  const snapshot = Object.freeze({ slides: Object.freeze([Object.freeze({ _id: "s1", title: "Hi" })]) });
  const selects = [];
  LiveSession.findOne = () => {
    const query = {
      select(fields) {
        selects.push(fields);
        return query;
      },
      lean: () => query,
    };
    query.then = (resolve, reject) => Promise.resolve(
      selects.at(-1) === "lessonSnapshot"
        ? { _id: id, lessonSnapshot: snapshot }
        : { _id: id, status: "live", set(path, value) { this[path] = value; }, unmarkModified: () => undefined },
    ).then(resolve, reject);
    return query;
  };
  try {
    const before = liveSnapshotCacheStats().entries;
    const first = await loadLiveSessionDoc(id, "school-1");
    const second = await loadLiveSessionDoc(id, "school-1");
    assert.equal(first.lessonSnapshot, snapshot);
    assert.equal(second.lessonSnapshot, snapshot);
    assert.deepEqual(selects, ["-lessonSnapshot", "lessonSnapshot", "-lessonSnapshot"]);
    assert.equal(liveSnapshotCacheStats().entries, before + 1);
  } finally {
    LiveSession.findOne = original;
  }
});
