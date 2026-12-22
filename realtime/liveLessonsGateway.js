import jwt from "jsonwebtoken";
import { isIssuedBeforeSessionsEnded, isRefreshTokenPayload } from "../utils/accessTokenPolicy.js";
import process from "node:process";
import { clearInterval, clearTimeout, setInterval, setTimeout } from "node:timers";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { WebSocketServer } from "ws";
import Class from "../models/Class.js";
import User from "../models/User.js";
import LiveResponse from "../models/LiveResponse.js";
import LiveSession from "../models/LiveSession.js";
import LiveSessionEvent from "../models/LiveSessionEvent.js";
import logger from "../utils/logger.js";
import { isAllowedRequestOrigin } from "../utils/requestOrigins.js";
import {
  getLiveLessonIceServers,
  isLiveLessonVideoEnabled,
  isLiveLessonVoiceEnabled,
} from "../config/liveLessonVoiceConfig.js";
import { createLiveLessonVoice } from "./liveLessonVoice.js";
import { staffClassQuery } from "../helpers/liveLessonAccess.js";
import { resumeLiveSessionPause } from "../services/liveSessionTime.js";
import { chargeEndedLiveLesson } from "../services/sessionBillingService.js";
import {
  appendLiveEvent,
  applyStaffExtras,
  applyStudentAnswer,
  buildSharedState,
  formatRoster,
  groupIdForStudent,
  groupIdsByStudent,
  buildSessionRoster,
  listAllowedUserIds,
  getSessionStudents,
  flushLiveEvents,
  mayStudentJoin,
  queueLiveEvent,
  recentQuestionOpenedAt,
} from "../services/liveLessonService.js";
import { isLiveWrittenKind, liveQuestionKind } from "../constants/liveLessonQuestionKinds.js";
import {
  gradeLiveAnswer,
  isLiveAnswerEmpty,
  resolveLiveQuestionForStudent,
  sanitizeLiveAnswer,
} from "../services/liveLessonQuestionService.js";
import {
  LIVE_SOCKET_DEFLATE,
  LIVENESS_INTERVAL_MS,
  createKeyedQueue,
  isSessionIdShape,
  markAlive,
  outgoingDecision,
  rejectUpgrade,
  runLivenessRound,
  upgradePathname,
} from "./socketSafety.js";
import { buildLiveAnswerSummary } from "../services/liveAnswerSummaryService.js";
import { emitRealtimeEventToUsers } from "./realtimeGateway.js";

const AUTH_TIMEOUT_MS = 10000;
// Answers are at most 4,000 characters and voice offers at most 32 KB, so 64 KB covers
// every real message; the old 1 MB let one client make the server parse a megabyte.
const MAX_MESSAGE_BYTES = 64 * 1024;
export const LIVE_LESSONS_UPGRADE_PATH = "/ws/live-lessons";
const HEARTBEAT_TIMEOUT_MS = 15000;
const RATE_WINDOW_MS = 60 * 1000;
// Presence frames repeat on a timer for every student, so they may reuse a recently
// read session document. Anything that changes lesson state still reads it fresh.
const SESSION_CACHE_TTL_MS = 15000;
const RATE_LIMITS = {
  action: 120,
  join: 20,
  cursor: 1000,
  voice: 120,
  rtc: 600,
};
const OPEN = 1;
const connections = new Set();
const sessionSockets = new Map();

// What one server can carry. The defaults come from the load test in
// scripts/loadtest/liveLessonsGatewayLoad.mjs and can be changed per deploy without a code change.
const positiveInt = (value, fallback) => {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
};
export const LIVE_MAX_CLASSES = positiveInt(process.env.LIVE_MAX_CLASSES, 20);
export const LIVE_MAX_SOCKETS = positiveInt(process.env.LIVE_MAX_SOCKETS, 600);
const LOAD_LOG_INTERVAL_MS = 60_000;
let messagesSinceLog = 0;
let loopDelay = null;

/** Classes and connections open on this server now, against the limit a teacher is warned at. */
export const liveGatewayCapacity = ({ excludeSessionId = "" } = {}) => {
  let classes = 0;
  let sockets = 0;
  const excluded = excludeSessionId ? String(excludeSessionId) : "";
  for (const [key, set] of sessionSockets) {
    if (!set?.size || key === excluded) continue;
    classes += 1;
    sockets += set.size;
  }
  return {
    classes,
    sockets,
    maxClasses: LIVE_MAX_CLASSES,
    maxSockets: LIVE_MAX_SOCKETS,
    full: classes >= LIVE_MAX_CLASSES || sockets >= LIVE_MAX_SOCKETS,
  };
};
const studentPresence = new Map();
const studentStatuses = new Map();
const cursorSpotlights = new Map();
// Teacher actions for one session run one at a time (see createKeyedQueue).
const sessionActionQueue = createKeyedQueue();
// The teacher's live answer panel is refreshed at most this often per session, however many
// students answer at once.
const ANSWER_SUMMARY_INTERVAL_MS = 1000;
const answerSummaryTimers = new Map();
// Question countdowns that release the results when they end, by session.
const questionTimers = new Map();
const QUESTION_TIMER_MIN_SECONDS = 5;
const QUESTION_TIMER_MAX_SECONDS = 900;
// "I'm stuck" and "Too fast" from students, by session, for the slide on screen. They live in
// memory only: a signal is about this moment of the lesson, not a record.
const studentSignals = new Map();
const SIGNAL_KINDS = ["stuck", "too_fast"];

const signalSummary = (sessionId) => {
  const signals = studentSignals.get(sessionKey(sessionId)) || new Map();
  const summary = { stuck: [], tooFast: [] };
  for (const [studentId, kind] of signals) {
    if (kind === "stuck") summary.stuck.push(studentId);
    if (kind === "too_fast") summary.tooFast.push(studentId);
  }
  return summary;
};

const sendSignals = (sessionId) => {
  const data = signalSummary(sessionId);
  for (const socket of sessionSockets.get(sessionKey(sessionId)) || []) {
    if (socket.__liveRole !== "student") send(socket, { type: "signals:update", data });
  }
};

const clearSignals = (sessionId) => {
  if (!studentSignals.get(sessionKey(sessionId))?.size) return;
  studentSignals.delete(sessionKey(sessionId));
  sendSignals(sessionId);
};
// Fields every presence path needs; the lesson copy (all slides) is left in the database.
const PRESENCE_SESSION_FIELDS = "-lessonSnapshot";
const ENROLLMENT_CHECK_TTL_MS = 60 * 1000;

// The lesson copy is written once when a session is created and never changes after, yet it is
// most of a session's size (HTML slides run to 100 KB each). Actions read the small session row
// and take the lesson copy from this cache, so a class of 25 answering a question no longer pulls
// the whole lesson from the database 25 times. Oldest entries go first past the byte budget.
const SNAPSHOT_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const SNAPSHOT_CACHE_MAX_ENTRIES = 200;
const snapshotCache = new Map();
let snapshotCacheBytes = 0;

const forgetSnapshot = (sessionId) => {
  const key = sessionKey(sessionId);
  const entry = snapshotCache.get(key);
  if (!entry) return;
  snapshotCacheBytes -= entry.bytes;
  snapshotCache.delete(key);
};

const rememberSnapshot = (sessionId, snapshot) => {
  const key = sessionKey(sessionId);
  forgetSnapshot(key);
  let bytes = 0;
  try {
    bytes = Buffer.byteLength(JSON.stringify(snapshot));
  } catch {
    return;
  }
  if (bytes > SNAPSHOT_CACHE_MAX_BYTES / 4) return;
  snapshotCache.set(key, { snapshot, bytes });
  snapshotCacheBytes += bytes;
  for (const [oldKey, entry] of snapshotCache) {
    if (snapshotCacheBytes <= SNAPSHOT_CACHE_MAX_BYTES && snapshotCache.size <= SNAPSHOT_CACHE_MAX_ENTRIES) break;
    snapshotCacheBytes -= entry.bytes;
    snapshotCache.delete(oldKey);
  }
};

/**
 * A full session document, as LiveSession.findOne would return it, with the lesson copy taken from
 * the cache. The lesson copy is attached unmarked, so saving the session never writes it back.
 */
export const loadLiveSessionDoc = async (sessionId, schoolId) => {
  const session = await LiveSession.findOne({ _id: sessionId, school: schoolId }).select(PRESENCE_SESSION_FIELDS);
  if (!session) return null;
  const key = sessionKey(session._id);
  let entry = snapshotCache.get(key);
  if (entry) {
    // Most recently used goes to the back of the eviction queue.
    snapshotCache.delete(key);
    snapshotCache.set(key, entry);
  } else {
    const row = await LiveSession.findOne({ _id: session._id, school: schoolId }).select("lessonSnapshot").lean();
    if (!row?.lessonSnapshot) return null;
    rememberSnapshot(session._id, row.lessonSnapshot);
    entry = { snapshot: row.lessonSnapshot };
  }
  session.set("lessonSnapshot", entry.snapshot);
  session.unmarkModified("lessonSnapshot");
  return session;
};

export const liveSnapshotCacheStats = () => ({ entries: snapshotCache.size, bytes: snapshotCacheBytes });

const socketKey = (sessionId, studentId) => `${sessionId}:${studentId}`;
const sessionKey = (sessionId) => String(sessionId);
const send = (socket, payload, { droppable = false } = {}) => {
  if (socket.readyState !== OPEN) return;
  const decision = outgoingDecision(socket.bufferedAmount, { droppable });
  if (decision === "skip") return;
  if (decision === "drop") {
    logger.warn("live_lesson_socket_too_slow", {
      userId: socket.__liveUserId,
      sessionId: socket.__liveSessionId,
      bufferedAmount: socket.bufferedAmount,
    });
    // terminate fires "close", which removes the socket from its room; the client
    // reconnects and gets the current state in one message.
    socket.terminate();
    return;
  }
  socket.send(JSON.stringify(payload));
};

const takeRateToken = (socket, bucket) => {
  const limit = RATE_LIMITS[bucket];
  if (!Number.isFinite(limit)) return true;
  const buckets = socket.__rateBuckets || (socket.__rateBuckets = {});
  const now = Date.now();
  const window = buckets[bucket];
  if (!window || now - window.startedAt >= RATE_WINDOW_MS) {
    buckets[bucket] = { startedAt: now, count: 1 };
    return true;
  }
  window.count += 1;
  return window.count <= limit;
};

const voice = createLiveLessonVoice({
  send,
  isEnabled: () => isLiveLessonVoiceEnabled(),
  isVideoEnabled: () => isLiveLessonVideoEnabled(),
  getIceServers: getLiveLessonIceServers,
});

// Voice has its own message types so it never touches slide state or the database.
const handleVoiceMessage = async (socket, message) => {
  if (!socket.__liveSessionId || socket.__liveSessionEnded) {
    return voice.reject(socket, message, "BAD_STATE", "Join a live lesson first.");
  }
  if (!takeRateToken(socket, message.type)) {
    return voice.reject(socket, message, "RATE_LIMITED", "Too many voice messages. Wait a moment.");
  }
  if (message.type === "rtc") return voice.relay(socket, message);
  if (message.action !== "hello") return voice.handleControl(socket, message);
  const session = await LiveSession.findOne({
    _id: socket.__liveSessionId,
    school: socket.__liveSchoolId,
  }).select("_id status meetingUrl");
  if (!session || session.status === "ended") {
    return voice.reject(socket, message, "SESSION_ENDED", "This lesson has ended.");
  }
  return voice.hello(socket, message, session);
};

const broadcast = (sessionId, payload, teacherOnly = false) => {
  const sockets = sessionSockets.get(sessionKey(sessionId));
  if (!sockets) return;
  for (const socket of sockets) {
    if (!teacherOnly || socket.__liveRole !== "student") send(socket, payload);
  }
};

const broadcastCursorSpotlight = (sessionId, spotlight) => {
  for (const socket of sessionSockets.get(sessionKey(sessionId)) || []) {
    send(socket, { type: "cursor:spotlight", data: spotlight }, { droppable: spotlight.visible });
  }
};

const resetCursorSpotlight = (sessionId) => {
  const sockets = sessionSockets.get(sessionKey(sessionId));
  if (!sockets?.size) {
    cursorSpotlights.delete(sessionKey(sessionId));
    return;
  }
  const spotlight = { enabled: false, visible: false, x: null, y: null };
  cursorSpotlights.set(sessionKey(sessionId), spotlight);
  broadcastCursorSpotlight(sessionId, spotlight);
};

const hideCursorSpotlight = (sessionId) => {
  const current = cursorSpotlights.get(sessionKey(sessionId));
  if (!current?.enabled || !current.visible) return;
  const spotlight = { ...current, visible: false, x: null, y: null };
  cursorSpotlights.set(sessionKey(sessionId), spotlight);
  broadcastCursorSpotlight(sessionId, spotlight);
};

const handleCursorMessage = (socket, message) => {
  if (
    !socket.__liveIsOwner ||
    !socket.__liveSessionId ||
    socket.__liveSessionEnded
  ) {
    return;
  }

  const sessionId = socket.__liveSessionId;
  const action = message.action;
  const data = message.data && typeof message.data === "object" ? message.data : {};
  const current = cursorSpotlights.get(sessionKey(sessionId)) || {
    enabled: false,
    visible: false,
    x: null,
    y: null,
  };

  if (action === "toggle") {
    if (typeof data.enabled !== "boolean") return;
    const now = Date.now();
    if (now - (socket.__lastCursorControlAt || 0) < 100) return;
    socket.__lastCursorControlAt = now;
    const spotlight = data.enabled
      ? { enabled: true, visible: false, x: null, y: null }
      : { enabled: false, visible: false, x: null, y: null };
    cursorSpotlights.set(sessionKey(sessionId), spotlight);
    broadcastCursorSpotlight(sessionId, spotlight);
    return;
  }

  if (!current.enabled) return;
  if (action === "hide") {
    const now = Date.now();
    if (now - (socket.__lastCursorHideAt || 0) < 33) return;
    socket.__lastCursorHideAt = now;
    hideCursorSpotlight(sessionId);
    return;
  }
  if (
    action !== "move" ||
    !Number.isFinite(data.x) ||
    !Number.isFinite(data.y) ||
    data.x < 0 ||
    data.x > 1 ||
    data.y < 0 ||
    data.y > 1
  ) {
    return;
  }

  const now = Date.now();
  if (now - (socket.__lastCursorUpdateAt || 0) < 33) return;
  socket.__lastCursorUpdateAt = now;
  const spotlight = { enabled: true, visible: true, x: data.x, y: data.y };
  cursorSpotlights.set(sessionKey(sessionId), spotlight);
  broadcastCursorSpotlight(sessionId, spotlight);
};

const connectPresence = (socket) => {
  if (socket.__liveRole !== "student") return;
  const key = socketKey(socket.__liveSessionId, socket.__liveUserId);
  const sockets = studentPresence.get(key) || new Set();
  sockets.add(socket);
  studentPresence.set(key, sockets);
};

const removeFromSession = (socket, { markLeft = false } = {}) => {
  const key = sessionKey(socket.__liveSessionId);
  const current = sessionSockets.get(key);
  if (current) {
    current.delete(socket);
    if (current.size === 0) {
      sessionSockets.delete(key);
      cursorSpotlights.delete(key);
      studentStatuses.delete(key);
    }
  }
  if (socket.__liveRole === "student") {
    const presenceKey = socketKey(socket.__liveSessionId, socket.__liveUserId);
    const sockets = studentPresence.get(presenceKey);
    if (sockets) {
      sockets.delete(socket);
      if (!sockets.size) studentPresence.delete(presenceKey);
    }
    if (markLeft && sessionSockets.has(key)) {
      const statuses = studentStatuses.get(key) || new Map();
      statuses.set(String(socket.__liveUserId), "disconnected");
      studentStatuses.set(key, statuses);
    }
  }
};

const detachSocket = (socket) => {
  connections.delete(socket);
  removeFromSession(socket);
  socket.__liveSessionCache = null;
};

const getPresenceMap = (sessionId) => {
  const result = new Map(studentStatuses.get(sessionKey(sessionId)) || []);
  for (const [key, sockets] of studentPresence.entries()) {
    if (!key.startsWith(`${sessionId}:`)) continue;
    const userId = key.slice(String(sessionId).length + 1);
    const active = [...sockets].some(
      (socket) => !socket.__liveAway && Date.now() - socket.__lastPingAt < HEARTBEAT_TIMEOUT_MS,
    );
    const recentlyConnected = [...sockets].some(
      (socket) => Date.now() - socket.__lastPingAt < HEARTBEAT_TIMEOUT_MS,
    );
    result.set(userId, active ? "in_lesson" : recentlyConnected ? "away" : "disconnected");
  }
  return result;
};

const emitRoster = async (session) => {
  const students = await getSessionStudents(session);
  broadcast(session._id, {
    type: "roster:update",
    data: { roster: formatRoster(students, getPresenceMap(session._id)) },
  }, true);
};

/** Shows the "join" pop-up to these students if they have the app open. */
export const announceLiveSession = (session, userIds) => emitRealtimeEventToUsers({
  userIds,
  event: "live-lesson.started",
  data: { sessionId: String(session._id) },
});

/** The student list changed from outside the lesson room, so the teacher's screen needs it again. */
export const refreshLiveSessionRoster = (session) => emitRoster(session);

const teacherOnline = (sessionId) => [...(sessionSockets.get(sessionKey(sessionId)) || [])]
  .some((socket) => socket.__liveIsOwner && socket.readyState === OPEN);

const broadcastTeacherPresence = (sessionId) => {
  const online = teacherOnline(sessionId);
  for (const socket of sessionSockets.get(sessionKey(sessionId)) || []) {
    if (socket.__liveRole === "student") send(socket, { type: "teacher:presence", data: { online } });
  }
};

// A client that says it keeps slides (join caps "slideCache") gets each slide's content once;
// later state messages for the same slide carry only its key. A pause, a hide or a release no
// longer re-sends a 100 KB HTML slide to every phone.
const withSlideCache = (socket, state, cacheKey) => {
  if (!socket.__slideCache || !state?.slide?._id) return state;
  const slideKey = `${cacheKey}:${String(state.slide._id)}`;
  if (socket.__sentSlides?.has(slideKey)) return { ...state, slide: null, slideKey };
  if (!socket.__sentSlides) socket.__sentSlides = new Set();
  socket.__sentSlides.add(slideKey);
  return { ...state, slideKey };
};

// `only` sends the state to one socket instead of the whole room. A join uses it: the room
// already has the state, so re-sending the slide to everyone on every join only costs data
// (30 students joining meant about 450 slide messages).
const broadcastState = async (session, { only = null } = {}) => {
  const sockets = only
    ? [only].filter((socket) => socket.readyState === OPEN)
    : [...(sessionSockets.get(sessionKey(session._id)) || [])];
  if (!sockets.length) return;
  const slide = (session.lessonSnapshot?.slides || [])[session.currentSlideIndex] || null;
  const leveled = Boolean(slide?.variants?.length);
  const studentSockets = sockets.filter((socket) => socket.__liveRole === "student");
  const staffSockets = sockets.filter((socket) => socket.__liveRole !== "student");

  // One enrollment read and one answer read for the whole room, instead of a
  // round trip per socket on every slide change.
  const enrolledIds = studentSockets.length ? await listAllowedUserIds(session) : null;
  const answers = studentSockets.length && slide
    ? await LiveResponse.find({
        sessionId: session._id,
        slideId: String(slide._id),
        studentId: { $in: [...new Set(studentSockets.map((socket) => socket.__liveUserId))] },
      })
        .select("studentId selectedOptionId response text isCorrect score grade")
        .lean()
    : [];
  const answerByStudent = new Map(answers.map((answer) => [String(answer.studentId), answer]));
  // Groups only matter while the slide is levelled, so a normal lesson never pays for the read.
  const groupByStudent = studentSockets.length && leveled
    ? await groupIdsByStudent(session, studentSockets.map((socket) => socket.__liveUserId))
    : null;

  // One payload per level, not per student: a class of thirty on three levels builds three states.
  const sharedByLevel = new Map();
  const sharedForLevel = (groupId) => {
    const key = groupId || "class";
    if (!sharedByLevel.has(key)) sharedByLevel.set(key, buildSharedState(session, { groupId }));
    return sharedByLevel.get(key);
  };

  for (const socket of studentSockets) {
    socket.__liveSessionCache = { id: String(session._id), at: Date.now(), session };
    if (!enrolledIds.has(String(socket.__liveUserId))) {
      fail(socket, null, "FORBIDDEN", "You are no longer enrolled in this class.");
      socket.close(1008, "Class enrollment changed");
      continue;
    }
    const groupId = groupByStudent?.get(String(socket.__liveUserId)) || null;
    const studentState = {
      ...applyStudentAnswer(sharedForLevel(groupId), answerByStudent.get(String(socket.__liveUserId)) || null),
      teacherOnline: teacherOnline(session._id),
    };
    send(socket, {
      type: "session:state",
      data: withSlideCache(socket, studentState, groupId || "class"),
    });
  }

  if (!staffSockets.length) return;
  const staffState = applyStaffExtras(
    buildSharedState(session),
    formatRoster(await getSessionStudents(session), getPresenceMap(session._id)),
    await loadAnswerSummary(session),
  );
  staffState.signals = signalSummary(session._id);
  for (const socket of staffSockets) {
    socket.__liveSessionCache = { id: String(session._id), at: Date.now(), session };
    send(socket, { type: "teacher:state", data: withSlideCache(socket, staffState, "staff") });
  }
};


// Everything the teacher's live answer panel needs for the slide on screen.
const loadAnswerSummary = async (session) => {
  const slide = (session.lessonSnapshot?.slides || [])[session.currentSlideIndex] || null;
  if (!slide?.question) return null;
  const [responses, roster] = await Promise.all([
    LiveResponse.find({ sessionId: session._id, slideId: String(slide._id) })
      .select("studentId selectedOptionId response text isCorrect score grade changeCount")
      .lean(),
    getSessionStudents(session),
  ]);
  const groups = slide.variants?.length
    ? await groupIdsByStudent(session, roster.map((student) => student.studentId))
    : null;
  return buildLiveAnswerSummary({
    slide,
    responses,
    roster,
    questionFor: groups
      ? (studentId) => resolveLiveQuestionForStudent(slide, groups.get(String(studentId)) || null)
      : null,
  });
};

const sendAnswerSummary = async (sessionId, schoolId) => {
  const staff = [...(sessionSockets.get(sessionKey(sessionId)) || [])]
    .filter((socket) => socket.__liveRole !== "student");
  if (!staff.length) return;
  const session = await loadLiveSessionDoc(sessionId, schoolId);
  if (!session || session.status === "ended") return;
  const summary = await loadAnswerSummary(session);
  for (const socket of staff) send(socket, { type: "answers:update", data: summary });
};

// Sends at once, then at most once a second while answers keep arriving, so thirty students
// answering together cost the teacher a couple of messages, not thirty.
const scheduleAnswerSummary = (sessionId, schoolId) => {
  const key = sessionKey(sessionId);
  const current = answerSummaryTimers.get(key);
  if (current) {
    current.dirty = true;
    return;
  }
  const entry = { dirty: false, timer: null };
  answerSummaryTimers.set(key, entry);
  const run = () => sendAnswerSummary(sessionId, schoolId).catch((error) => {
    logger.error("live_lesson_answer_summary_failed", { error: error?.message || String(error), sessionId: key });
  });
  void run();
  entry.timer = setTimeout(() => {
    answerSummaryTimers.delete(key);
    if (entry.dirty) scheduleAnswerSummary(sessionId, schoolId);
  }, ANSWER_SUMMARY_INTERVAL_MS);
  entry.timer.unref?.();
};

const clearQuestionTimer = (session) => {
  const key = sessionKey(session._id);
  const timer = questionTimers.get(key);
  if (timer) clearTimeout(timer);
  questionTimers.delete(key);
  if (session.questionTimer?.endsAt) session.questionTimer = { slideId: "", endsAt: null };
};

/** Closes the open question on screen and records the release. The caller saves nothing more. */
const revealCurrentQuestion = async (session, actor) => {
  const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
  session.revealedSlideIds.addToSet(String(slide._id));
  if (session.questionOpen) {
    await appendLiveEvent(session, "question:closed", actor, { slideId: String(slide._id) });
  }
  session.questionOpen = false;
  clearQuestionTimer(session);
  await session.save();
  await appendLiveEvent(session, "results:revealed", actor, { slideId: String(slide._id) });
};

const sendRevealedResults = async (session) => {
  const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
  const responses = await LiveResponse.find({ sessionId: session._id, slideId: String(slide._id) })
    .select("studentId isCorrect score")
    .lean();
  for (const client of sessionSockets.get(sessionKey(session._id)) || []) {
    if (client.__liveRole !== "student") continue;
    const result = responses.find((response) => String(response.studentId) === String(client.__liveUserId));
    send(client, {
      type: "results:revealed",
      data: {
        slideId: String(slide._id),
        // A written answer has no verdict yet: null keeps the popup honest that the teacher
        // still has to mark it.
        myIsCorrect: result?.isCorrect ?? null,
        ...(result?.score === null || result?.score === undefined ? {} : { myScore: result.score }),
      },
    });
  }
};

// When a question countdown ends, the server releases the results itself, in the session's
// action order, so it never races a teacher click.
const armQuestionTimer = (sessionId, schoolId, slideId, endsAt) => {
  const key = sessionKey(sessionId);
  const existing = questionTimers.get(key);
  if (existing) clearTimeout(existing);
  const delay = Math.max(0, new Date(endsAt).getTime() - Date.now());
  const timer = setTimeout(() => {
    questionTimers.delete(key);
    void sessionActionQueue.run(key, async () => {
      const session = await loadLiveSessionDoc(sessionId, schoolId);
      if (!session || session.status !== "live" || session.paused || !session.questionOpen) return;
      const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
      if (!slide?.question || String(slide._id) !== String(slideId)) return;
      if (String(session.questionTimer?.slideId) !== String(slideId)) return;
      await revealCurrentQuestion(session, { role: "system" });
      await sendRevealedResults(session);
      await broadcastState(session);
    }).catch((error) => {
      logger.error("live_lesson_question_timer_failed", { error: error?.message || String(error), sessionId: key });
    });
  }, delay);
  timer.unref?.();
  questionTimers.set(key, timer);
};

const fail = (socket, requestId, code, message) =>
  send(socket, { type: "ack", requestId, ok: false, error: { code, message } });

const persistPresence = async (session, socket, action, reason) => {
  const now = new Date();
  const payload = { studentId: String(socket.__liveUserId) };
  if (reason) payload.reason = reason;
  await appendLiveEvent(
    session,
    action === "away" ? "presence:away" : "presence:back",
    { role: "student", userId: socket.__liveUserId },
    payload,
    now,
  );
  socket.__liveAway = action === "away";
  const statuses = studentStatuses.get(sessionKey(session._id)) || new Map();
  const sockets = studentPresence.get(socketKey(session._id, socket.__liveUserId)) || new Set();
  statuses.set(
    String(socket.__liveUserId),
    [...sockets].some((candidate) => !candidate.__liveAway) ? "in_lesson" : "away",
  );
  studentStatuses.set(sessionKey(session._id), statuses);
  await emitRoster(session);
};

const handleAction = async (socket, message) => {
  const { action, data = {}, requestId } = message;
  // A heartbeat from a socket that never went quiet only proves the socket is alive, so it
  // touches no database. Every student sends one every 5 seconds.
  if (action === "presence:ping" && !socket.__heartbeatLost) {
    if (socket.__liveSessionEnded) {
      return fail(socket, requestId, "SESSION_ENDED", "This session has ended.");
    }
    socket.__lastPingAt = Date.now();
    return send(socket, { type: "ack", requestId, ok: true });
  }
  const presenceOnly = ["presence:ping", "presence:away", "presence:back"].includes(action);
  const cacheable = action === "presence:ping" || action === "session:state";
  const cached = socket.__liveSessionCache;
  let session = cacheable
    && cached?.id === String(socket.__liveSessionId)
    && Date.now() - cached.at < SESSION_CACHE_TTL_MS
    ? cached.session
    : null;
  if (!session) {
    // Presence only writes an event and refreshes the roster, so it leaves every slide of the
    // lesson copy in the database. A partial document is never cached for other actions.
    session = presenceOnly
      ? await LiveSession.findOne({ _id: socket.__liveSessionId, school: socket.__liveSchoolId })
        .select(PRESENCE_SESSION_FIELDS)
      : await loadLiveSessionDoc(socket.__liveSessionId, socket.__liveSchoolId);
    if (session && !presenceOnly) {
      socket.__liveSessionCache = { id: String(session._id), at: Date.now(), session };
    }
  }
  if (!session) return fail(socket, requestId, "NOT_FOUND", "Live session not found.");
  if (session.status === "ended" && action !== "session:state") {
    return fail(socket, requestId, "SESSION_ENDED", "This session has ended.");
  }
  if (action === "state:resync") {
    // The client lost a cached slide (a new tab, a cleared memory): send everything again.
    socket.__sentSlides = new Set();
    send(socket, { type: "ack", requestId, ok: true });
    await broadcastState(session, { only: socket });
    return;
  }
  const isTeacher = socket.__liveRole !== "student";
  const userId = String(socket.__liveUserId);
  // Enrollment is proved at join and re-checked for every socket on every state
  // broadcast, so a heartbeat-only frame does not need its own read; the moment a
  // student stops being enrolled the next broadcast closes their socket.
  // A passed check is trusted for a minute, so a class answering at once doesn't add one
  // enrollment read per answer; the broadcast check above still closes a removed student.
  if (!isTeacher && action !== "presence:ping" && Date.now() - (socket.__enrollmentCheckedAt || 0) > ENROLLMENT_CHECK_TTL_MS) {
    if (!(await mayStudentJoin(session, userId))) {
      return fail(socket, requestId, "FORBIDDEN", "You are no longer enrolled in this class.");
    }
    socket.__enrollmentCheckedAt = Date.now();
  }

  if (action === "presence:ping") {
    socket.__lastPingAt = Date.now();
    if (socket.__heartbeatLost) {
      socket.__heartbeatLost = false;
      socket.__liveAway = false;
      const statuses = studentStatuses.get(sessionKey(session._id)) || new Map();
      statuses.set(userId, "in_lesson");
      studentStatuses.set(sessionKey(session._id), statuses);
      await appendLiveEvent(
  session,
  "presence:back",
  { role: "student", userId: socket.__liveUserId },
  { studentId: userId, reason: "heartbeat_resumed" },
      );
      await emitRoster(session);
    }
    return send(socket, { type: "ack", requestId, ok: true });
  }
  if (action === "presence:away" || action === "presence:back") {
    if (isTeacher) return fail(socket, requestId, "FORBIDDEN", "Only students report presence.");
    const expectedReason = action.endsWith("away") ? "visibility_hidden" : "visibility_visible";
    if (data.reason && data.reason !== expectedReason) {
      return fail(socket, requestId, "VALIDATION", "Invalid presence event reason.");
    }
    await persistPresence(session, socket, action.endsWith("away") ? "away" : "back", data.reason);
    return send(socket, { type: "ack", requestId, ok: true });
  }
  if (!isTeacher && action === "signal:set") {
    if (session.status !== "live") return fail(socket, requestId, "BAD_STATE", "The lesson is not live.");
    const kind = data.kind === null ? null : String(data.kind || "");
    if (kind !== null && !SIGNAL_KINDS.includes(kind)) {
      return fail(socket, requestId, "VALIDATION", "Unknown signal.");
    }
    const key = sessionKey(session._id);
    const signals = studentSignals.get(key) || new Map();
    if (kind) signals.set(userId, kind);
    else signals.delete(userId);
    studentSignals.set(key, signals);
    send(socket, { type: "ack", requestId, ok: true, data: { kind } });
    sendSignals(session._id);
    return;
  }
  if (!isTeacher) {
    if (action !== "answer:submit") {
      return fail(socket, requestId, "FORBIDDEN", "Students cannot control the lesson.");
    }
    const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
    if (
      session.status !== "live" ||
      session.paused ||
      !session.questionOpen ||
      !slide?.question ||
      String(slide._id) !== String(data.slideId)
    ) {
      return fail(socket, requestId, "QUESTION_CLOSED", "This question is not open for answers.");
    }
    const submittedAt = new Date();
    // A levelled slide sends each group its own question, so the answer is checked and graded
    // against the version this student was actually shown.
    const groupId = slide.variants?.length ? await groupIdForStudent(session, userId) : null;
    const question = resolveLiveQuestionForStudent(slide, groupId);
    const kind = liveQuestionKind(question);
    const answer = sanitizeLiveAnswer(question, data);
    if (isLiveAnswerEmpty(question, answer)) {
      return fail(socket, requestId, "VALIDATION", "Answer the question before submitting it.");
    }
    const graded = gradeLiveAnswer(question, answer);
    const openedAt = recentQuestionOpenedAt(session._id, String(slide._id));
    const openedEvent = openedAt ? { at: openedAt } : await LiveSessionEvent.findOne({
      sessionId: session._id,
      type: "question:opened",
      "payload.slideId": String(slide._id),
    }).sort({ seq: -1 }).lean();
    let response = await LiveResponse.create({
      school: session.school,
      sessionId: session._id,
      studentId: socket.__liveUserId,
      slideId: String(slide._id),
      selectedOptionId: answer.selectedOptionId || "",
      ...("response" in answer ? { response: answer.response } : {}),
      ...("text" in answer ? { text: answer.text } : {}),
      isCorrect: graded.isCorrect,
      score: graded.score,
      grade: {
        status: graded.status,
        source: isLiveWrittenKind(kind) ? "teacher" : "objective",
        released: false,
        feedback: graded.feedback,
      },
      submittedAt,
      latencyMs: openedEvent ? Math.max(0, submittedAt.getTime() - new Date(openedEvent.at).getTime()) : 0,
    }).catch(async (error) => {
      if (error?.code === 11000) return null;
      throw error;
    });
    let changed = false;
    if (!response && session.allowAnswerChange !== false) {
      // The question is still open and the teacher lets students change their mind: the stored
      // answer is replaced, so the one in place at release is the one that counts.
      response = await LiveResponse.findOneAndUpdate(
        { sessionId: session._id, studentId: socket.__liveUserId, slideId: String(slide._id) },
        {
          $set: {
            selectedOptionId: answer.selectedOptionId || "",
            response: "response" in answer ? answer.response : null,
            text: "text" in answer ? answer.text : "",
            isCorrect: graded.isCorrect,
            score: graded.score,
            grade: {
              status: graded.status,
              source: isLiveWrittenKind(kind) ? "teacher" : "objective",
              released: false,
              feedback: graded.feedback,
            },
            submittedAt,
            latencyMs: openedEvent ? Math.max(0, submittedAt.getTime() - new Date(openedEvent.at).getTime()) : 0,
          },
          $inc: { changeCount: 1 },
        },
        { new: true },
      );
      changed = Boolean(response);
    }
    if (!response) return fail(socket, requestId, "ALREADY_ANSWERED", "Your answer has already been submitted.");
    queueLiveEvent(
      session,
      changed ? "answer:changed" : "answer:submitted",
      { role: "student", userId: socket.__liveUserId },
      {
        studentId: userId,
        slideId: String(slide._id),
        kind,
        ...(groupId ? { groupId } : {}),
        ...(answer.selectedOptionId ? { selectedOptionId: answer.selectedOptionId } : {}),
        isCorrect: response.isCorrect,
        ...(response.score === null || response.score === undefined ? {} : { score: response.score }),
        latencyMs: response.latencyMs,
      },
      submittedAt,
    );
    send(socket, {
      type: "ack",
      requestId,
      ok: true,
      data: { locked: session.allowAnswerChange === false, changed },
    });
    scheduleAnswerSummary(session._id, session.school);
    return;
  }

  if (String(session.teacherId) !== userId) {
    return fail(socket, requestId, "FORBIDDEN", "Only the session teacher can control it.");
  }
  if (
    session.paused &&
    !["session:resume", "session:pause", "session:end"].includes(action)
  ) {
    return fail(socket, requestId, "SESSION_PAUSED", "Resume the lesson before controlling it.");
  }
  // Answers logged in the last moment are written before the teacher's action, so the event log
  // keeps "answered, then released" in that order.
  await flushLiveEvents(session._id);
  if (action === "session:start") {
    if (session.status !== "waiting") return fail(socket, requestId, "BAD_STATE", "Only a waiting session can start.");
    if (session.scheduledAt) {
      session.rosterSnapshot = await buildSessionRoster(session);
      session.rosterCapturedAt = new Date();
    }
    session.status = "live";
    session.paused = false;
    session.startedAt = new Date();
    const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
    session.questionOpen = Boolean(
      slide?.question && !session.revealedSlideIds.includes(String(slide._id)),
    );
    await session.save();
    await appendLiveEvent(session, "session:started", { role: "teacher", userId: socket.__liveUserId });
    // Students with the app open hear about the lesson at once instead of on their next check.
    try {
      announceLiveSession(session, [...(await listAllowedUserIds(session))]);
    } catch (error) {
      logger.warn("live_lesson_start_notice_failed", { error: error?.message || String(error) });
    }
    if (session.questionOpen) {
      await appendLiveEvent(
        session,
        "question:opened",
        { role: "teacher", userId: socket.__liveUserId },
        { slideId: String(slide._id) },
      );
    }
  } else if (action === "session:pause" || action === "session:resume") {
    if (session.status !== "live") {
      return fail(socket, requestId, "BAD_STATE", "Only a live session can be paused or resumed.");
    }
    const paused = action === "session:pause";
    if (Boolean(session.paused) === paused) {
      return fail(socket, requestId, "BAD_STATE", paused ? "The session is already paused." : "The session is not paused.");
    }
    const currentSlide = session.lessonSnapshot.slides[session.currentSlideIndex];
    if (paused) {
      session.paused = true;
      session.pausedAt = new Date();
      clearQuestionTimer(session);
      if (session.questionOpen) {
        session.questionOpen = false;
        await appendLiveEvent(
          session,
          "question:closed",
          { role: "teacher", userId: socket.__liveUserId },
          { slideId: String(currentSlide._id) },
        );
      }
    } else {
      resumeLiveSessionPause(session);
      session.questionOpen = Boolean(
        currentSlide?.question && !session.revealedSlideIds.includes(String(currentSlide._id)),
      );
    }
    await session.save();
    await appendLiveEvent(
      session,
      paused ? "session:paused" : "session:resumed",
      { role: "teacher", userId: socket.__liveUserId },
    );
    if (!paused && session.questionOpen) {
      await appendLiveEvent(
        session,
        "question:opened",
        { role: "teacher", userId: socket.__liveUserId },
        { slideId: String(currentSlide._id) },
      );
    }
  } else if (action === "slide:change") {
    const index = Number(data.index);
    if (!Number.isInteger(index) || index < 0 || index >= session.lessonSnapshot.slides.length) {
      return fail(socket, requestId, "VALIDATION", "Slide index is out of range.");
    }
    if (session.status !== "live") return fail(socket, requestId, "BAD_STATE", "Start the lesson before changing slides.");
    const current = session.lessonSnapshot.slides[session.currentSlideIndex];
    if (session.questionOpen && current?.question) {
      session.questionOpen = false;
      await appendLiveEvent(session, "question:closed", { role: "teacher", userId: socket.__liveUserId }, { slideId: String(current._id) });
    }
    clearQuestionTimer(session);
    session.currentSlideIndex = index;
    session.slideHidden = false;
    const slide = session.lessonSnapshot.slides[index];
    session.questionOpen = Boolean(
      slide?.question && !session.revealedSlideIds.includes(String(slide._id)),
    );
    await session.save();
    await appendLiveEvent(session, "slide:changed", { role: "teacher", userId: socket.__liveUserId }, { index, slideId: String(slide._id) });
    hideCursorSpotlight(session._id);
    clearSignals(session._id);
    if (session.questionOpen) {
      await appendLiveEvent(
        session,
        "question:opened",
        { role: "teacher", userId: socket.__liveUserId },
        { slideId: String(slide._id) },
      );
    }
  } else if (action === "slide:hide") {
    if (session.status !== "live" || typeof data.hidden !== "boolean") {
      return fail(socket, requestId, "VALIDATION", "A live session and a boolean hidden value are required.");
    }
    session.slideHidden = data.hidden;
    await session.save();
    const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
    await appendLiveEvent(session, "slide:hidden", { role: "teacher", userId: socket.__liveUserId }, { hidden: data.hidden, slideId: String(slide._id) });
    if (data.hidden) hideCursorSpotlight(session._id);
  } else if (action === "students:fullscreen") {
    if (session.status !== "live" || typeof data.enabled !== "boolean") {
      return fail(socket, requestId, "VALIDATION", "A live session and a boolean fullscreen value are required.");
    }
    session.studentsFullscreen = data.enabled;
    await session.save();
    await appendLiveEvent(
      session,
      data.enabled ? "students:fullscreen" : "students:fullscreen-exited",
      { role: "teacher", userId: socket.__liveUserId },
      { enabled: data.enabled },
    );
  } else if (action === "results:reveal") {
    const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
    if (session.status !== "live" || !slide?.question) {
      return fail(socket, requestId, "BAD_STATE", "The current slide is not a live question.");
    }
    await revealCurrentQuestion(session, { role: "teacher", userId: socket.__liveUserId });
  } else if (action === "question:timer") {
    const slide = session.lessonSnapshot.slides[session.currentSlideIndex];
    const seconds = Number(data.seconds);
    if (session.status !== "live" || !slide?.question || !session.questionOpen) {
      return fail(socket, requestId, "BAD_STATE", "Open a live question before starting its timer.");
    }
    if (!Number.isInteger(seconds) || (seconds !== 0 && (seconds < QUESTION_TIMER_MIN_SECONDS || seconds > QUESTION_TIMER_MAX_SECONDS))) {
      return fail(socket, requestId, "VALIDATION", `A question timer runs ${QUESTION_TIMER_MIN_SECONDS} to ${QUESTION_TIMER_MAX_SECONDS} seconds, or 0 to stop it.`);
    }
    clearQuestionTimer(session);
    if (seconds > 0) {
      const endsAt = new Date(Date.now() + seconds * 1000);
      session.questionTimer = { slideId: String(slide._id), endsAt };
      armQuestionTimer(session._id, session.school, String(slide._id), endsAt);
    }
    await session.save();
    await appendLiveEvent(
      session,
      seconds > 0 ? "question:timer-started" : "question:timer-stopped",
      { role: "teacher", userId: socket.__liveUserId },
      { slideId: String(slide._id), ...(seconds > 0 ? { seconds } : {}) },
    );
  } else if (action === "settings:update") {
    if (typeof data.allowAnswerChange !== "boolean") {
      return fail(socket, requestId, "VALIDATION", "Send a live lesson setting to change.");
    }
    session.allowAnswerChange = data.allowAnswerChange;
    await session.save();
    await appendLiveEvent(
      session,
      "settings:changed",
      { role: "teacher", userId: socket.__liveUserId },
      { allowAnswerChange: data.allowAnswerChange },
    );
  } else if (action === "session:end") {
    if (session.status === "waiting") return fail(socket, requestId, "BAD_STATE", "Start the session before ending it.");
    // The REST end button can run at the same moment. Only the first to flip the status
    // ends the lesson, so the end event and the billing run once.
    const endedAt = new Date();
    const claimed = await LiveSession.updateOne(
      { _id: session._id, school: session.school, status: "live" },
      { $set: { status: "ended", endedAt } },
    );
    if (!claimed.modifiedCount) {
      return fail(socket, requestId, "SESSION_ENDED", "This session has already ended.");
    }
    session.status = "ended";
    session.endedAt = endedAt;
    resumeLiveSessionPause(session, session.endedAt);
    session.questionOpen = false;
    session.studentsFullscreen = false;
    clearQuestionTimer(session);
    await session.save();
    for (const client of sessionSockets.get(sessionKey(session._id)) || []) {
      client.__liveSessionEnded = true;
    }
    resetCursorSpotlight(session._id);
    voice.closeSession(session._id);
    await appendLiveEvent(session, "session:ended", { role: "teacher", userId: socket.__liveUserId });
    void chargeEndedLiveLesson(session._id, session.school).catch((error) => {
      logger.error("live_session_billing_failed", {
        error: error?.message || String(error),
        sessionId: String(session._id),
      });
    });
  } else {
    return fail(socket, requestId, "VALIDATION", "Unknown lesson action.");
  }

  send(socket, { type: "ack", requestId, ok: true });
  if (action === "results:reveal") await sendRevealedResults(session);
  await broadcastState(session);
}

const authenticate = async (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (!decoded?.id || isRefreshTokenPayload(decoded)) return null;
  const user = await User.findById(decoded.id)
    .select("_id role school department isActive +sessionsValidAfter")
    .setOptions({ skipTenantFilter: true });
  if (!user || !user.isActive || !user.school) return null;
  if (isIssuedBeforeSessionsEnded(decoded, user)) return null;
  return user;
};

const canObserveSession = async (user, session) => {
  const access = await staffClassQuery(user, session.school, session.classId, {
    requireActiveTeacher: true,
  });
  if (!access) return false;
  if (access.scope?.wholeSchool) {
    // Documented school-wide principal mode. Logged because a principal who was
    // never given a department should not silently gain this reach.
    logger.warn("live_lessons_whole_school_principal_access", {
      userId: String(user._id),
      sessionId: String(session._id),
      schoolId: String(session.school),
    });
  }
  return Boolean(await Class.exists(access.query));
};

export const initLiveLessonsGateway = (httpServer) => {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: { ...LIVE_SOCKET_DEFLATE },
  });
  httpServer.on("upgrade", (request, socket, head) => {
    // An unreadable address returns null here instead of throwing; the server's last
    // upgrade listener closes it.
    if (upgradePathname(request) !== LIVE_LESSONS_UPGRADE_PATH) return;
    if (!isAllowedRequestOrigin(request.headers.origin)) {
      logger.warn("live_lessons_origin_blocked", { origin: request.headers.origin });
      rejectUpgrade(socket, "403 Forbidden");
      return;
    }
    wss.handleUpgrade(request, socket, head, (webSocket) => {
      wss.emit("connection", webSocket, request);
    });
  });

  wss.on("connection", (socket) => {
    connections.add(socket);
    markAlive(socket);
    socket.on("pong", () => markAlive(socket));
    let isAuthenticated = false;
    const timeout = setTimeout(() => {
      if (!isAuthenticated) socket.close(1008, "Authentication timeout");
    }, AUTH_TIMEOUT_MS);

    socket.on("message", (raw) => {
      messagesSinceLog += 1;
      void (async () => {
        let message;
        try {
          message = JSON.parse(String(raw));
        } catch {
          return fail(socket, null, "VALIDATION", "Invalid WebSocket message.");
        }

        if (!isAuthenticated) {
          if (message.type !== "auth" || typeof message.token !== "string") {
            socket.close(1008, "Authentication required");
            return;
          }
          const user = await authenticate(message.token);
          if (!user) {
            socket.close(1008, "Unauthorized");
            return;
          }
          clearTimeout(timeout);
          isAuthenticated = true;
          socket.__liveUser = user;
          socket.__liveUserId = String(user._id);
          socket.__liveSchoolId = String(user.school);
          socket.__liveRole = user.role;
          socket.__lastPingAt = Date.now();
          send(socket, { type: "authenticated", data: { role: user.role } });
          return;
        }

        if (message.type === "join") {
          if (!takeRateToken(socket, "join")) {
            return fail(socket, message.requestId, "RATE_LIMITED", "Too many join attempts. Wait a moment and try again.");
          }
          if (!isSessionIdShape(message.sessionId)) {
            return fail(socket, message.requestId, "NOT_FOUND", "Live session not found.");
          }
          const session = await loadLiveSessionDoc(message.sessionId, socket.__liveSchoolId);
          if (!session) return fail(socket, message.requestId, "NOT_FOUND", "Live session not found.");
          if (session.status === "ended") return fail(socket, message.requestId, "SESSION_ENDED", "This lesson has ended.");
          if (socket.__liveRole === "student") {
            if (!(await mayStudentJoin(session, socket.__liveUserId))) {
              return fail(socket, message.requestId, "FORBIDDEN", "This lesson is not open to you.");
            }
            socket.__enrollmentCheckedAt = Date.now();
          } else if (
            String(session.teacherId) !== socket.__liveUserId &&
            !(await canObserveSession(socket.__liveUser, session))
          ) {
            return fail(socket, message.requestId, "FORBIDDEN", "You are not authorized to view this class session.");
          }
          if (socket.__liveSessionId && socket.__liveSessionId !== String(session._id)) {
            voice.leave(socket, { immediate: true });
            removeFromSession(socket, { markLeft: true });
          }
          socket.__liveSessionId = String(session._id);
          socket.__liveSessionCache = { id: String(session._id), at: Date.now(), session };
          socket.__liveIsOwner = String(session.teacherId) === socket.__liveUserId;
          socket.__slideCache = Array.isArray(message.caps) && message.caps.includes("slideCache");
          socket.__sentSlides = new Set();
          socket.__liveSessionEnded = false;
          const sockets = sessionSockets.get(sessionKey(session._id)) || new Set();
          sockets.add(socket);
          sessionSockets.set(sessionKey(session._id), sockets);
          socket.__lastPingAt = Date.now();
          socket.__liveAway = false;
          connectPresence(socket);
          const statuses = studentStatuses.get(sessionKey(session._id)) || new Map();
          if (socket.__liveRole === "student") {
            statuses.set(socket.__liveUserId, "in_lesson");
            await appendLiveEvent(
              session,
              "presence:joined",
              { role: "student", userId: socket.__liveUserId },
              { studentId: socket.__liveUserId },
            );
          }
          studentStatuses.set(sessionKey(session._id), statuses);
          send(socket, { type: "joined", data: { sessionId: String(session._id) } });
          await broadcastState(session, { only: socket });
          if (socket.__liveIsOwner) broadcastTeacherPresence(session._id);
          await emitRoster(session);
          send(socket, {
            type: "cursor:spotlight",
            data: cursorSpotlights.get(sessionKey(session._id)) || {
              enabled: false,
              visible: false,
              x: null,
              y: null,
            },
          });
          return;
        }
        if (message.type === "cursor") {
          if (!takeRateToken(socket, "cursor")) return;
          handleCursorMessage(socket, message);
          return;
        }
        if (message.type === "voice" || message.type === "rtc") {
          await handleVoiceMessage(socket, message);
          return;
        }
        if (message.type === "action") {
          if (!socket.__liveSessionId) return fail(socket, message.requestId, "BAD_STATE", "Join a lesson first.");
          if (!takeRateToken(socket, "action")) {
            return fail(socket, message.requestId, "RATE_LIMITED", "Too many live lesson actions. Wait a moment and try again.");
          }
          // Teacher actions change the session, so one session's run in the order they
          // arrived. Student answers and heartbeats don't wait behind them.
          if (socket.__liveRole !== "student") {
            await sessionActionQueue.run(sessionKey(socket.__liveSessionId), () => handleAction(socket, message));
          } else {
            await handleAction(socket, message);
          }
          return;
        }
        fail(socket, message.requestId, "VALIDATION", "Unknown live lesson message.");
      })().catch((error) => {
        logger.error("live_lesson_websocket_action_failed", {
          error: error?.message || String(error),
          userId: socket.__liveUserId,
          sessionId: socket.__liveSessionId,
        });
        fail(socket, null, "INTERNAL", "The lesson action could not be completed.");
      });
    });

    socket.on("close", () => {
      clearTimeout(timeout);
      const sessionId = socket.__liveSessionId;
      const userId = socket.__liveUserId;
      const wasStudent = socket.__liveRole === "student";
      voice.leave(socket);
      detachSocket(socket);
      if (socket.__liveIsOwner && sessionId) {
        const remainingOwner = [...(sessionSockets.get(sessionKey(sessionId)) || [])]
          .some((candidate) => candidate.__liveIsOwner);
        if (!remainingOwner) {
          resetCursorSpotlight(sessionId);
          broadcastTeacherPresence(sessionId);
        }
      }
      if (sessionId && wasStudent && !studentPresence.has(socketKey(sessionId, userId))) {
        const key = sessionKey(sessionId);
        // Only rooms with someone still watching keep a presence map; an empty room
        // is pruned by detachSocket, and its audit trail lives in LiveSessionEvent.
        const previousStatus = sessionSockets.has(key)
          ? (studentStatuses.get(key) || new Map()).get(String(userId))
          : undefined;
        if (sessionSockets.has(key)) {
          const statuses = studentStatuses.get(key) || new Map();
          statuses.set(String(userId), "disconnected");
          studentStatuses.set(key, statuses);
        }
        if (previousStatus !== "disconnected") {
          void (async () => {
            const session = await LiveSession.findOne({ _id: sessionId, school: socket.__liveSchoolId })
              .select(PRESENCE_SESSION_FIELDS);
            if (!session) return;
            await appendLiveEvent(
              session,
              "presence:left",
              { role: "student", userId },
              { studentId: userId },
            );
            await emitRoster(session);
          })().catch((error) => {
            logger.error("live_lesson_presence_disconnect_failed", {
              error: error?.message || String(error),
              sessionId,
              userId,
            });
          });
        }
      }
    });
    socket.on("error", (error) => {
      logger.warn("live_lesson_websocket_error", { error: error?.message || String(error) });
    });
  });

  const sweepTimer = setInterval(() => {
    for (const key of studentStatuses.keys()) {
      if (!sessionSockets.has(key)) studentStatuses.delete(key);
    }
    for (const socket of connections) {
      if (socket.readyState !== OPEN || !socket.__liveSessionId || socket.__liveRole !== "student") continue;
      if (Date.now() - socket.__lastPingAt > HEARTBEAT_TIMEOUT_MS && !socket.__heartbeatLost) {
        socket.__liveAway = true;
        socket.__heartbeatLost = true;
        const sessionId = socket.__liveSessionId;
        const statuses = studentStatuses.get(sessionKey(sessionId)) || new Map();
        const otherActiveTab = [...(studentPresence.get(socketKey(sessionId, socket.__liveUserId)) || [])]
          .some((candidate) =>
            candidate !== socket &&
            !candidate.__liveAway &&
            Date.now() - candidate.__lastPingAt < HEARTBEAT_TIMEOUT_MS,
          );
        statuses.set(String(socket.__liveUserId), otherActiveTab ? "in_lesson" : "disconnected");
        studentStatuses.set(sessionKey(sessionId), statuses);
        void LiveSession.findOne({ _id: sessionId, school: socket.__liveSchoolId })
          .select(PRESENCE_SESSION_FIELDS)
          .then(async (session) => {
            if (!session) return;
            if (!otherActiveTab) {
              await appendLiveEvent(
                session,
                "presence:left",
                { role: "system", userId: socket.__liveUserId },
                { studentId: socket.__liveUserId, reason: "heartbeat_timeout" },
              );
            }
            await emitRoster(session);
          })
          .catch((error) => {
            logger.error("live_lesson_heartbeat_expired_failed", {
              error: error?.message || String(error),
              sessionId,
              userId: socket.__liveUserId,
            });
          });
      }
    }
  }, 5000);
  // Phones that lose signal often never send a close frame. Without a ping their socket
  // stays in the room and keeps buffering every broadcast until the OS gives up.
  const livenessTimer = setInterval(() => {
    const ended = runLivenessRound(wss.clients);
    if (ended) logger.info("live_lesson_dead_sockets_closed", { count: ended });
  }, LIVENESS_INTERVAL_MS);
  livenessTimer.unref?.();
  // One log line a minute while lessons run, so the Render logs show how close the server is to
  // its limit: open classes, connections, messages a second and event loop delay.
  if (!loopDelay) {
    loopDelay = monitorEventLoopDelay({ resolution: 20 });
    loopDelay.enable();
  }
  const loadTimer = setInterval(() => {
    const capacity = liveGatewayCapacity();
    if (capacity.sockets) {
      logger.info("live_gateway_load", {
        ...capacity,
        messagesPerSecond: Math.round((messagesSinceLog / (LOAD_LOG_INTERVAL_MS / 1000)) * 10) / 10,
        loopDelayP99Ms: Math.round(loopDelay.percentile(99) / 1e6),
        heapMb: Math.round(process.memoryUsage().heapUsed / 1048576),
        snapshotCache: liveSnapshotCacheStats(),
      });
    }
    messagesSinceLog = 0;
    loopDelay.reset();
  }, LOAD_LOG_INTERVAL_MS);
  loadTimer.unref?.();
  wss.on("close", () => {
    clearInterval(sweepTimer);
    clearInterval(livenessTimer);
    clearInterval(loadTimer);
  });
  logger.info("live_lessons_websocket_started", { path: "/ws/live-lessons" });
  return wss;
};

const forgetSessionTimers = (sessionId) => {
  const key = sessionKey(sessionId);
  forgetSnapshot(key);
  studentSignals.delete(key);
  const timer = questionTimers.get(key);
  if (timer) clearTimeout(timer);
  questionTimers.delete(key);
  const summary = answerSummaryTimers.get(key);
  if (summary?.timer) clearTimeout(summary.timer);
  answerSummaryTimers.delete(key);
};

export const closeLiveSessionConnections = (sessionId) => {
  const key = sessionKey(sessionId);
  forgetSessionTimers(sessionId);
  resetCursorSpotlight(sessionId);
  voice.closeSession(sessionId);
  const sockets = sessionSockets.get(key);
  if (sockets) {
    for (const socket of [...sockets]) {
      send(socket, { type: "session:deleted" });
      detachSocket(socket);
      socket.close(4004, "Live session deleted");
    }
  }
  studentStatuses.delete(key);
};

export const broadcastLiveSessionState = async (session) => {
  if (session.status === "ended") {
    forgetSessionTimers(session._id);
    for (const socket of sessionSockets.get(sessionKey(session._id)) || []) {
      socket.__liveSessionEnded = true;
    }
    resetCursorSpotlight(session._id);
    voice.closeSession(session._id);
  }
  broadcast(session._id, { type: "session:ended" });
  await broadcastState(session);
};
