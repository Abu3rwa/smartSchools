const MIC_PROBLEMS = new Set(["blocked", "not_found", "in_use", "insecure", "unsupported", "failed", "ended"]);

const chip = (key, tone, extras = {}) => ({ key, tone, values: {}, action: null, speaking: false, ...extras });

const availabilityChip = (availability) => {
  if (availability === "full") return chip("chip.full", "off");
  if (availability === "replaced") return chip("chip.otherTab", "off");
  if (availability === "unsupported") return chip("chip.unsupported", "error");
  if (availability === "error") return chip("chip.error", "error");
  return null;
};

const studentChip = ({ voiceState, links, micStatus, micMuted, playbackBlocked, signalFailed, speaking = {} }) => {
  if (!voiceState) return chip("chip.connecting", "pending");
  if (!voiceState.enabled) return chip("chip.voiceOff", "off");
  const teacher = voiceState.teacher;
  if (!teacher) return chip("chip.teacherAway", "off");
  const link = links[teacher.peerId];
  if (signalFailed && link !== "connected") return chip("chip.error", "error");
  if (link === "reconnecting") return chip("chip.reconnecting", "pending");
  if (link === "disconnected") return chip("chip.disconnected", "off");
  if (link !== "connected") return chip("chip.connecting", "pending");
  if (playbackBlocked) return chip("chip.soundBlocked", "error", { action: "tapToHear" });
  // While the teacher allows this student to speak, the chip is the student's mic control.
  if (voiceState.me?.allowed) {
    if (MIC_PROBLEMS.has(micStatus)) return chip(`chip.mic.${micStatus}`, "error", { action: "retryMic" });
    if (micStatus === "starting") return chip("chip.micStarting", "pending");
    if (micStatus === "on" && micMuted) return chip("chip.studentMuted", "off", { action: "unmuteMic" });
    if (micStatus === "on") return chip("chip.studentOn", "ok", { action: "muteMic", speaking: Boolean(speaking.local) });
    return chip("chip.studentAllowed", "ok", { action: "unmuteMic" });
  }
  if (teacher.muted) return chip("chip.teacherMicOff", "off");
  if (speaking[teacher.peerId]) return chip("chip.teacherSpeaking", "ok", { speaking: true });
  return chip("chip.teacherMicOn", "ok");
};

const teacherChip = ({ voiceState, links, micStatus, micMuted, speaking = {}, signalFailed }) => {
  if (MIC_PROBLEMS.has(micStatus)) return chip(`chip.mic.${micStatus}`, "error", { action: "retryMic" });
  if (!voiceState) return chip("chip.connecting", "pending");
  if (!voiceState.enabled) return chip("chip.voiceOff", "off");
  if (micStatus === "starting") return chip("chip.micStarting", "pending");
  const students = voiceState.students || [];
  const connected = students.filter((student) => links[student.peerId] === "connected").length;
  if (signalFailed && students.length && !connected) return chip("chip.error", "error");
  const values = { connected, total: students.length };
  if (micStatus !== "on") return chip("chip.micOff", "off", { values });
  if (micMuted) return chip("chip.micMuted", "off", { values });
  return chip("chip.micOn", "ok", { values, speaking: Boolean(speaking.local) });
};

/**
 * One status line for the lesson toolbar. Returns null when voice should not show at all:
 * observers, voice switched off for the platform, a lesson that has ended, or while the first
 * voice check is still running (so a school without voice never sees a flash of it).
 */
export const voiceChip = ({
  role,
  availability,
  voiceState,
  links = {},
  micStatus = "off",
  micMuted = false,
  speaking = {},
  playbackBlocked = false,
  signalFailed = false,
}) => {
  if (role !== "teacher" && role !== "student") return null;
  const fromAvailability = availabilityChip(availability);
  if (fromAvailability) return fromAvailability;
  if (availability !== "available") return null;
  return role === "teacher"
    ? teacherChip({ voiceState, links, micStatus, micMuted, speaking, signalFailed })
    : studentChip({ voiceState, links, micStatus, micMuted, playbackBlocked, signalFailed, speaking });
};

/**
 * What a student's row in the teacher's roster says about their voice. "not_joined" covers a
 * student who is in the lesson but never joined voice (or when voice is off).
 */
export const studentVoiceStatus = ({ voiceStudent, link, speaking = false } = {}) => {
  if (!voiceStudent) return "not_joined";
  if (!voiceStudent.online) return "disconnected";
  if (link === "reconnecting") return "reconnecting";
  if (link === "disconnected") return "disconnected";
  if (link !== "connected") return "connecting";
  if (voiceStudent.muted || !voiceStudent.allowed) return "muted";
  return speaking ? "speaking" : "mic_on";
};
