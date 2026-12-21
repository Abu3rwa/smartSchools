#!/usr/bin/env node
/**
 * Load test for the live lessons socket gateway, run on one machine with no database.
 *
 *   node scripts/loadtest/liveLessonsGatewayLoad.mjs --classes 20 --students 25 --seconds 60 --db-ms 8
 *
 * The parent process runs the real gateway with the database calls replaced by in-memory stand-ins
 * that wait --db-ms each (an Atlas round trip). A child process plays the teachers and students:
 * every student joins, sends the 5-second heartbeat the app sends, and answers each question; every
 * teacher moves through a 12-slide lesson (4 questions, 2 heavy HTML slides) and releases answers.
 *
 * It reports what decides how many classes one server can carry: event loop delay, how long an
 * answer takes to be acknowledged, memory and messages a second. The database here never slows
 * down, so the real limit on Render is the lower of this result and Atlas's own.
 */
import { fork } from "node:child_process";
import { createServer } from "node:http";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, index, all) => {
  if (value.startsWith("--")) pairs.push([value.slice(2), all[index + 1]?.startsWith("--") ? "true" : all[index + 1]]);
  return pairs;
}, []));
const CLASSES = Number(args.classes) || 20;
const STUDENTS = Number(args.students) || 25;
const SECONDS = Number(args.seconds) || 60;
const DB_MS = Number(args["db-ms"] ?? 8);
const SLIDE_EVERY_MS = Number(args["slide-ms"]) || 4000;
const ORIGIN = "http://localhost:3000";
process.env.JWT_SECRET = process.env.JWT_SECRET || "load-test-secret";
process.env.ALLOWED_ORIGINS = ORIGIN;
process.env.LOG_LEVEL = process.env.LOG_LEVEL || "error";

const sessionId = (classIndex) => `64b${String(classIndex).padStart(21, "0")}`;
const teacherId = (classIndex) => `teacher-${classIndex}`;
const studentId = (classIndex, index) => `student-${classIndex}-${index}`;

const buildLesson = () => {
  const heavyHtml = `<section>${"<p>Reading passage with enough text to weigh what a real designed slide weighs.</p>".repeat(380)}</section>`;
  return Array.from({ length: 12 }, (_, index) => {
    const slide = { _id: `slide-${index}`, order: index, type: "content", title: `Slide ${index + 1}`, body: "Teaching point. ".repeat(20) };
    if (index === 2 || index === 7) Object.assign(slide, { type: "html", html: heavyHtml });
    if ([3, 5, 8, 10].includes(index)) {
      Object.assign(slide, {
        type: "question",
        question: {
          kind: "mcq",
          prompt: `Question on slide ${index + 1}?`,
          options: ["a", "b", "c", "d"].map((id) => ({ id, text: `Option ${id.toUpperCase()}` })),
          correctOptionId: "b",
          explanation: "Because B follows the rule.",
        },
      });
    }
    return slide;
  });
};

// ---------------------------------------------------------------- clients (child process)
const runClients = async () => {
  const { default: WebSocket } = await import("ws");
  const { default: jwt } = await import("jsonwebtoken");
  const url = args.url;
  const latencies = [];
  let errors = 0;
  const errorCodes = {};
  const receivedByType = {};
  let closed = 0;
  let received = 0;
  const sockets = [];

  const open = (userId, classIndex, onMessage) => new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { origin: ORIGIN });
    const pending = new Map();
    let seq = 0;
    socket.on("message", (raw) => {
      received += 1;
      const message = JSON.parse(String(raw));
      receivedByType[message.type] = (receivedByType[message.type] || 0) + 1;
      if (message.type === "ack" && pending.has(message.requestId)) {
        const started = pending.get(message.requestId);
        pending.delete(message.requestId);
        if (message.ok === false) {
          errors += 1;
          errorCodes[message.error?.code || message.code || "UNKNOWN"] = (errorCodes[message.error?.code || message.code || "UNKNOWN"] || 0) + 1;
        }
        else if (started.timed) latencies.push(performance.now() - started.at);
      }
      if (message.type === "authenticated") socket.send(JSON.stringify({ type: "join", sessionId: sessionId(classIndex), caps: ["slideCache"] }));
      if (message.type === "joined") resolve(api);
      onMessage?.(message, api);
    });
    socket.on("error", reject);
    socket.on("close", (code, reason) => {
      closed += 1;
      if (process.env.LOAD_DEBUG) console.error("closed", userId, code, String(reason));
    });
    socket.on("open", () => socket.send(JSON.stringify({ type: "auth", token: jwt.sign({ id: userId }, process.env.JWT_SECRET) })));
    const api = {
      socket,
      act(action, data = {}, timed = false) {
        if (socket.readyState !== WebSocket.OPEN) return;
        seq += 1;
        const requestId = `${userId}-${seq}`;
        pending.set(requestId, { at: performance.now(), timed });
        socket.send(JSON.stringify({ type: "action", action, data, requestId }));
      },
    };
    sockets.push(socket);
  });

  const teachers = [];
  for (let classIndex = 0; classIndex < CLASSES; classIndex += 1) {
    teachers.push(await open(teacherId(classIndex), classIndex));
    const joins = [];
    for (let index = 0; index < STUDENTS; index += 1) {
      joins.push(open(studentId(classIndex, index), classIndex, (message, student) => {
        const slide = message.data?.slide;
        if ((message.type === "session:state") && message.data?.questionOpen && slide?.question && student.answeredSlide !== slide._id) {
          student.answeredSlide = slide._id;
          const choice = Math.random() < 0.7 ? "b" : "c";
          setTimeout(() => student.act("answer:submit", { slideId: slide._id, selectedOptionId: choice }, true), 300 + Math.random() * 2500).unref();
        }
      }));
    }
    await Promise.all(joins);
  }
  process.send({ type: "joined", sockets: sockets.length });

  const heartbeat = setInterval(() => {
    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "action", action: "presence:ping", requestId: `ping-${Date.now()}` }));
      }
    }
  }, 5000);

  const lesson = buildLesson();
  const slides = lesson.length;
  const deadline = Date.now() + SECONDS * 1000;
  let index = 0;
  while (Date.now() < deadline) {
    index = (index + 1) % slides;
    teachers.forEach((teacher, classIndex) => {
      setTimeout(() => {
        teacher.act("slide:change", { index }, true);
        if (lesson[index].question) {
          setTimeout(() => teacher.act("results:reveal", {}, true), SLIDE_EVERY_MS * 0.8).unref();
        }
      }, Math.random() * 500).unref();
      void classIndex;
    });
    await sleep(SLIDE_EVERY_MS);
  }
  clearInterval(heartbeat);
  latencies.sort((a, b) => a - b);
  const pick = (p) => (latencies.length ? Math.round(latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))]) : null);
  process.send({
    type: "done",
    acks: latencies.length,
    errors,
    errorCodes,
    received,
    receivedByType,
    closed,
    ackP50: pick(0.5),
    ackP95: pick(0.95),
    ackP99: pick(0.99),
    ackMax: latencies.length ? Math.round(latencies.at(-1)) : null,
  });
  for (const socket of sockets) socket.terminate();
  process.exit(0);
};

// ---------------------------------------------------------------- server (parent process)
const runServer = async () => {
  let dbCalls = 0;
  const dbByCall = {};
  const wait = (name = "other") => {
    dbCalls += 1;
    dbByCall[name] = (dbByCall[name] || 0) + 1;
    return DB_MS > 0 ? sleep(DB_MS) : Promise.resolve();
  };
  const chain = (produce, name) => {
    const query = { name, select: () => query, setOptions: () => query, lean: () => query, sort: () => query, limit: () => query };
    query.then = (resolve, reject) => wait(query.name).then(produce).then(resolve, reject);
    return query;
  };
  const { default: User } = await import("../../models/User.js");
  const { default: Student } = await import("../../models/Student.js");
  const { default: LiveSession } = await import("../../models/LiveSession.js");
  const { default: LiveSessionEvent } = await import("../../models/LiveSessionEvent.js");
  const { default: LiveResponse } = await import("../../models/LiveResponse.js");

  const sessions = new Map();
  const lesson = buildLesson();
  for (let classIndex = 0; classIndex < CLASSES; classIndex += 1) {
    const revealed = [];
    revealed.addToSet = (value) => {
      if (!revealed.includes(value)) revealed.push(value);
    };
    sessions.set(sessionId(classIndex), {
      _id: sessionId(classIndex),
      school: "school-1",
      classId: `class-${classIndex}`,
      teacherId: teacherId(classIndex),
      lessonId: `lesson-${classIndex}`,
      status: "live",
      paused: false,
      currentSlideIndex: 0,
      questionOpen: false,
      allowAnswerChange: true,
      questionTimer: { slideId: "", endsAt: null },
      revealedSlideIds: revealed,
      lessonSnapshot: { title: "Load test", slides: lesson },
      rosterCapturedAt: new Date(),
      rosterSnapshot: Array.from({ length: STUDENTS }, (_, index) => ({ studentId: studentId(classIndex, index), name: `Student ${index + 1}` })),
      startedAt: new Date(),
      createdAt: new Date(),
      eventSeq: 0,
      save: async () => wait("session.save"),
      set(path, value) {
        this[path] = value;
      },
      unmarkModified: () => undefined,
    });
  }
  const responses = new Map();
  const responseKey = (doc) => `${doc.sessionId}:${doc.studentId}:${doc.slideId}`;
  User.findById = (id) => chain(() => ({ _id: id, role: String(id).startsWith("teacher") ? "teacher" : "student", school: "school-1", isActive: true }), "User.findById");
  Student.exists = async () => {
    await wait("Student.exists");
    return true;
  };
  Student.find = (filter = {}) => chain(() => {
    const classId = filter.$or?.[0]?.currentClass || filter.classId || "class-0";
    const classIndex = Number(String(classId).split("-")[1]) || 0;
    return Array.from({ length: STUDENTS }, (_, index) => ({ user: studentId(classIndex, index) }));
  }, "Student.find");
  LiveSession.findOne = (filter = {}) => chain(() => sessions.get(String(filter._id)) || null, "LiveSession.findOne");
  LiveSession.findOneAndUpdate = async (filter) => {
    await wait("LiveSession.findOneAndUpdate");
    const session = sessions.get(String(filter._id));
    if (session) session.eventSeq += 1;
    return { eventSeq: session?.eventSeq || 1 };
  };
  LiveSession.updateOne = async () => {
    await wait("LiveSession.updateOne");
    return { modifiedCount: 1 };
  };
  LiveSessionEvent.create = async (event) => {
    await wait("LiveSessionEvent.create");
    return event;
  };
  LiveSessionEvent.findOne = () => chain(() => null, "LiveSessionEvent.findOne");
  LiveSessionEvent.insertMany = async (rows) => {
    await wait("LiveSessionEvent.insertMany");
    return rows;
  };
  LiveResponse.create = async (doc) => {
    await wait("LiveResponse.create");
    const key = responseKey(doc);
    if (responses.has(key)) throw Object.assign(new Error("duplicate"), { code: 11000 });
    responses.set(key, { ...doc, changeCount: 0 });
    return responses.get(key);
  };
  LiveResponse.findOneAndUpdate = async (filter, update) => {
    await wait("LiveResponse.findOneAndUpdate");
    const key = responseKey(filter);
    const current = responses.get(key);
    if (!current) return null;
    const next = { ...current, ...update.$set, changeCount: current.changeCount + (update.$inc?.changeCount || 0) };
    responses.set(key, next);
    return next;
  };
  LiveResponse.find = (filter = {}) => chain(() => [...responses.values()].filter((row) => (
    String(row.sessionId) === String(filter.sessionId) && (!filter.slideId || String(row.slideId) === String(filter.slideId))
  )), "LiveResponse.find");

  const { initLiveLessonsGateway, LIVE_LESSONS_UPGRADE_PATH } = await import("../../realtime/liveLessonsGateway.js");
  const server = createServer((request, response) => response.end("ok"));
  const wss = initLiveLessonsGateway(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `ws://127.0.0.1:${server.address().port}${LIVE_LESSONS_UPGRADE_PATH}`;

  const loop = monitorEventLoopDelay({ resolution: 10 });
  const heapStart = process.memoryUsage().heapUsed;
  let messagesIn = 0;
  wss.on("connection", (socket) => socket.on("message", () => {
    messagesIn += 1;
  }));

  console.log(`Load test: ${CLASSES} classes × ${STUDENTS} students (${CLASSES * (STUDENTS + 1)} sockets), ${SECONDS}s, ${DB_MS} ms per database call`);
  const child = fork(fileURLToPath(import.meta.url), ["--clients", "true", "--url", url, ...process.argv.slice(2)], {
    env: process.env,
    stdio: ["inherit", "inherit", "inherit", "ipc"],
  });
  const result = await new Promise((resolve, reject) => {
    let started = 0;
    child.on("message", (message) => {
      if (message.type === "joined") {
        console.log(`All ${message.sockets} sockets joined. Running the lesson…`);
        loop.enable();
        started = performance.now();
        messagesIn = 0;
        dbCalls = 0;
        for (const name of Object.keys(dbByCall)) delete dbByCall[name];
      }
      if (message.type === "done") resolve({ ...message, seconds: (performance.now() - started) / 1000 });
    });
    child.on("exit", (code) => {
      if (code) reject(new Error(`client process exited with ${code}`));
    });
  });
  loop.disable();
  const heapMb = (process.memoryUsage().heapUsed - heapStart) / 1048576;
  const report = {
    classes: CLASSES,
    studentsPerClass: STUDENTS,
    sockets: CLASSES * (STUDENTS + 1),
    dbMsPerCall: DB_MS,
    messagesInPerSecond: Math.round(messagesIn / result.seconds),
    databaseCallsPerSecond: Math.round(dbCalls / result.seconds),
    databaseCallsPerSecondByKind: Object.fromEntries(Object.entries(dbByCall)
      .map(([name, count]) => [name, Math.round((count / result.seconds) * 10) / 10])
      .sort((a, b) => b[1] - a[1])),
    messagesOutToClients: result.received,
    messagesOutByType: result.receivedByType,
    socketsClosedEarly: result.closed,
    answersAndActionsAcked: result.acks,
    actionErrors: result.errors,
    actionErrorCodes: result.errorCodes,
    ackMs: { p50: result.ackP50, p95: result.ackP95, p99: result.ackP99, max: result.ackMax },
    eventLoopDelayMs: {
      p50: Math.round(loop.percentile(50) / 1e6),
      p99: Math.round(loop.percentile(99) / 1e6),
      max: Math.round(loop.max / 1e6),
    },
    heapGrowthMb: Math.round(heapMb),
  };
  console.log(JSON.stringify(report, null, 2));
  const healthy = report.eventLoopDelayMs.p99 < 100 && (report.ackMs.p95 ?? 0) < 500 && report.actionErrors === 0;
  console.log(healthy ? "PASS: the server keeps up at this size." : "OVER: the server falls behind at this size.");
  for (const client of wss.clients) client.terminate();
  wss.close();
  server.close();
  process.exit(healthy ? 0 : 2);
};

if (args.clients) await runClients();
else await runServer();
