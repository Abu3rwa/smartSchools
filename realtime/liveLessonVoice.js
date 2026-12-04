import { clearTimeout, setTimeout } from "node:timers";

/**
 * Peer-to-peer lesson voice: the teacher's browser connects straight to each student's browser.
 * This module only relays the WebRTC handshake (offer, answer, ICE) and keeps who-may-speak
 * state in memory. Audio never passes through the server, and nothing here is written to the
 * database or logged.
 *
 * Rules the server enforces:
 * - Only the session owner and enrolled students take part; observers never join a voice room.
 * - Signals go teacher → student or student → teacher, never student → student.
 * - Only the teacher sends offers, so the two sides never negotiate at the same time.
 * - A student may unmute only while the teacher allows it. The teacher's browser also stops
 *   playing a student who is not allowed, so a modified student client still cannot be heard.
 */

export const VOICE_MAX_STUDENTS = 6;
// A dropped WebSocket usually leaves the browser-to-browser audio running, so a peer keeps its
// place (and its allowed/raised-hand state) while it reconnects instead of being torn down.
export const VOICE_RECONNECT_GRACE_MS = 20000;
const MAX_SIGNAL_CHARS = 32 * 1024;
const PEER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const SIGNAL_KINDS = new Set(["offer", "answer", "ice", "restart"]);
// A camera report either side may make about its own device. The server only remembers it,
// so the teacher's view can show why a student's tile is dark.
const CAMERA_STATES = new Set([
  "off",
  "on",
  "paused",
  "blocked",
  "not_found",
  "in_use",
  "unsupported",
  "failed",
]);

const isPeerId = (value) => typeof value === "string" && PEER_ID_PATTERN.test(value);

const voiceError = (code, message) => ({ code, message });

const ERRORS = {
  unavailable: voiceError("VOICE_UNAVAILABLE", "Lesson voice is not available."),
  badPeer: voiceError("VALIDATION", "A valid voice connection id is required."),
  peerTaken: voiceError("VALIDATION", "That voice connection id is already in use."),
  observer: voiceError("FORBIDDEN", "Only the lesson teacher and students take part in lesson voice."),
  notJoined: voiceError("NOT_IN_VOICE", "Join lesson voice first."),
  teacherOnly: voiceError("FORBIDDEN", "Only the lesson teacher can do that."),
  studentOnly: voiceError("FORBIDDEN", "Only students can do that."),
  notAllowed: voiceError("FORBIDDEN", "Your teacher has not allowed your microphone."),
  voiceOff: voiceError("VOICE_OFF", "The teacher has turned lesson voice off."),
  badValue: voiceError("VALIDATION", "Invalid lesson voice request."),
  unknownStudent: voiceError("NOT_FOUND", "That student is not connected to lesson voice."),
  badSignal: voiceError("VALIDATION", "Invalid voice connection message."),
  peerGone: voiceError("PEER_GONE", "The other person is not connected to lesson voice right now."),
  videoOff: voiceError("VIDEO_OFF", "Video is not available in this lesson."),
  cameraNotWanted: voiceError("FORBIDDEN", "Your teacher has not turned on your camera."),
  videoUnsupported: voiceError("VIDEO_UNSUPPORTED", "This student's browser does not support lesson video."),
};

const optionalString = (value) => value === null || value === undefined || typeof value === "string";

/** Copies only the fields a browser needs, so nothing else a client adds is forwarded. */
export const sanitizeSignal = (signal) => {
  if (!signal || typeof signal !== "object" || !SIGNAL_KINDS.has(signal.kind)) return null;
  if (signal.kind === "restart") return { kind: "restart" };
  if (signal.kind === "offer" || signal.kind === "answer") {
    if (typeof signal.sdp !== "string" || !signal.sdp || signal.sdp.length > MAX_SIGNAL_CHARS) return null;
    return { kind: signal.kind, sdp: signal.sdp };
  }
  const candidate = signal.candidate;
  if (!candidate || typeof candidate !== "object" || typeof candidate.candidate !== "string") return null;
  if (candidate.candidate.length > 2048) return null;
  if (!optionalString(candidate.sdpMid) || !optionalString(candidate.usernameFragment)) return null;
  if (
    candidate.sdpMLineIndex !== null &&
    candidate.sdpMLineIndex !== undefined &&
    !Number.isInteger(candidate.sdpMLineIndex)
  ) {
    return null;
  }
  return {
    kind: "ice",
    candidate: {
      candidate: candidate.candidate,
      sdpMid: candidate.sdpMid ?? null,
      sdpMLineIndex: candidate.sdpMLineIndex ?? null,
      ...(candidate.usernameFragment ? { usernameFragment: candidate.usernameFragment } : {}),
    },
  };
};

const publicPeer = (peer) => ({ peerId: peer.peerId, muted: peer.muted, online: Boolean(peer.socket) });

// A camera is only real while video is enabled; every other time it is shown as off.
const cameraOf = (peer, videoEnabled) => (videoEnabled && peer.camera ? peer.camera : "off");
const cameraWantedOf = (peer, videoEnabled) => Boolean(videoEnabled && peer.cameraWanted);

const teacherView = (room, maxStudents, videoEnabled) => ({
  enabled: room.enabled,
  videoEnabled,
  maxStudents,
  teacher: room.teacher
    ? { ...publicPeer(room.teacher), camera: cameraOf(room.teacher, videoEnabled) }
    : null,
  students: [...room.students.values()].map((peer) => ({
    studentId: peer.userId,
    ...publicPeer(peer),
    hand: peer.hand,
    allowed: peer.allowed,
    video: peer.video,
    camera: cameraOf(peer, videoEnabled),
    cameraPermission: peer.cameraPermission,
    cameraWanted: cameraWantedOf(peer, videoEnabled),
    cameraOffByStudent: peer.cameraOffByStudent,
  })),
});

// A student never learns another student's id or connection.
const studentView = (room, peer, videoEnabled) => ({
  enabled: room.enabled,
  videoEnabled,
  teacher: room.teacher
    ? { ...publicPeer(room.teacher), camera: cameraOf(room.teacher, videoEnabled) }
    : null,
  me: {
    ...publicPeer(peer),
    hand: peer.hand,
    allowed: peer.allowed,
    camera: cameraOf(peer, videoEnabled),
    cameraPermission: peer.cameraPermission,
    cameraWanted: cameraWantedOf(peer, videoEnabled),
  },
});

export const createLiveLessonVoice = ({
  send,
  isEnabled,
  isVideoEnabled = () => false,
  getIceServers,
  maxStudents = VOICE_MAX_STUDENTS,
  graceMs = VOICE_RECONNECT_GRACE_MS,
}) => {
  const rooms = new Map();

  const reply = (socket, requestId, error, data) =>
    send(socket, error
      ? { type: "voice:ack", requestId, ok: false, error }
      : { type: "voice:ack", requestId, ok: true, ...(data ? { data } : {}) });

  const relayError = (socket, error) => send(socket, { type: "voice:error", error });

  const roomOf = (socket) => rooms.get(String(socket.__liveSessionId));

  // Video rides on lesson voice, so it needs both the platform switch and the lesson's own
  // voice switch. Computed on every read instead of stored, so the two can never disagree.
  const videoEnabledFor = (room) => Boolean(isVideoEnabled()) && room.enabled;

  const clearCameras = (room) => {
    if (room.teacher) room.teacher.camera = "off";
    for (const student of room.students.values()) {
      student.camera = "off";
      student.cameraWanted = false;
      student.cameraOffByStudent = false;
    }
  };

  const peerOf = (room, socket) => {
    if (!room) return null;
    if (room.teacher?.socket === socket) return room.teacher;
    const student = room.students.get(String(socket.__liveUserId));
    return student?.socket === socket ? student : null;
  };

  const broadcastRoom = (room) => {
    const videoEnabled = videoEnabledFor(room);
    if (room.teacher?.socket) {
      send(room.teacher.socket, { type: "voice:state", data: teacherView(room, maxStudents, videoEnabled) });
    }
    for (const peer of room.students.values()) {
      if (peer.socket) send(peer.socket, { type: "voice:state", data: studentView(room, peer, videoEnabled) });
    }
  };

  const clearGrace = (peer) => {
    if (peer?.graceTimer) clearTimeout(peer.graceTimer);
    if (peer) peer.graceTimer = null;
  };

  const dropPeer = (room, peer) => {
    clearGrace(peer);
    if (room.teacher === peer) {
      room.teacher = null;
      // The teacher is gone for good: nobody speaks into room nobody is listening to, and a
      // returning teacher must allow each student again instead of inheriting an old turn.
      for (const student of room.students.values()) {
        student.allowed = false;
        student.hand = false;
        student.muted = true;
        student.camera = "off";
        student.cameraWanted = false;
        student.cameraOffByStudent = false;
      }
    } else if (room.students.get(peer.userId) === peer) room.students.delete(peer.userId);
    if (!room.teacher && room.students.size === 0) {
      rooms.delete(room.sessionId);
      return;
    }
    broadcastRoom(room);
  };

  // The newest tab takes over voice; the older tab stays in the lesson without audio.
  const replaceOlderTab = (previous, socket) => {
    if (previous?.socket && previous.socket !== socket) {
      send(previous.socket, { type: "voice:replaced" });
    }
    clearGrace(previous);
  };

  const peerIdTaken = (room, peerId, ownEntry) =>
    (room.teacher && room.teacher !== ownEntry && room.teacher.peerId === peerId) ||
    [...room.students.values()].some((peer) => peer !== ownEntry && peer.peerId === peerId);

  const hello = async (socket, message, session) => {
    const { requestId } = message;
    const peerId = message.data?.peerId;
    if (!isEnabled()) return reply(socket, requestId, ERRORS.unavailable);
    if (!isPeerId(peerId)) return reply(socket, requestId, ERRORS.badPeer);
    const role = socket.__liveIsOwner ? "teacher" : socket.__liveRole === "student" ? "student" : null;
    if (!role) return reply(socket, requestId, ERRORS.observer);

    const key = String(socket.__liveSessionId);
    const iceServers = await getIceServers();
    let room = rooms.get(key);
    if (!room) {
      // A lesson that already has a meeting link (for example Google Meet) starts with voice
      // off so the class does not hear the teacher twice; the teacher can switch it on.
      room = { sessionId: key, enabled: !session.meetingUrl, teacher: null, students: new Map() };
      rooms.set(key, room);
    }

    const userId = String(socket.__liveUserId);
    const previous = role === "teacher" ? room.teacher : room.students.get(userId);
    if (peerIdTaken(room, peerId, previous)) return reply(socket, requestId, ERRORS.peerTaken);
    if (role === "student" && !previous && room.students.size >= maxStudents) {
      return reply(socket, requestId, voiceError("VOICE_FULL", `Lesson voice works for up to ${maxStudents} students.`));
    }
    replaceOlderTab(previous, socket);
    // Same connection id means the same page reconnecting its WebSocket: keep its state.
    // A new id means a new page load, which always starts muted, with the camera off.
    const resumed = previous?.peerId === peerId ? previous : null;
    const videoEnabled = videoEnabledFor(room);
    const entry = {
      userId,
      socket,
      peerId,
      muted: resumed ? resumed.muted : true,
      hand: role === "student" && resumed ? resumed.hand : false,
      allowed: role === "student" && resumed ? resumed.allowed : false,
      video: Boolean(message.data?.capabilities?.video),
      camera: resumed && videoEnabled ? resumed.camera : "off",
      graceTimer: null,
    };
    if (role === "student") {
      entry.cameraPermission = resumed ? resumed.cameraPermission : "unknown";
      entry.cameraWanted = resumed && videoEnabled ? resumed.cameraWanted : false;
      entry.cameraOffByStudent = resumed ? resumed.cameraOffByStudent : false;
    }
    if (role === "teacher") room.teacher = entry;
    else room.students.set(userId, entry);

    reply(socket, requestId, null, { role, iceServers, maxStudents, video: videoEnabled });
    broadcastRoom(room);
  };

  const setMic = (room, peer, data) => {
    if (typeof data.muted !== "boolean") return ERRORS.badValue;
    if (peer !== room.teacher && !data.muted && !peer.allowed) return ERRORS.notAllowed;
    peer.muted = data.muted;
    return null;
  };

  const setHand = (room, peer, data) => {
    if (peer === room.teacher) return ERRORS.studentOnly;
    if (typeof data.raised !== "boolean") return ERRORS.badValue;
    peer.hand = data.raised;
    return null;
  };

  const setAllowed = (room, peer, data) => {
    if (peer !== room.teacher) return ERRORS.teacherOnly;
    if (typeof data.studentId !== "string" || typeof data.allowed !== "boolean") return ERRORS.badValue;
    const student = room.students.get(data.studentId);
    if (!student) return ERRORS.unknownStudent;
    if (data.allowed && !room.enabled) return ERRORS.voiceOff;
    student.allowed = data.allowed;
    student.hand = false;
    if (!data.allowed) student.muted = true;
    return null;
  };

  const setEnabled = (room, peer, data) => {
    if (peer !== room.teacher) return ERRORS.teacherOnly;
    if (typeof data.enabled !== "boolean") return ERRORS.badValue;
    room.enabled = data.enabled;
    if (!data.enabled) {
      for (const student of room.students.values()) {
        student.allowed = false;
        student.hand = false;
        student.muted = true;
      }
      // Turning lesson voice off turns every camera off with it.
      clearCameras(room);
    }
    return null;
  };

  // Anyone in voice reports their own camera. A student may not claim "on" before the teacher
  // asks, and a student switching their own camera off is remembered so the teacher sees why.
  const setCamera = (room, peer, data, videoEnabled) => {
    if (!CAMERA_STATES.has(data.status)) return ERRORS.badValue;
    if (!videoEnabled && data.status !== "off") return ERRORS.videoOff;
    if (peer !== room.teacher && data.status === "on" && !cameraWantedOf(peer, videoEnabled)) {
      return ERRORS.cameraNotWanted;
    }
    peer.camera = data.status;
    if (peer !== room.teacher && data.status === "off" && data.byStudent === true) {
      peer.cameraWanted = false;
      peer.cameraOffByStudent = true;
    }
    return null;
  };

  const setCameraPermission = (room, peer, data) => {
    if (peer === room.teacher) return ERRORS.studentOnly;
    if (data.state !== "granted" && data.state !== "blocked") return ERRORS.badValue;
    peer.cameraPermission = data.state;
    return null;
  };

  const setCameraWant = (room, peer, data, videoEnabled) => {
    if (peer !== room.teacher) return ERRORS.teacherOnly;
    if (typeof data.studentId !== "string" || typeof data.on !== "boolean") return ERRORS.badValue;
    // Turning a camera on needs video; turning one off must still work after video was blocked.
    if (data.on && !videoEnabled) return ERRORS.videoOff;
    const student = room.students.get(data.studentId);
    if (!student) return ERRORS.unknownStudent;
    if (data.on && !student.video) return ERRORS.videoUnsupported;
    student.cameraWanted = data.on;
    if (data.on) student.cameraOffByStudent = false;
    return null;
  };

  const setCameraWantAll = (room, peer, data) => {
    if (peer !== room.teacher) return ERRORS.teacherOnly;
    // Only "turn every camera off" is supported; turning every camera on at once is not.
    if (data.on !== false) return ERRORS.badValue;
    for (const student of room.students.values()) student.cameraWanted = false;
    return null;
  };

  const CONTROL_ACTIONS = {
    mic: setMic,
    hand: setHand,
    allow: setAllowed,
    enable: setEnabled,
    camera: setCamera,
    cameraPermission: setCameraPermission,
    cameraWant: setCameraWant,
    cameraWantAll: setCameraWantAll,
  };

  const handleControl = (socket, message) => {
    const { requestId, action } = message;
    const apply = CONTROL_ACTIONS[action];
    if (!apply) return reply(socket, requestId, ERRORS.badValue);
    const room = roomOf(socket);
    const peer = peerOf(room, socket);
    if (!peer) return reply(socket, requestId, ERRORS.notJoined);
    const data = message.data && typeof message.data === "object" ? message.data : {};
    const error = apply(room, peer, data, videoEnabledFor(room));
    if (error) return reply(socket, requestId, error);
    reply(socket, requestId, null);
    broadcastRoom(room);
  };

  const relay = (socket, message) => {
    const room = roomOf(socket);
    const sender = peerOf(room, socket);
    if (!sender) return relayError(socket, ERRORS.notJoined);
    const signal = sanitizeSignal(message.signal);
    if (!signal || !isPeerId(message.to)) return relayError(socket, ERRORS.badSignal);
    const fromTeacher = sender === room.teacher;
    if (signal.kind === "offer" && !fromTeacher) return relayError(socket, ERRORS.teacherOnly);
    if ((signal.kind === "answer" || signal.kind === "restart") && fromTeacher) {
      return relayError(socket, ERRORS.studentOnly);
    }
    if (signal.kind === "offer" && !room.enabled) return relayError(socket, ERRORS.voiceOff);
    const target = fromTeacher
      ? [...room.students.values()].find((peer) => peer.peerId === message.to)
      : room.teacher?.peerId === message.to ? room.teacher : null;
    // The other side left, refreshed, or is reconnecting; the next voice:state tells the sender.
    if (!target?.socket) return relayError(socket, ERRORS.peerGone);
    send(target.socket, { type: "rtc", from: sender.peerId, signal });
  };

  /** A closed WebSocket keeps its place for the grace period; leaving the session does not. */
  const leave = (socket, { immediate = false } = {}) => {
    const room = roomOf(socket);
    const peer = peerOf(room, socket);
    if (!peer) return;
    if (immediate || graceMs <= 0) {
      dropPeer(room, peer);
      return;
    }
    peer.socket = null;
    peer.graceTimer = setTimeout(() => {
      if (rooms.get(room.sessionId) === room && !peer.socket) dropPeer(room, peer);
    }, graceMs);
    peer.graceTimer.unref?.();
    broadcastRoom(room);
  };

  const closeSession = (sessionId) => {
    const room = rooms.get(String(sessionId));
    if (!room) return;
    rooms.delete(room.sessionId);
    for (const peer of [room.teacher, ...room.students.values()]) {
      if (!peer) continue;
      clearGrace(peer);
      if (peer.socket) send(peer.socket, { type: "voice:closed" });
    }
  };

  const reject = (socket, message, code, text) => {
    const error = voiceError(code, text);
    if (message.type === "rtc") relayError(socket, error);
    else reply(socket, message.requestId, error);
  };

  return { hello, handleControl, relay, leave, closeSession, reject };
};
