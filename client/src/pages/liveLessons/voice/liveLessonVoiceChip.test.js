import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { studentVoiceStatus, voiceChip } from "./liveLessonVoiceChip.js";

const teacher = { peerId: "teacher-peer", muted: false, online: true };
const studentState = { enabled: true, teacher, me: { peerId: "me", muted: true } };
const teacherState = {
  enabled: true,
  teacher,
  students: [
    { studentId: "s1", peerId: "p1", online: true },
    { studentId: "s2", peerId: "p2", online: true },
  ],
};

test("voice stays hidden for observers, while checking, when switched off and after the lesson", () => {
  assert.equal(voiceChip({ role: "observer", availability: "available", voiceState: studentState }), null);
  assert.equal(voiceChip({ role: "student", availability: "checking" }), null);
  assert.equal(voiceChip({ role: "student", availability: "unavailable" }), null);
  assert.equal(voiceChip({ role: "teacher", availability: "closed" }), null);
});

test("availability problems explain themselves", () => {
  assert.equal(voiceChip({ role: "student", availability: "full" }).key, "chip.full");
  assert.equal(voiceChip({ role: "student", availability: "replaced" }).key, "chip.otherTab");
  assert.equal(voiceChip({ role: "teacher", availability: "unsupported" }).key, "chip.unsupported");
  assert.equal(voiceChip({ role: "teacher", availability: "error" }).key, "chip.error");
});

test("a student sees the teacher's audio status", () => {
  const base = { role: "student", availability: "available", voiceState: studentState };
  assert.equal(voiceChip({ ...base, links: {} }).key, "chip.connecting");
  assert.equal(voiceChip({ ...base, links: { "teacher-peer": "reconnecting" } }).key, "chip.reconnecting");
  assert.equal(voiceChip({ ...base, links: { "teacher-peer": "disconnected" } }).key, "chip.disconnected");
  assert.equal(voiceChip({ ...base, links: { "teacher-peer": "connected" } }).key, "chip.teacherMicOn");
  assert.equal(
    voiceChip({ ...base, voiceState: { ...studentState, teacher: { ...teacher, muted: true } }, links: { "teacher-peer": "connected" } }).key,
    "chip.teacherMicOff",
  );
  assert.equal(voiceChip({ ...base, voiceState: { ...studentState, teacher: null } }).key, "chip.teacherAway");
  assert.equal(voiceChip({ ...base, voiceState: { ...studentState, enabled: false } }).key, "chip.voiceOff");
  assert.equal(voiceChip({ ...base, signalFailed: true }).key, "chip.error");

  const blocked = voiceChip({ ...base, links: { "teacher-peer": "connected" }, playbackBlocked: true });
  assert.deepEqual([blocked.key, blocked.action], ["chip.soundBlocked", "tapToHear"]);

  const speaking = voiceChip({
    ...base,
    links: { "teacher-peer": "connected" },
    speaking: { "teacher-peer": true },
  });
  assert.deepEqual([speaking.key, speaking.speaking], ["chip.teacherSpeaking", true]);
});

test("an allowed student's chip becomes their mic control", () => {
  const base = {
    role: "student",
    availability: "available",
    voiceState: { ...studentState, me: { ...studentState.me, allowed: true } },
    links: { "teacher-peer": "connected" },
  };
  const allowed = voiceChip(base);
  assert.deepEqual([allowed.key, allowed.action], ["chip.studentAllowed", "unmuteMic"]);
  assert.deepEqual([voiceChip({ ...base, micStatus: "starting" }).key, voiceChip({ ...base, micStatus: "starting" }).action], ["chip.micStarting", null]);
  const on = voiceChip({ ...base, micStatus: "on" });
  assert.deepEqual([on.key, on.action], ["chip.studentOn", "muteMic"]);
  assert.equal(voiceChip({ ...base, micStatus: "on", speaking: { local: true } }).speaking, true);
  const muted = voiceChip({ ...base, micStatus: "on", micMuted: true });
  assert.deepEqual([muted.key, muted.action], ["chip.studentMuted", "unmuteMic"]);
  const blocked = voiceChip({ ...base, micStatus: "blocked" });
  assert.deepEqual([blocked.key, blocked.action], ["chip.mic.blocked", "retryMic"]);

  // Without the teacher's allowance the chip keeps showing the teacher, whatever the mic did.
  const waiting = voiceChip({ ...base, voiceState: studentState, micStatus: "on" });
  assert.equal(waiting.key, "chip.teacherMicOn");
});

test("the teacher sees a muted mic and their own speaking state", () => {
  const base = { role: "teacher", availability: "available", voiceState: teacherState, links: { p1: "connected", p2: "connected" } };
  const muted = voiceChip({ ...base, micStatus: "on", micMuted: true });
  assert.deepEqual([muted.key, muted.tone], ["chip.micMuted", "off"]);
  const speaking = voiceChip({ ...base, micStatus: "on", speaking: { local: true } });
  assert.deepEqual([speaking.key, speaking.speaking], ["chip.micOn", true]);
});

test("the teacher sees their mic and how many students are connected", () => {
  const base = { role: "teacher", availability: "available", voiceState: teacherState, links: { p1: "connected", p2: "connecting" } };
  const on = voiceChip({ ...base, micStatus: "on" });
  assert.deepEqual([on.key, on.tone, on.values], ["chip.micOn", "ok", { connected: 1, total: 2 }]);
  assert.equal(voiceChip({ ...base, micStatus: "off" }).key, "chip.micOff");
  assert.equal(voiceChip({ ...base, micStatus: "starting" }).key, "chip.micStarting");
  const blocked = voiceChip({ ...base, micStatus: "blocked" });
  assert.deepEqual([blocked.key, blocked.action], ["chip.mic.blocked", "retryMic"]);
  assert.equal(voiceChip({ ...base, voiceState: { ...teacherState, enabled: false } }).key, "chip.voiceOff");
});

test("the roster shows each student's voice state", () => {
  const linked = { studentId: "s1", peerId: "p1", muted: false, online: true, allowed: true };
  assert.equal(studentVoiceStatus(), "not_joined");
  assert.equal(studentVoiceStatus({ voiceStudent: linked, link: "connecting" }), "connecting");
  assert.equal(studentVoiceStatus({ voiceStudent: { ...linked, online: false } }), "disconnected");
  assert.equal(studentVoiceStatus({ voiceStudent: linked, link: "reconnecting" }), "reconnecting");
  assert.equal(studentVoiceStatus({ voiceStudent: linked, link: "disconnected" }), "disconnected");
  assert.equal(studentVoiceStatus({ voiceStudent: { ...linked, muted: true }, link: "connected" }), "muted");
  assert.equal(studentVoiceStatus({ voiceStudent: { ...linked, allowed: false }, link: "connected" }), "muted");
  assert.equal(studentVoiceStatus({ voiceStudent: linked, link: "connected" }), "mic_on");
  assert.equal(studentVoiceStatus({ voiceStudent: linked, link: "connected", speaking: true }), "speaking");
});

test("every chip text exists in English and Arabic", () => {
  const read = (language) =>
    JSON.parse(fs.readFileSync(new URL(`../../../i18n/locales/${language}/liveLessonVoice.json`, import.meta.url), "utf8"));
  const lookup = (strings, key) => key.split(".").reduce((node, part) => node?.[part], strings);
  const keys = [
    "chip.connecting", "chip.reconnecting", "chip.disconnected", "chip.teacherMicOn", "chip.teacherMicOff", "chip.teacherAway",
    "chip.voiceOff", "chip.full", "chip.otherTab", "chip.unsupported", "chip.error", "chip.soundBlocked",
    "chip.micStarting", "chip.micOn", "chip.micOff", "chip.micMuted", "chip.teacherSpeaking",
    "chip.studentAllowed", "chip.studentOn", "chip.studentMuted",
    ...["blocked", "not_found", "in_use", "insecure", "unsupported", "failed", "ended"].map((problem) => `chip.mic.${problem}`),
    "actions.tapToHear", "actions.retryMic", "actions.unmuteMic", "actions.muteMic",
    "hand.raise", "hand.lower", "label.teacher", "label.student",
    ...["mute", "unmute", "voiceOff"].map((key) => `micButton.${key}`),
    ...["speaking", "mic_on", "muted", "connecting", "reconnecting", "disconnected", "not_joined", "allowMic", "stopMic", "handRaised", "micError"].map((status) => `roster.${status}`),
    ...["title", "description", "switchOn", "switchOff", "error"].map((key) => `voiceCard.${key}`),
    ...["title", "body", "allow", "allowing", "retry", "notNow", "blocked"].map((key) => `video.permission.${key}`),
    ...["off", "on", "paused", "connecting", "blocked", "not_found", "in_use", "unsupported", "failed", "teacher", "you", "studentFallback"].map((key) => `video.tile.${key}`),
    ...["on", "turnOff"].map((key) => `video.self.${key}`),
    ...["on", "off"].map((key) => `video.teacherButton.${key}`),
    ...["on", "off", "paused", "blocked", "not_found", "in_use", "unsupported", "failed", "turnOn", "turnOff", "startShort", "stopShort", "offByStudent", "error"].map((key) => `video.roster.${key}`),
    ...["title", "studentTitle", "turnOffAll", "collapse", "expand", "move", "hide", "show", "empty"].map((key) => `video.box.${key}`),
  ];
  for (const language of ["en", "ar"]) {
    const strings = read(language);
    for (const key of keys) assert.equal(typeof lookup(strings, key), "string", `${language} is missing ${key}`);
  }
});
