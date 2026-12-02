import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers";

import {
  VOICE_DISCONNECT_GRACE_MS,
  VOICE_STUDENT_RESTART_GRACE_MS,
  VOICE_STUDENT_RESTART_RETRY_MS,
  createVoiceController,
  createVoicePeerId,
  micProblem,
} from "./liveLessonVoiceController.js";

let sdpCounter = 0;

class FakePeerConnection {
  constructor(config) {
    this.config = config;
    this.transceivers = [];
    this.remoteDescription = null;
    this.localDescription = null;
    this.signalingState = "stable";
    this.connectionState = "new";
    this.addedCandidates = [];
    this.offerOptions = [];
    this.closed = false;
  }
  makeTransceiver(direction) {
    const transceiver = {
      direction,
      sender: {
        track: null,
        replaceTrack: async (track) => {
          transceiver.sender.track = track;
        },
      },
    };
    this.transceivers.push(transceiver);
    return transceiver;
  }
  addTransceiver(kind, init) {
    return this.makeTransceiver(init.direction);
  }
  getTransceivers() {
    return this.transceivers;
  }
  async createOffer(options) {
    this.offerOptions.push(options);
    sdpCounter += 1;
    return { type: "offer", sdp: `offer-${sdpCounter}` };
  }
  async createAnswer() {
    return { type: "answer", sdp: "answer-sdp" };
  }
  async setLocalDescription(description) {
    this.localDescription = description;
    this.signalingState = description.type === "offer" ? "have-local-offer" : "stable";
  }
  async setRemoteDescription(description) {
    this.remoteDescription = description;
    if (description.type === "offer" && !this.transceivers.length) this.makeTransceiver("recvonly");
    this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
  }
  async addIceCandidate(candidate) {
    this.addedCandidates.push(candidate);
  }
  close() {
    this.closed = true;
    this.connectionState = "closed";
  }
  changeConnection(state) {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
}

const makeAudio = ({ blockPlay = false } = {}) => {
  const audio = {
    muted: false,
    srcObject: null,
    plays: 0,
    removed: false,
    play() {
      audio.plays += 1;
      if (blockPlay && audio.plays === 1) return Promise.reject(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
      return Promise.resolve();
    },
    remove() {
      audio.removed = true;
    },
  };
  return audio;
};

const makeTrack = () => {
  const track = { enabled: true, stopped: false, stop: () => { track.stopped = true; } };
  return track;
};

const makeAudioContext = () => {
  const context = {
    state: "running",
    analysers: [],
    resume() {
      context.state = "running";
      return Promise.resolve();
    },
    createMediaStreamSource(stream) {
      return { stream, connect() {}, disconnect() {} };
    },
    createAnalyser() {
      const analyser = {
        fftSize: 0,
        level: 0,
        getFloatTimeDomainData(buffer) {
          buffer.fill(analyser.level);
        },
      };
      context.analysers.push(analyser);
      return analyser;
    },
    close() {
      context.closed = true;
    },
  };
  return context;
};

const setup = ({ role = "teacher", getUserMedia, blockPlay = false, delivered = () => true, isSecureContext, audioContext, relayOnly = false } = {}) => {
  const sent = [];
  const pcs = [];
  const audios = [];
  const timers = [];
  const intervals = [];
  const controller = createVoiceController({
    role,
    peerId: `${role}-peer`,
    relayOnly,
    sendRtc: (to, signal) => {
      sent.push({ to, signal });
      return delivered(to, signal);
    },
    createPeerConnection: (config) => {
      const pc = new FakePeerConnection(config);
      pcs.push(pc);
      return pc;
    },
    createMediaStream: (tracks) => ({ tracks }),
    createAudioElement: () => {
      const audio = makeAudio({ blockPlay });
      audios.push(audio);
      return audio;
    },
    getUserMedia: getUserMedia === undefined
      ? async () => ({ getAudioTracks: () => [makeTrack()] })
      : getUserMedia,
    ...(isSecureContext === undefined ? {} : { isSecureContext }),
    setTimer: (callback, ms) => {
      timers.push({ callback, ms });
      return timers.length;
    },
    clearTimer: () => {},
    ...(audioContext
      ? {
        createAudioContext: () => audioContext,
        setInterval: (callback, ms) => {
          intervals.push({ callback, ms });
          return intervals.length;
        },
        clearInterval: () => {},
      }
      : {}),
  });
  return { controller, sent, pcs, audios, timers, intervals };
};

const teacherState = (students, enabled = true) => ({
  enabled,
  teacher: { peerId: "teacher-peer", muted: false, online: true },
  students,
});
const student = (overrides = {}) => ({
  studentId: "s1",
  peerId: "student-peer",
  muted: true,
  online: true,
  hand: false,
  allowed: false,
  ...overrides,
});
const studentState = (overrides = {}) => ({
  enabled: true,
  teacher: { peerId: "teacher-peer", muted: false, online: true },
  me: { peerId: "student-peer", muted: true, online: true, hand: false, allowed: false },
  ...overrides,
});

test("a debugging page can force every connection through the TURN relay", async () => {
  const env = setup({ relayOnly: true });
  env.controller.setIceServers([{ urls: ["turn:relay.example.test:3478"] }]);
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  assert.deepEqual(env.pcs[0].config, {
    iceServers: [{ urls: ["turn:relay.example.test:3478"] }],
    iceTransportPolicy: "relay",
  });
});

test("the teacher offers a two-way audio channel to each connected student", async () => {
  const env = setup();
  env.controller.setIceServers([{ urls: ["stun:example.test"] }]);
  env.controller.handleState(teacherState([student(), student({ studentId: "s2", peerId: "away-peer", online: false })]));
  await env.controller.idle();
  assert.equal(env.pcs.length, 1, "no connection is offered to a student who is offline");
  assert.deepEqual(env.pcs[0].config, { iceServers: [{ urls: ["stun:example.test"] }] });
  assert.equal(env.pcs[0].transceivers[0].direction, "sendrecv");
  assert.deepEqual(env.sent.map(({ to, signal }) => [to, signal.kind]), [["student-peer", "offer"]]);
});

test("ICE candidates that arrive before the answer wait for it", async () => {
  const env = setup();
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  const candidate = { candidate: "c1", sdpMid: "0", sdpMLineIndex: 0 };
  await env.controller.handleSignal("student-peer", { kind: "ice", candidate });
  assert.deepEqual(env.pcs[0].addedCandidates, []);
  await env.controller.handleSignal("student-peer", { kind: "answer", sdp: "answer-sdp" });
  assert.equal(env.pcs[0].remoteDescription.sdp, "answer-sdp");
  assert.deepEqual(env.pcs[0].addedCandidates, [candidate]);
});

test("the teacher closes connections for students who leave or when voice is turned off", async () => {
  const env = setup();
  env.controller.handleState(teacherState([student(), student({ studentId: "s2", peerId: "student-peer-2" })]));
  await env.controller.idle();
  env.controller.handleState(teacherState([student()]));
  assert.equal(env.pcs[1].closed, true);
  assert.equal(env.pcs[0].closed, false);
  env.controller.handleState(teacherState([student()], false));
  assert.equal(env.pcs[0].closed, true);
  assert.deepEqual(env.controller.snapshot().links, {});
});

test("a student's refresh replaces the old connection with a new one", async () => {
  const env = setup();
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  env.controller.handleState(teacherState([student({ peerId: "student-peer-reloaded" })]));
  await env.controller.idle();
  assert.equal(env.pcs[0].closed, true);
  assert.equal(env.pcs.length, 2);
  assert.equal(env.sent.at(-1).to, "student-peer-reloaded");
});

test("a student answers only the current teacher's offer and keeps the channel two-way", async () => {
  const env = setup({ role: "student" });
  env.controller.handleState(studentState());
  await env.controller.handleSignal("someone-else", { kind: "offer", sdp: "x" });
  assert.equal(env.pcs.length, 0);

  await env.controller.handleSignal("teacher-peer", { kind: "offer", sdp: "offer-sdp" });
  assert.equal(env.pcs.length, 1);
  assert.equal(env.pcs[0].transceivers[0].direction, "sendrecv");
  assert.deepEqual(env.sent.at(-1), { to: "teacher-peer", signal: { kind: "answer", sdp: "answer-sdp" } });

  env.controller.handleState(studentState({ teacher: { peerId: "teacher-peer-2", muted: false, online: true } }));
  assert.equal(env.pcs[0].closed, true, "a teacher refresh drops the old connection");
});

test("a student ignores offers while voice is off", async () => {
  const env = setup({ role: "student" });
  env.controller.handleState(studentState({ enabled: false }));
  await env.controller.handleSignal("teacher-peer", { kind: "offer", sdp: "offer-sdp" });
  assert.equal(env.pcs.length, 0);
});

test("the teacher's mic reaches existing and new connections without renegotiating", async () => {
  const env = setup();
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  assert.equal(await env.controller.startMic(), true);
  const track = env.pcs[0].transceivers[0].sender.track;
  assert.ok(track);
  assert.equal(env.controller.snapshot().micStatus, "on");

  env.controller.handleState(teacherState([student(), student({ studentId: "s2", peerId: "student-peer-2" })]));
  await env.controller.idle();
  await Promise.resolve();
  assert.equal(env.pcs[1].transceivers[0].sender.track, track);
  assert.equal(env.sent.filter((message) => message.signal.kind === "offer").length, 2, "one offer per student only");

  await env.controller.stopMic();
  assert.equal(track.stopped, true);
  assert.equal(env.pcs[0].transceivers[0].sender.track, null);
  assert.equal(env.controller.snapshot().micStatus, "off");
});

test("microphone problems are reported by kind", async () => {
  const blocked = setup({ getUserMedia: async () => { throw Object.assign(new Error("no"), { name: "NotAllowedError" }); } });
  assert.equal(await blocked.controller.startMic(), false);
  assert.equal(blocked.controller.snapshot().micStatus, "blocked");

  const missing = setup({ getUserMedia: null });
  await missing.controller.startMic();
  assert.equal(missing.controller.snapshot().micStatus, "unsupported");

  const insecure = setup({ isSecureContext: false });
  await insecure.controller.startMic();
  assert.equal(insecure.controller.snapshot().micStatus, "insecure");

  assert.equal(micProblem({ name: "NotFoundError" }), "not_found");
  assert.equal(micProblem({ name: "NotReadableError" }), "in_use");
  assert.equal(micProblem({ name: "Whatever" }), "failed");
  assert.equal(micProblem(undefined), "failed");
});

test("a mic that stops by itself is reported and removed from every connection", async () => {
  const track = makeTrack();
  const env = setup({ getUserMedia: async () => ({ getAudioTracks: () => [track] }) });
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  await env.controller.startMic();
  track.onended();
  await Promise.resolve();
  assert.equal(env.controller.snapshot().micStatus, "ended");
  assert.equal(env.pcs[0].transceivers[0].sender.track, null);
});

test("the teacher hears a student only while that student is allowed", async () => {
  const env = setup();
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  env.pcs[0].ontrack({ streams: [], track: { kind: "audio" } });
  assert.equal(env.audios[0].muted, true);
  env.controller.handleState(teacherState([student({ allowed: true })]));
  assert.equal(env.audios[0].muted, false);
  env.controller.handleState(teacherState([student({ allowed: false })]));
  assert.equal(env.audios[0].muted, true);
});

test("a student whose browser blocks sound gets a tap-to-hear prompt", async () => {
  const env = setup({ role: "student", blockPlay: true });
  env.controller.handleState(studentState());
  await env.controller.handleSignal("teacher-peer", { kind: "offer", sdp: "offer-sdp" });
  env.pcs[0].ontrack({ streams: [{ id: "teacher-stream" }], track: { kind: "audio" } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(env.controller.snapshot().playbackBlocked, true);
  env.controller.unlockPlayback();
  assert.equal(env.controller.snapshot().playbackBlocked, false);
  assert.equal(env.audios[0].plays, 2);
});

test("the teacher restarts a failed connection, and a dropped one after a grace period", async () => {
  const env = setup();
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  env.pcs[0].changeConnection("connected");
  assert.deepEqual(env.controller.snapshot().links, { "student-peer": "connected" });

  env.pcs[0].changeConnection("failed");
  await env.controller.idle();
  assert.deepEqual(env.pcs[0].offerOptions.at(-1), { iceRestart: true });
  assert.equal(env.controller.snapshot().links["student-peer"], "reconnecting");

  const offersBefore = env.pcs[0].offerOptions.length;
  env.pcs[0].changeConnection("disconnected");
  assert.equal(env.timers.at(-1).ms, VOICE_DISCONNECT_GRACE_MS);
  env.timers.at(-1).callback();
  await env.controller.idle();
  assert.equal(env.pcs[0].offerOptions.length, offersBefore + 1);
});

const studentEnv = async () => {
  const env = setup({ role: "student" });
  env.controller.handleState(studentState());
  await env.controller.handleSignal("teacher-peer", { kind: "offer", sdp: "offer-sdp" });
  env.pcs[0].changeConnection("connected");
  const restarts = () => env.sent.filter((message) => message.signal.kind === "restart");
  return { env, restarts };
};

test("a student asks the teacher to restart a connection that stays down", async () => {
  const { env, restarts } = await studentEnv();

  env.pcs[0].changeConnection("disconnected");
  assert.equal(env.timers.at(-1).ms, VOICE_STUDENT_RESTART_GRACE_MS);
  assert.equal(restarts().length, 0, "the teacher's own restart gets the first chance");

  env.timers.at(-1).callback();
  assert.deepEqual(restarts().at(-1), { to: "teacher-peer", signal: { kind: "restart" } });
  assert.equal(env.timers.at(-1).ms, VOICE_STUDENT_RESTART_RETRY_MS);

  env.pcs[0].changeConnection("connected");
  env.timers.at(-1).callback();
  assert.equal(restarts().length, 1, "a recovered connection is left alone");
});

test("a student's restart request waits for the lesson socket and asks again", async () => {
  let reachable = true;
  const env = setup({ role: "student", delivered: () => reachable });
  env.controller.handleState(studentState());
  await env.controller.handleSignal("teacher-peer", { kind: "offer", sdp: "offer-sdp" });
  env.pcs[0].changeConnection("connected");
  const restarts = () => env.sent.filter((message) => message.signal.kind === "restart");

  reachable = false;
  env.pcs[0].changeConnection("disconnected");
  env.timers.at(-1).callback();
  assert.equal(restarts().length, 1, "the request is attempted even while the socket is down");

  reachable = true;
  env.timers.at(-1).callback();
  assert.equal(restarts().length, 2);
});

test("coming back to the page asks for a restart at once while the link is down", async () => {
  const { env, restarts } = await studentEnv();
  env.pcs[0].changeConnection("disconnected");

  env.controller.requestRestartIfNeeded();
  assert.equal(restarts().length, 1, "no need to wait out the grace period after a lock screen");

  env.pcs[0].changeConnection("connected");
  env.controller.requestRestartIfNeeded();
  assert.equal(restarts().length, 1, "a connected link is left alone");
});

test("an offer that could not be delivered is sent again when the student is back", async () => {
  let online = false;
  const env = setup({ delivered: () => online });
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  online = true;
  env.controller.handleState(teacherState([student({ online: false })]));
  await env.controller.idle();
  assert.equal(env.pcs[0].offerOptions.length, 1, "no retry while the student is offline");
  env.controller.handleState(teacherState([student({ online: true })]));
  await env.controller.idle();
  assert.equal(env.pcs[0].offerOptions.length, 2);
  assert.equal(env.pcs.length, 1, "the same connection is reused");
});

test("a negotiation error is shown until a connection succeeds", async () => {
  const env = setup({ role: "student" });
  env.controller.handleState(studentState());
  const originalCreate = FakePeerConnection.prototype.createAnswer;
  FakePeerConnection.prototype.createAnswer = async () => {
    throw new Error("broken");
  };
  try {
    await env.controller.handleSignal("teacher-peer", { kind: "offer", sdp: "offer-sdp" });
  } finally {
    FakePeerConnection.prototype.createAnswer = originalCreate;
  }
  assert.equal(env.controller.snapshot().signalFailed, true);
  env.pcs[0].changeConnection("connected");
  assert.equal(env.controller.snapshot().signalFailed, false);
});

test("closing voice stops the mic, closes connections and removes audio", async () => {
  const env = setup();
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  await env.controller.startMic();
  const track = env.pcs[0].transceivers[0].sender.track;
  env.pcs[0].ontrack({ streams: [{}], track: {} });
  env.controller.closeAll();
  assert.equal(env.pcs[0].closed, true);
  assert.equal(track.stopped, true);
  assert.equal(env.audios[0].removed, true);
  env.controller.handleState(teacherState([student({ peerId: "late-peer" })]));
  assert.equal(env.pcs.length, 1, "a closed controller ignores later updates");
});

test("the teacher can mute the mic without releasing the device", async () => {
  const track = makeTrack();
  const env = setup({ getUserMedia: async () => ({ getAudioTracks: () => [track] }) });
  await env.controller.startMic();
  assert.equal(track.enabled, true);

  env.controller.setMicMuted(true);
  assert.equal(track.enabled, false, "muting stops sending but keeps the device");
  assert.deepEqual(
    { micMuted: env.controller.snapshot().micMuted, micStatus: env.controller.snapshot().micStatus },
    { micMuted: true, micStatus: "on" },
  );

  env.controller.setMicMuted(false);
  assert.equal(track.enabled, true);
  assert.equal(env.controller.snapshot().micMuted, false);
});

test("a mic asked to start muted stays silent but connected", async () => {
  const track = makeTrack();
  const env = setup({ getUserMedia: async () => ({ getAudioTracks: () => [track] }) });
  env.controller.setMicMuted(true);
  await env.controller.startMic();
  assert.equal(track.enabled, false);
});

test("a student's mic releases the device when the teacher stops it", async () => {
  const track = makeTrack();
  const env = setup({ role: "student", getUserMedia: async () => ({ getAudioTracks: () => [track] }) });
  env.controller.handleState(studentState({ me: { ...studentState().me, muted: false, allowed: true } }));
  assert.equal(await env.controller.startMic(), true);
  assert.equal(env.controller.hasMic(), true);
  env.controller.setMicMuted(true);

  await env.controller.stopMic();
  assert.equal(track.stopped, true, "the device is released, not only muted");
  assert.deepEqual(
    {
      micStatus: env.controller.snapshot().micStatus,
      micMuted: env.controller.snapshot().micMuted,
      hasMic: env.controller.hasMic(),
    },
    { micStatus: "off", micMuted: false, hasMic: false },
  );
});

test("the teacher's speaking state is detected locally with hysteresis", async () => {
  const audioContext = makeAudioContext();
  const env = setup({ audioContext });
  env.controller.handleState(teacherState([student()]));
  await env.controller.idle();
  await env.controller.startMic();
  assert.equal(env.intervals.length, 1, "one local level meter is being sampled");

  const analyser = audioContext.analysers[0];
  const tick = env.intervals[0].callback;

  analyser.level = 0.05;
  tick();
  assert.equal(env.controller.snapshot().speaking.local, true);

  analyser.level = 0.015;
  tick();
  assert.equal(env.controller.snapshot().speaking.local, true, "a quiet gap keeps the indicator on");

  analyser.level = 0.002;
  tick();
  assert.equal(env.controller.snapshot().speaking.local, false);

  analyser.level = 0.05;
  tick();
  assert.equal(env.controller.snapshot().speaking.local, true);

  env.controller.setMicMuted(true);
  assert.equal(env.controller.snapshot().speaking.local, false, "a muted mic never shows as speaking");
});

test("a student's speaking indicator follows the teacher's stream", async () => {
  const audioContext = makeAudioContext();
  const env = setup({ role: "student", audioContext });
  env.controller.handleState(studentState());
  await env.controller.handleSignal("teacher-peer", { kind: "offer", sdp: "offer-sdp" });
  env.pcs[0].ontrack({ streams: [{ id: "teacher-stream" }], track: {} });
  assert.equal(env.intervals.length, 1, "the incoming teacher stream is sampled");

  audioContext.analysers[0].level = 0.05;
  env.intervals[0].callback();
  assert.equal(env.controller.snapshot().speaking["teacher-peer"], true);

  audioContext.analysers[0].level = 0.001;
  env.intervals[0].callback();
  assert.equal(env.controller.snapshot().speaking["teacher-peer"], false);

  env.controller.closeAll();
  assert.deepEqual(env.controller.snapshot().speaking, {}, "closing voice stops every meter");
});

test("connection ids are random and accepted by the server's format", () => {
  const first = createVoicePeerId();
  assert.match(first, /^[A-Za-z0-9_-]{8,64}$/);
  assert.notEqual(first, createVoicePeerId());
  const fallback = createVoicePeerId({ getRandomValues: (bytes) => bytes.fill(171) });
  assert.equal(fallback, "ab".repeat(16));
});
