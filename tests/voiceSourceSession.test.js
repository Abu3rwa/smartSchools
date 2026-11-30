import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import { Buffer } from "node:buffer";
import mongoose from "mongoose";

import TutorSettings from "../models/TutorSettings.js";
import TutorClassAccess from "../models/TutorClassAccess.js";
import TutorWallet from "../models/TutorWallet.js";
import TutorVoiceSession from "../models/TutorVoiceSession.js";
import TutorLesson from "../models/TutorLesson.js";
import HomeworkHelperPreference from "../models/HomeworkHelperPreference.js";
import Subject from "../models/Subject.js";
import Standard from "../models/Standard.js";
import Student from "../models/Student.js";
import StudentLearningProfile from "../models/StudentLearningProfile.js";
import StudentReadingProfile from "../models/StudentReadingProfile.js";
import Class from "../models/Class.js";
import LiveSession from "../models/LiveSession.js";
import HomeworkHelpSession from "../models/HomeworkHelpSession.js";
import AiCreditAccount from "../models/AiCreditAccount.js";
import AiCreditEntry from "../models/AiCreditEntry.js";
import AiCreditSetting from "../models/AiCreditSetting.js";
import logger from "../utils/logger.js";
import {
  askVoice,
  clearVoiceSessionCaches,
  startVoiceSession,
  transcribeVoiceTurn,
} from "../services/voiceTutorService.js";
import { VOICE_DEFAULTS } from "../services/voiceTutorPricing.js";
import { HOMEWORK_PROMPT_VERSIONS } from "../services/homeworkPromptVersions.js";
import { clearSpeechCache } from "../services/voiceSpeech.js";
import { clearVoiceRosterCache } from "../services/voiceTutorPrivacy.js";

const schoolId = "507f1f77bcf86cd799439012";
const classId = "507f1f77bcf86cd799439014";
const homeworkId = "507f1f77bcf86cd799439020";
const sessionId = "507f1f77bcf86cd799439016";
const studentId = "507f1f77bcf86cd799439017";
const userId = "507f1f77bcf86cd799439018";

const query = (value) => {
  const chain = {
    select() {
      return chain;
    },
    sort() {
      return chain;
    },
    limit() {
      return chain;
    },
    slice() {
      return chain;
    },
    lean: async () => value,
  };
  return chain;
};

const student = {
  _id: studentId,
  user: userId,
  currentClass: classId,
  enrolledClasses: [],
  firstName: "Sara",
  lastName: "Ali",
};

const problems = [
  { index: 0, label: "1.", text: "What is 2 + 3?" },
  { index: 1, label: "2.", text: "Show that 2 + 3 = 5." },
];

const homework = {
  _id: homeworkId,
  grade: "5",
  class: classId,
  subject: null,
  language: "en",
  languageLevel: "on_level",
  problems,
  purgedAt: null,
};

const withEnv = async (values, run) => {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  try {
    return await run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const withFetch = async (fake, run) => {
  const original = globalThis.fetch;
  globalThis.fetch = fake;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
};

/** The AI-credit ledger writes a metered charge performs, stubbed end to end. */
const stubLedger = (t) => {
  const entries = [];
  t.mock.method(mongoose.connection, "transaction", async (callback) =>
    callback({}),
  );
  t.mock.method(AiCreditEntry, "create", async (input) => {
    const row = Array.isArray(input) ? input[0] : input;
    entries.push(row);
    return [{ _id: new mongoose.Types.ObjectId(), ...row }];
  });
  t.mock.method(AiCreditAccount, "findOneAndUpdate", () => ({
    lean: async () => ({
      _id: new mongoose.Types.ObjectId(),
      balanceCents: 1000,
      schoolCents: 0,
      spentCents: 0,
    }),
  }));
  t.mock.method(AiCreditAccount, "updateOne", async () => ({
    modifiedCount: 0,
  }));
  return entries;
};

/** Every read a voice session touches, stubbed at the model boundary. */
const stubVoiceWorld = (t, { homeworkEnabled = true } = {}) => {
  t.mock.method(logger, "warn", () => {});
  t.mock.method(logger, "error", () => {});
  t.mock.method(AiCreditSetting, "findOne", () =>
    query({ voice: VOICE_DEFAULTS, markupPercent: 200 }),
  );
  t.mock.method(TutorSettings, "findOne", () =>
    query({
      enabled: true,
      practiceEnabled: true,
      defaultCredits: 30,
      homeworkEnabled,
    }),
  );
  t.mock.method(TutorClassAccess, "findOne", () => query(null));
  // The §2.1 mode gate reads the parent opt-in; none means guide only.
  t.mock.method(HomeworkHelperPreference, "findOne", () => query(null));
  t.mock.method(AiCreditAccount, "findOne", () =>
    query({ balanceCents: 1000, paused: false }),
  );
  t.mock.method(TutorWallet, "findOne", () => query({ paused: false }));
  t.mock.method(Student, "find", () => query([]));
};

const fakeAiReply = (reply) => {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), body: String(init.body || "") });
    if (String(url).includes("/audio/")) {
      return new globalThis.Response(JSON.stringify({ text: "five" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new globalThis.Response(
      JSON.stringify({
        model: "gpt-test",
        usage: { prompt_tokens: 1200, completion_tokens: 120, total_tokens: 1320 },
        choices: [{ message: { content: JSON.stringify(reply) } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  return { calls, fetch };
};

const sourceSession = () => ({
  _id: sessionId,
  status: "active",
  classId,
  language: "en",
  languageLevel: "on_level",
  grade: "5",
  subject: null,
  subjectName: "",
  lesson: null,
  source: {
    kind: "photo",
    text: "1. What is 2 + 3?\n\n2. Show that 2 + 3 = 5.",
    chars: 41,
    originalChars: 41,
    truncated: false,
    origin: homeworkId,
    problemCount: 2,
  },
  promptVersion: HOMEWORK_PROMPT_VERSIONS.source,
  rightCount: 0,
  messageCount: 1,
  messages: [
    {
      role: "tutor",
      text: "Let's look at your homework together. Pick a problem and tell me what you already know, or where you are stuck.",
      spoken:
        "Let's look at your homework together. Pick a problem and tell me what you already know, or where you are stuck.",
      stage: "prompt",
    },
  ],
});

test("a voice session starts from the homework text without reading a lesson or the image", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  const created = [];
  const entries = stubLedger(t);
  stubVoiceWorld(t);
  t.mock.method(HomeworkHelpSession, "findOne", () => query(homework));
  t.mock.method(TutorVoiceSession, "create", async (payload) => {
    created.push(payload);
    return {
      toObject: () => ({
        _id: sessionId,
        status: "active",
        ...payload,
      }),
    };
  });

  await withEnv({ HOMEWORK_HELPER: "on" }, () =>
    withFetch(
      async () => {
        throw new Error("no provider may be contacted");
      },
      async () => {
        const result = await startVoiceSession({
          schoolId,
          student,
          homeworkSessionId: homeworkId,
          language: "",
          lazy: true,
        });
        assert.equal(result.lesson, null);
        assert.equal(result.source.kind, "photo");
        assert.equal(result.source.problemCount, 2);
        assert.equal(result.audio, null);
        assert.equal(result.audioPending, true);
        assert.deepEqual(result.clips, [
          { index: 0, kind: "lead" },
          { index: 1, kind: "followUp" },
        ]);
        assert.equal(result.messages[0].role, "tutor");
        assert.match(result.messages[0].lead, /homework/i);
      },
    ),
  );

  const [payload] = created;
  assert.equal(payload.source.kind, "photo");
  assert.equal(payload.source.problemCount, 2);
  assert.equal(payload.source.origin, homeworkId);
  assert.match(payload.source.text, /What is 2 \+ 3\?/);
  assert.match(payload.source.text, /Show that 2 \+ 3 = 5\./);
  assert.equal(payload.promptVersion, HOMEWORK_PROMPT_VERSIONS.source);
  assert.equal(payload.messages[0].promptVersion, HOMEWORK_PROMPT_VERSIONS.source);
  assert.equal(payload.messageCount, 1);

  // The spoken opening is free to the child; only the provider seconds are recorded.
  const [openingEntry] = entries;
  assert.equal(openingEntry.feature, "voice-tutor-opening");
  assert.equal(openingEntry.chargedCents, 0);
  assert.equal(openingEntry.transcriptSeconds, 0);
  assert.ok(openingEntry.speechSeconds > 0);
});

test("a source turn answers from the homework and marks the quote as the homework's", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  const entries = stubLedger(t);
  stubVoiceWorld(t);
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  // A source session has no lesson, so none of these may be read.
  t.mock.method(TutorLesson, "findOne", () => {
    throw new Error("a source session must not read a lesson");
  });
  t.mock.method(Subject, "findOne", () => {
    throw new Error("a source session must not read a subject");
  });
  t.mock.method(Standard, "find", () => {
    throw new Error("a source session must not read standards");
  });
  const updates = [];
  t.mock.method(TutorVoiceSession, "updateOne", async (filter, update) => {
    updates.push({ filter, update });
    return { matchedCount: 1 };
  });
  const provider = fakeAiReply({
    stage: "prompt",
    verdict: "right",
    wrapUp: false,
    questionType: "short",
    lead: "Yes, two plus three is five.",
    emphasis: "five",
    blocks: [
      { type: "evidence", text: "2 + 3 = 5" },
      { type: "keyIdea", text: "Add the two numbers to find the total." },
    ],
    followUp: "What is 4 + 1?",
  });

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "2 plus 3 is 5",
        lazy: true,
      });
      assert.equal(result.stage, "prompt");
      const evidence = result.blocks.find((block) => block.type === "evidence");
      assert.deepEqual(evidence, {
        type: "evidence",
        text: "2 + 3 = 5",
        source: "your homework",
      });
    }),
  );

  assert.equal(provider.calls.length, 1);
  const sent = JSON.parse(provider.calls[0].body).messages[0].content;
  assert.match(sent, /<<<SOURCE/);
  assert.match(sent, /1\. What is 2 \+ 3\?/);
  assert.match(sent, /The student attached this homework/);
  assert.equal(sent.includes("LESSON MATERIAL"), false);
  assert.equal(sent.includes("Sara"), false);

  assert.equal(updates.length, 1);
  const stored = updates[0].update.$push.messages.$each;
  assert.equal(stored[0].role, "student");
  assert.equal(stored[0].text, "2 plus 3 is 5");
  assert.equal(stored[1].promptVersion, HOMEWORK_PROMPT_VERSIONS.source);
  assert.equal(updates[0].update.$inc.chargedCents, VOICE_DEFAULTS.messageCredits);

  const [turnEntry] = entries;
  assert.equal(turnEntry.feature, "voice-tutor");
  assert.equal(turnEntry.chargedCents, VOICE_DEFAULTS.messageCredits);
});

test("a quote the homework does not contain never reaches the board", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  stubLedger(t);
  stubVoiceWorld(t);
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  t.mock.method(TutorVoiceSession, "updateOne", async () => ({
    matchedCount: 1,
  }));
  const provider = fakeAiReply({
    stage: "hint",
    verdict: "partly",
    wrapUp: false,
    questionType: "short",
    lead: "Almost. Try adding the two numbers again.",
    emphasis: "",
    blocks: [{ type: "evidence", text: "The Nile flooded every summer." }],
    followUp: "What is 2 + 2?",
  });

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "six",
        lazy: true,
      });
      assert.equal(
        result.blocks.some((block) => block.type === "evidence"),
        false,
      );
      assert.equal(
        JSON.stringify(result.blocks).includes("The Nile"),
        false,
      );
    }),
  );
});

test("the hearing check returns words only and charges the student nothing", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  const entries = stubLedger(t);
  stubVoiceWorld(t);
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  t.mock.method(TutorVoiceSession, "updateOne", () => {
    throw new Error("transcribing must not write a turn");
  });
  const provider = fakeAiReply({});

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await transcribeVoiceTurn({
        schoolId,
        student,
        sessionId,
        audio: Buffer.from("recorded"),
        mimeType: "audio/webm",
        durationMs: 60000,
      });
      assert.deepEqual(result, { transcript: "five", chars: 4 });
    }),
  );

  assert.equal(provider.calls.length, 1);
  assert.match(provider.calls[0].url, /\/audio\/transcriptions$/);
  const [entry] = entries;
  assert.equal(entry.feature, "voice-tutor-transcribe");
  assert.equal(entry.chargedCents, 0);
  assert.ok(entry.costCents > 0, "the provider cost is still recorded");
});

test("the hearing check refuses a lesson session before contacting the provider", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  stubVoiceWorld(t);
  const session = { ...sourceSession(), source: null };
  t.mock.method(TutorVoiceSession, "findOne", () => query(session));
  const provider = fakeAiReply({});

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      await assert.rejects(
        () =>
          transcribeVoiceTurn({
            schoolId,
            student,
            sessionId,
            audio: Buffer.from("recorded"),
          }),
        (error) => error.statusCode === 400,
      );
    }),
  );
  assert.equal(provider.calls.length, 0);
});

test("with homework help switched off the source cannot start a session", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  stubVoiceWorld(t, { homeworkEnabled: false });
  t.mock.method(HomeworkHelpSession, "findOne", () => query(homework));
  t.mock.method(TutorVoiceSession, "create", () => {
    throw new Error("no session may be created");
  });

  await withEnv({ HOMEWORK_HELPER: "on" }, () =>
    withFetch(
      async () => {
        throw new Error("no provider may be contacted");
      },
      async () => {
        await assert.rejects(
          () =>
            startVoiceSession({
              schoolId,
              student,
              homeworkSessionId: homeworkId,
              lazy: true,
            }),
          (error) => {
            assert.equal(error.code, "HOMEWORK_OFF");
            assert.equal(error.statusCode, 403);
            return true;
          },
        );
      },
    ),
  );
});

test("the platform switch is checked before any homework read", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  stubVoiceWorld(t);
  t.mock.method(HomeworkHelpSession, "findOne", () => {
    throw new Error("the switch must be read first");
  });

  await withEnv({ HOMEWORK_HELPER: "off" }, async () => {
    await assert.rejects(
      () =>
        startVoiceSession({
          schoolId,
          student,
          homeworkSessionId: homeworkId,
          lazy: true,
        }),
      (error) => {
        assert.equal(error.code, "HOMEWORK_DISABLED_PLATFORM");
        assert.equal(error.statusCode, 503);
        return true;
      },
    );
  });
});

/* ------------------------------------------------------------------ */
/* Lessons to review (S4)                                              */
/* ------------------------------------------------------------------ */

const liveId = "507f1f77bcf86cd799439030";

const liveLesson = () => ({
  _id: liveId,
  school: schoolId,
  classId,
  status: "ended",
  replayAvailable: true,
  endedAt: new Date("2026-11-27T09:00:00Z"),
  lessonSnapshot: {
    title: "The Water Cycle",
    subject: "Science",
    slides: [
      {
        title: "Evaporation",
        body: "The sun heats water and it rises.",
        speakerNotes: "TEACHER-NOTE",
        question: {
          prompt: "What happens first?",
          options: [
            { id: "a", text: "Evaporation" },
            { id: "b", text: "Condensation" },
          ],
          correctOptionId: "b",
          correctAnswer: "KEY-ANSWER",
          explanation: "KEY-EXPLANATION",
        },
      },
      { title: "Condensation", body: "The vapour cools into clouds." },
    ],
  },
});

const lessonVoiceSession = () => ({
  ...sourceSession(),
  subject: null,
  subjectName: "Science",
  lesson: null,
  source: {
    kind: "lesson",
    text: "The Water Cycle\n\nEvaporation\nThe sun heats water and it rises.",
    chars: 61,
    originalChars: 61,
    truncated: false,
    origin: liveId,
    problemCount: 0,
    title: "The Water Cycle",
  },
  promptVersion: HOMEWORK_PROMPT_VERSIONS.sourceLesson,
});

const withLiveEnv = async (values, run) => withEnv(values, run);

test("a lesson review voice session opens from safeSlide text with no AI call", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  const created = [];
  stubLedger(t);
  stubVoiceWorld(t);
  t.mock.method(Student, "exists", async () => true);
  t.mock.method(StudentLearningProfile, "findOne", () => query(null));
  t.mock.method(StudentReadingProfile, "findOne", () => query(null));
  t.mock.method(LiveSession, "findOne", () => query(liveLesson()));
  t.mock.method(Class, "findOne", () => query({ grade: 5, academicYear: "2026-2027" }));
  t.mock.method(TutorVoiceSession, "create", async (payload) => {
    created.push(payload);
    return {
      toObject: () => ({ _id: sessionId, status: "active", ...payload }),
    };
  });

  await withLiveEnv(
    { HOMEWORK_HELPER: "on", LIVE_LESSONS_ENABLED: "true" },
    () =>
      withFetch(
        async () => {
          throw new Error("no provider may be contacted");
        },
        async () => {
          const result = await startVoiceSession({
            schoolId,
            student,
            liveSessionId: liveId,
            language: "",
            lazy: true,
          });
          assert.equal(result.lesson, null);
          assert.equal(result.source.kind, "lesson");
          assert.equal(result.source.title, "The Water Cycle");
          assert.equal(result.audio, null);
          assert.equal(result.audioPending, true);
          assert.match(result.messages[0].lead, /The Water Cycle/);
          assert.deepEqual(result.allowedModes, ["guide"]);
        },
      ),
  );

  const [payload] = created;
  assert.equal(payload.source.kind, "lesson");
  assert.equal(payload.source.title, "The Water Cycle");
  assert.equal(payload.source.origin, liveId);
  assert.match(payload.source.text, /The sun heats water and it rises\./);
  assert.match(payload.source.text, /Question: What happens first\?/);
  assert.match(payload.source.text, /Choices: Evaporation \| Condensation/);
  assert.equal(payload.source.text.includes("TEACHER-NOTE"), false);
  assert.equal(payload.source.text.includes("KEY-ANSWER"), false);
  assert.equal(payload.source.text.includes("KEY-EXPLANATION"), false);
  assert.equal(payload.lessonLabel, "The Water Cycle");
  assert.equal(payload.subjectName, "Science");
  assert.equal(payload.classId, classId);
  assert.equal(payload.grade, 5);
  assert.equal(payload.promptVersion, HOMEWORK_PROMPT_VERSIONS.sourceLesson);
  assert.equal(payload.messages[0].promptVersion, HOMEWORK_PROMPT_VERSIONS.sourceLesson);
  assert.equal(payload.messageCount, 1);
});

test("with the live switch off a lesson review cannot start and reads nothing", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  stubVoiceWorld(t);
  t.mock.method(LiveSession, "findOne", () => {
    throw new Error("the switch must be read first");
  });
  t.mock.method(TutorVoiceSession, "create", () => {
    throw new Error("no session may be created");
  });

  await withLiveEnv({ HOMEWORK_HELPER: "on", LIVE_LESSONS_ENABLED: "false" }, async () => {
    await assert.rejects(
      () =>
        startVoiceSession({
          schoolId,
          student,
          liveSessionId: liveId,
          lazy: true,
        }),
      (error) => {
        assert.equal(error.code, "HOMEWORK_LESSON_NOT_FOUND");
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});

test("a spoken lesson turn answers only from the lesson and marks the quote with its name", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  stubLedger(t);
  stubVoiceWorld(t);
  t.mock.method(TutorVoiceSession, "findOne", () => query(lessonVoiceSession()));
  t.mock.method(TutorLesson, "findOne", () => {
    throw new Error("a lesson review must not read the lesson library");
  });
  t.mock.method(Subject, "findOne", () => {
    throw new Error("a lesson review must not read a subject");
  });
  t.mock.method(Standard, "find", () => {
    throw new Error("a lesson review must not read standards");
  });
  const updates = [];
  t.mock.method(TutorVoiceSession, "updateOne", async (filter, update) => {
    updates.push({ filter, update });
    return { matchedCount: 1 };
  });
  const provider = fakeAiReply({
    stage: "prompt",
    verdict: "none",
    wrapUp: false,
    questionType: "short",
    lead: "Water evaporates when the sun heats it.",
    emphasis: "evaporates",
    blocks: [
      { type: "evidence", text: "The sun heats water and it rises." },
      { type: "keyIdea", text: "Heat turns water into vapour." },
    ],
    followUp: "What forms when the vapour cools?",
  });

  await withLiveEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "what happens first?",
        lazy: true,
      });
      const evidence = result.blocks.find((block) => block.type === "evidence");
      assert.deepEqual(evidence, {
        type: "evidence",
        text: "The sun heats water and it rises.",
        source: "The Water Cycle",
      });
    }),
  );

  assert.equal(provider.calls.length, 1);
  const sent = JSON.parse(provider.calls[0].body).messages[0].content;
  assert.match(sent, /THE ATTACHED SOURCE \(lesson\)/);
  assert.match(sent, /The student is reviewing this lesson\./);
  assert.match(sent, /what the lesson is about/);
  assert.match(sent, /Answer ONLY from the source text above\./);
  assert.equal(sent.includes("LESSON MATERIAL"), false);
  assert.equal(sent.includes("TEACHER-NOTE"), false);
  assert.equal(sent.includes("KEY-ANSWER"), false);

  assert.equal(updates.length, 1);
  const stored = updates[0].update.$push.messages.$each;
  assert.equal(stored[1].promptVersion, HOMEWORK_PROMPT_VERSIONS.sourceLesson);
  assert.equal(updates[0].update.$inc.chargedCents, VOICE_DEFAULTS.messageCredits);
});

test("a spoken straight answer on a lesson pins its own prompt version", async (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  stubLedger(t);
  stubVoiceWorld(t);
  t.mock.method(TutorSettings, "findOne", () =>
    query({
      enabled: true,
      practiceEnabled: true,
      defaultCredits: 30,
      homeworkEnabled: true,
      homeworkExplainAllowed: true,
    }),
  );
  t.mock.method(HomeworkHelperPreference, "findOne", () =>
    query({ allowedModes: ["guide", "explain"] }),
  );
  t.mock.method(TutorVoiceSession, "findOne", () => query(lessonVoiceSession()));
  const updates = [];
  t.mock.method(TutorVoiceSession, "updateOne", async (filter, update) => {
    updates.push({ filter, update });
    return { matchedCount: 1 };
  });
  const provider = fakeAiReply({
    stage: "solution",
    verdict: "none",
    lead: "Water evaporates first.",
    emphasis: "evaporates",
    blocks: [{ type: "steps", items: ["The sun heats the water", "The water rises as vapour"] }],
    followUp: "What forms when the vapour cools?",
  });

  await withLiveEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "",
        mode: "explain",
        lazy: true,
      });
      assert.equal(result.stage, "solution");
    }),
  );

  const stored = updates[0].update.$push.messages.$each;
  assert.equal(stored.length, 1, "the tapped request stores no student words");
  assert.equal(stored[0].promptVersion, HOMEWORK_PROMPT_VERSIONS.explainVoiceLesson);
});