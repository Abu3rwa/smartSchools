import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { createLiveLessonVoice, sanitizeSignal } from "../realtime/liveLessonVoice.js";
import {
  GOOGLE_STUN_URLS,
  TURN_CREDENTIAL_RENEW_BEFORE_SECONDS,
  TURN_CREDENTIAL_TTL_SECONDS,
  getLiveLessonIceServers,
  isLiveLessonVoiceEnabled,
  resetLiveLessonTurnCache,
} from "../config/liveLessonVoiceConfig.js";

const SESSION_ID = "session-1";
const TEACHER_PEER = "teacher-peer-1";
const STUDENT_PEER = "student-peer-1";
const OFFER = { kind: "offer", sdp: "v=0 offer" };

const makeSocket = ({ userId, role = "student", owner = false, sessionId = SESSION_ID }) => ({
  __liveSessionId: sessionId,
  __liveUserId: userId,
  __liveRole: role,
  __liveIsOwner: owner,
  outbox: [],
});

const lastOf = (socket, type) => [...socket.outbox].reverse().find((message) => message.type === type);
const acks = (socket) => socket.outbox.filter((message) => message.type === "voice:ack");
const lastAck = (socket) => lastOf(socket, "voice:ack");

const setup = ({ enabled = true, maxStudents, graceMs = 0, meetingUrl = "" } = {}) => {
  const voice = createLiveLessonVoice({
    send: (socket, payload) => socket.outbox.push(payload),
    isEnabled: () => enabled,
    getIceServers: async () => [{ urls: ["stun:example.test:3478"] }],
    ...(maxStudents ? { maxStudents } : {}),
    graceMs,
  });
  const session = { meetingUrl };
  const hello = (socket, peerId) =>
    voice.hello(socket, { action: "hello", data: { peerId }, requestId: `hello-${peerId}` }, session);
  const control = (socket, action, data) =>
    voice.handleControl(socket, { type: "voice", action, data, requestId: `${action}-req` });
  const teacher = makeSocket({ userId: "teacher-1", role: "teacher", owner: true });
  const student = makeSocket({ userId: "student-1" });
  return { voice, hello, control, teacher, student };
};

const joinBoth = async (env) => {
  await env.hello(env.teacher, TEACHER_PEER);
  await env.hello(env.student, STUDENT_PEER);
};

test("voice is refused while the platform switch is off", async () => {
  const env = setup({ enabled: false });
  await env.hello(env.teacher, TEACHER_PEER);
  assert.equal(lastAck(env.teacher).error.code, "VOICE_UNAVAILABLE");
  assert.equal(lastOf(env.teacher, "voice:state"), undefined);
});

test("observers and malformed connection ids cannot join voice", async () => {
  const env = setup();
  const observer = makeSocket({ userId: "principal-1", role: "department_principal" });
  await env.hello(observer, "observer-peer-1");
  assert.equal(lastAck(observer).error.code, "FORBIDDEN");
  await env.hello(env.teacher, "bad id!");
  assert.equal(lastAck(env.teacher).error.code, "VALIDATION");
});

test("teacher and student join and each gets only their own view", async () => {
  const env = setup();
  await joinBoth(env);
  const teacherAck = acks(env.teacher)[0];
  assert.equal(teacherAck.ok, true);
  assert.equal(teacherAck.data.role, "teacher");
  assert.deepEqual(teacherAck.data.iceServers, [{ urls: ["stun:example.test:3478"] }]);

  const teacherState = lastOf(env.teacher, "voice:state").data;
  assert.equal(teacherState.enabled, true);
  assert.deepEqual(teacherState.students, [
    { studentId: "student-1", peerId: STUDENT_PEER, muted: true, online: true, hand: false, allowed: false },
  ]);

  const studentState = lastOf(env.student, "voice:state").data;
  assert.deepEqual(studentState.teacher, { peerId: TEACHER_PEER, muted: true, online: true });
  assert.equal(studentState.students, undefined);
  assert.deepEqual(studentState.me, { peerId: STUDENT_PEER, muted: true, online: true, hand: false, allowed: false });
});

test("a session with a meeting link starts with voice off until the teacher turns it on", async () => {
  const env = setup({ meetingUrl: "https://meet.example.test/abc" });
  await joinBoth(env);
  assert.equal(lastOf(env.student, "voice:state").data.enabled, false);
  env.voice.relay(env.teacher, { type: "rtc", to: STUDENT_PEER, signal: OFFER });
  assert.equal(lastOf(env.teacher, "voice:error").error.code, "VOICE_OFF");
  assert.equal(lastOf(env.student, "rtc"), undefined);

  env.control(env.student, "enable", { enabled: true });
  assert.equal(lastAck(env.student).error.code, "FORBIDDEN");
  env.control(env.teacher, "enable", { enabled: true });
  env.voice.relay(env.teacher, { type: "rtc", to: STUDENT_PEER, signal: OFFER });
  assert.deepEqual(lastOf(env.student, "rtc"), { type: "rtc", from: TEACHER_PEER, signal: OFFER });
});

test("signals only travel between the teacher and a student, in the allowed direction", async () => {
  const env = setup();
  await joinBoth(env);
  const other = makeSocket({ userId: "student-2" });
  await env.hello(other, "student-peer-2");

  env.voice.relay(env.student, { type: "rtc", to: TEACHER_PEER, signal: { kind: "answer", sdp: "v=0 answer" } });
  assert.deepEqual(lastOf(env.teacher, "rtc"), {
    type: "rtc",
    from: STUDENT_PEER,
    signal: { kind: "answer", sdp: "v=0 answer" },
  });

  env.voice.relay(env.student, { type: "rtc", to: TEACHER_PEER, signal: OFFER });
  assert.equal(lastOf(env.student, "voice:error").error.code, "FORBIDDEN");
  env.voice.relay(env.teacher, { type: "rtc", to: STUDENT_PEER, signal: { kind: "answer", sdp: "x" } });
  assert.equal(lastOf(env.teacher, "voice:error").error.code, "FORBIDDEN");

  env.voice.relay(env.student, { type: "rtc", to: TEACHER_PEER, signal: { kind: "restart" } });
  assert.deepEqual(lastOf(env.teacher, "rtc").signal, { kind: "restart" });

  const candidate = { kind: "ice", candidate: { candidate: "candidate:1 1 udp 1 1.2.3.4 5 typ host", sdpMid: "0", sdpMLineIndex: 0 } };
  env.voice.relay(env.student, { type: "rtc", to: "student-peer-2", signal: candidate });
  assert.equal(lastOf(env.student, "voice:error").error.code, "PEER_GONE");
  assert.equal(lastOf(other, "rtc"), undefined);

  const unjoined = makeSocket({ userId: "student-3" });
  env.voice.relay(unjoined, { type: "rtc", to: TEACHER_PEER, signal: candidate });
  assert.equal(lastOf(unjoined, "voice:error").error.code, "NOT_IN_VOICE");
});

test("relayed signals carry only the fields a browser needs", () => {
  assert.deepEqual(sanitizeSignal({ kind: "offer", sdp: "v=0", extra: "drop me" }), { kind: "offer", sdp: "v=0" });
  assert.deepEqual(
    sanitizeSignal({ kind: "ice", candidate: { candidate: "c", sdpMid: null, sdpMLineIndex: 0, junk: 1 } }),
    { kind: "ice", candidate: { candidate: "c", sdpMid: null, sdpMLineIndex: 0 } },
  );
  assert.deepEqual(sanitizeSignal({ kind: "restart", sdp: "ignored" }), { kind: "restart" });
  assert.equal(sanitizeSignal({ kind: "offer", sdp: "x".repeat(40000) }), null);
  assert.equal(sanitizeSignal({ kind: "ice", candidate: { candidate: "c", sdpMLineIndex: "0" } }), null);
  assert.equal(sanitizeSignal({ kind: "media", data: "x" }), null);
  assert.equal(sanitizeSignal(null), null);
});

test("a student can unmute only while the teacher allows it", async () => {
  const env = setup();
  await joinBoth(env);
  env.control(env.student, "mic", { muted: false });
  assert.equal(lastAck(env.student).error.code, "FORBIDDEN");

  env.control(env.student, "hand", { raised: true });
  assert.equal(lastOf(env.teacher, "voice:state").data.students[0].hand, true);
  env.control(env.student, "allow", { studentId: "student-1", allowed: true });
  assert.equal(lastAck(env.student).error.code, "FORBIDDEN");

  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  let me = lastOf(env.student, "voice:state").data.me;
  assert.equal(me.allowed, true);
  assert.equal(me.hand, false, "allowing a student lowers their hand");
  assert.equal(me.muted, true, "allowing never unmutes the student for them");

  env.control(env.student, "mic", { muted: false });
  assert.equal(lastAck(env.student).ok, true);
  assert.equal(lastOf(env.teacher, "voice:state").data.students[0].muted, false);

  env.control(env.teacher, "allow", { studentId: "student-1", allowed: false });
  me = lastOf(env.student, "voice:state").data.me;
  assert.deepEqual({ allowed: me.allowed, muted: me.muted }, { allowed: false, muted: true });
});

test("teacher controls validate their input and target", async () => {
  const env = setup();
  await joinBoth(env);
  env.control(env.teacher, "hand", { raised: true });
  assert.equal(lastAck(env.teacher).error.code, "FORBIDDEN");
  env.control(env.teacher, "allow", { studentId: "student-9", allowed: true });
  assert.equal(lastAck(env.teacher).error.code, "NOT_FOUND");
  env.control(env.teacher, "mic", { muted: "no" });
  assert.equal(lastAck(env.teacher).error.code, "VALIDATION");
  env.control(env.teacher, "shout", {});
  assert.equal(lastAck(env.teacher).error.code, "VALIDATION");
  env.control(env.teacher, "mic", { muted: false });
  assert.equal(lastOf(env.student, "voice:state").data.teacher.muted, false);
});

test("turning voice off withdraws every student's permission", async () => {
  const env = setup();
  await joinBoth(env);
  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  env.control(env.student, "mic", { muted: false });
  env.control(env.teacher, "enable", { enabled: false });
  const me = lastOf(env.student, "voice:state").data.me;
  assert.deepEqual({ allowed: me.allowed, muted: me.muted, hand: me.hand }, { allowed: false, muted: true, hand: false });
  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  assert.equal(lastAck(env.teacher).error.code, "VOICE_OFF");
});

test("voice is capped at the configured number of students", async () => {
  const env = setup({ maxStudents: 1 });
  await joinBoth(env);
  const second = makeSocket({ userId: "student-2" });
  await env.hello(second, "student-peer-2");
  assert.equal(lastAck(second).error.code, "VOICE_FULL");
  await env.hello(env.student, STUDENT_PEER);
  assert.equal(lastAck(env.student).ok, true, "an already-connected student can reconnect");
});

test("a student cannot take another peer's connection id", async () => {
  const env = setup();
  await joinBoth(env);
  const other = makeSocket({ userId: "student-2" });
  await env.hello(other, TEACHER_PEER);
  assert.equal(lastAck(other).error.code, "VALIDATION");
});

test("a newer tab takes over voice from an older tab of the same student", async () => {
  const env = setup();
  await joinBoth(env);
  const newerTab = makeSocket({ userId: "student-1" });
  await env.hello(newerTab, "student-peer-tab2");
  assert.ok(lastOf(env.student, "voice:replaced"));
  env.voice.relay(env.student, { type: "rtc", to: TEACHER_PEER, signal: { kind: "restart" } });
  assert.equal(lastOf(env.student, "voice:error").error.code, "NOT_IN_VOICE");
  assert.equal(lastOf(env.teacher, "voice:state").data.students[0].peerId, "student-peer-tab2");
});

test("a dropped connection keeps its place briefly, then is removed", async () => {
  const env = setup({ graceMs: 25 });
  await joinBoth(env);
  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  env.voice.leave(env.student);
  assert.equal(lastOf(env.teacher, "voice:state").data.students[0].online, false);

  const reconnected = makeSocket({ userId: "student-1" });
  await env.hello(reconnected, STUDENT_PEER);
  assert.equal(lastOf(reconnected, "voice:state").data.me.allowed, true, "same page keeps its permission");

  const refreshed = makeSocket({ userId: "student-1" });
  await env.hello(refreshed, "student-peer-after-refresh");
  assert.equal(lastOf(refreshed, "voice:state").data.me.allowed, false, "a page refresh starts muted again");

  env.voice.leave(refreshed);
  await delay(60);
  assert.deepEqual(lastOf(env.teacher, "voice:state").data.students, []);
});

test("leaving for another session removes the peer at once", async () => {
  const env = setup({ graceMs: 10000 });
  await joinBoth(env);
  env.voice.leave(env.student, { immediate: true });
  assert.deepEqual(lastOf(env.teacher, "voice:state").data.students, []);
});

test("a teacher who drops keeps the room and returns to it within the grace", async () => {
  const env = setup({ graceMs: 10000 });
  await joinBoth(env);
  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  env.voice.leave(env.teacher);
  assert.equal(lastOf(env.student, "voice:state").data.teacher.online, false);

  const returning = makeSocket({ userId: "teacher-1", role: "teacher", owner: true });
  await env.hello(returning, TEACHER_PEER);
  const studentState = lastOf(env.student, "voice:state").data;
  assert.equal(studentState.teacher.online, true);
  assert.equal(studentState.me.allowed, true, "the same page keeps the permission");
});

test("after the teacher's grace expires students must be allowed again", async () => {
  const env = setup({ graceMs: 25 });
  await joinBoth(env);
  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  env.control(env.student, "mic", { muted: false });
  env.voice.leave(env.teacher);
  await delay(60);

  const stateAfter = lastOf(env.student, "voice:state").data;
  assert.equal(stateAfter.teacher, null);
  assert.deepEqual(
    { allowed: stateAfter.me.allowed, muted: stateAfter.me.muted, hand: stateAfter.me.hand },
    { allowed: false, muted: true, hand: false },
    "no microphone is left open for a teacher who is no longer there",
  );

  const returning = makeSocket({ userId: "teacher-1", role: "teacher", owner: true });
  await env.hello(returning, "teacher-peer-2");
  assert.equal(lastOf(returning, "voice:state").data.students[0].allowed, false);
});

test("a server restart that drops everyone within the grace keeps permissions", async () => {
  const env = setup({ graceMs: 10000 });
  await joinBoth(env);
  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  env.voice.leave(env.teacher);
  env.voice.leave(env.student);

  const teacherBack = makeSocket({ userId: "teacher-1", role: "teacher", owner: true });
  const studentBack = makeSocket({ userId: "student-1" });
  await env.hello(teacherBack, TEACHER_PEER);
  await env.hello(studentBack, STUDENT_PEER);
  assert.equal(lastOf(teacherBack, "voice:state").data.enabled, true);
  assert.equal(lastOf(studentBack, "voice:state").data.me.allowed, true);
});

test("a redeploy longer than the grace starts voice fresh", async () => {
  const env = setup({ graceMs: 25 });
  await joinBoth(env);
  env.control(env.teacher, "allow", { studentId: "student-1", allowed: true });
  env.voice.leave(env.teacher);
  env.voice.leave(env.student);
  await delay(60);

  const teacherBack = makeSocket({ userId: "teacher-1", role: "teacher", owner: true });
  const studentBack = makeSocket({ userId: "student-1" });
  await env.hello(teacherBack, "teacher-peer-2");
  await env.hello(studentBack, "student-peer-2");
  const state = lastOf(studentBack, "voice:state").data;
  assert.deepEqual({ allowed: state.me.allowed, muted: state.me.muted }, { allowed: false, muted: true });
});

test("ending the session closes voice for everyone", async () => {
  const env = setup();
  await joinBoth(env);
  env.voice.closeSession(SESSION_ID);
  assert.ok(lastOf(env.teacher, "voice:closed"));
  assert.ok(lastOf(env.student, "voice:closed"));
  env.control(env.teacher, "mic", { muted: false });
  assert.equal(lastAck(env.teacher).error.code, "NOT_IN_VOICE");
});

test("voice config is off by default and lists Google STUN", async () => {
  assert.equal(isLiveLessonVoiceEnabled({}), false);
  assert.equal(isLiveLessonVoiceEnabled({ LIVE_LESSON_VOICE_ENABLED: "true" }), true);
  assert.deepEqual(await getLiveLessonIceServers({ env: {} }), [{ urls: [...GOOGLE_STUN_URLS] }]);
  assert.ok(GOOGLE_STUN_URLS.every((url) => url.startsWith("stun:")));
});

const TURN_ENV = {
  LIVE_LESSON_TURN_KEY_ID: "turn-key-test-1",
  LIVE_LESSON_TURN_API_TOKEN: "turn-token-test-1",
};
const TURN_SERVERS = {
  urls: [
    "turn:turn.cloudflare.com:3478?transport=udp",
    "turns:turn.cloudflare.com:5349?transport=tcp",
  ],
  username: "turn-user-1",
  credential: "turn-credential-1",
};

test("TURN credentials are requested server-side and returned with STUN", async () => {
  resetLiveLessonTurnCache();
  const requests = [];
  const servers = await getLiveLessonIceServers({
    env: TURN_ENV,
    now: () => 1000,
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ iceServers: TURN_SERVERS }) };
    },
  });
  assert.deepEqual(servers, [{ urls: [...GOOGLE_STUN_URLS] }, TURN_SERVERS]);
  assert.equal(requests.length, 1);
  assert.equal(
    requests[0].url,
    "https://rtc.live.cloudflare.com/v1/turn/keys/turn-key-test-1/credentials/generate-ice-servers",
  );
  assert.equal(requests[0].init.method, "POST");
  assert.equal(requests[0].init.headers.Authorization, "Bearer turn-token-test-1");
  assert.deepEqual(JSON.parse(requests[0].init.body), { ttl: TURN_CREDENTIAL_TTL_SECONDS });
});

test("TURN credentials are reused until they are close to expiring", async () => {
  resetLiveLessonTurnCache();
  let clock = 1_000_000;
  let requests = 0;
  const fetchImpl = async () => {
    requests += 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({ iceServers: { ...TURN_SERVERS, username: `turn-user-${requests}` } }),
    };
  };
  const env = { ...TURN_ENV, LIVE_LESSON_TURN_KEY_ID: "turn-key-test-2" };
  const now = () => clock;

  await getLiveLessonIceServers({ env, fetchImpl, now });
  clock += 60 * 60 * 1000;
  const cached = await getLiveLessonIceServers({ env, fetchImpl, now });
  assert.equal(requests, 1);
  assert.equal(cached[1].username, "turn-user-1");

  clock += (TURN_CREDENTIAL_TTL_SECONDS - TURN_CREDENTIAL_RENEW_BEFORE_SECONDS) * 1000;
  const renewed = await getLiveLessonIceServers({ env, fetchImpl, now });
  assert.equal(requests, 2);
  assert.equal(renewed[1].username, "turn-user-2");
});

test("a TURN failure still serves STUN and never logs the key or token", async () => {
  resetLiveLessonTurnCache();
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    const env = { ...TURN_ENV, LIVE_LESSON_TURN_KEY_ID: "turn-key-test-3" };
    const refused = await getLiveLessonIceServers({
      env,
      fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    });
    assert.deepEqual(refused, [{ urls: [...GOOGLE_STUN_URLS] }]);

    const unreachable = await getLiveLessonIceServers({
      env: { ...env, LIVE_LESSON_TURN_KEY_ID: "turn-key-test-4" },
      fetchImpl: async () => {
        throw new Error(`network down; token was ${env.LIVE_LESSON_TURN_API_TOKEN}`);
      },
    });
    assert.deepEqual(unreachable, [{ urls: [...GOOGLE_STUN_URLS] }]);

    const logged = warnings.join("\n");
    assert.ok(logged.includes("TURN credentials are unavailable"));
    assert.ok(!logged.includes(env.LIVE_LESSON_TURN_API_TOKEN));
    assert.ok(!logged.includes("turn-key-test-3"));
    assert.ok(!logged.includes("network down"));
  } finally {
    console.warn = originalWarn;
  }
});

test("TURN responses are accepted in either documented shape and keep only TURN urls", async () => {
  resetLiveLessonTurnCache();
  const servers = await getLiveLessonIceServers({
    env: { ...TURN_ENV, LIVE_LESSON_TURN_KEY_ID: "turn-key-test-5" },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        iceServers: [
          {
            urls: ["turn:relay.example.test:3478", "stun:not-a-turn-url.test:3478"],
            username: "turn-user-2",
            credential: "turn-credential-2",
          },
        ],
      }),
    }),
  });
  assert.deepEqual(servers[1], {
    urls: ["turn:relay.example.test:3478"],
    username: "turn-user-2",
    credential: "turn-credential-2",
  });

  const empty = await getLiveLessonIceServers({
    env: { ...TURN_ENV, LIVE_LESSON_TURN_KEY_ID: "turn-key-test-6" },
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ iceServers: {} }) }),
  });
  assert.deepEqual(empty, [{ urls: [...GOOGLE_STUN_URLS] }]);
});
