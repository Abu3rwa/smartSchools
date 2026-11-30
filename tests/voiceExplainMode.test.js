import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import mongoose from "mongoose";

import TutorSettings from "../models/TutorSettings.js";
import TutorClassAccess from "../models/TutorClassAccess.js";
import TutorWallet from "../models/TutorWallet.js";
import TutorVoiceSession from "../models/TutorVoiceSession.js";
import HomeworkHelperPreference from "../models/HomeworkHelperPreference.js";
import Student from "../models/Student.js";
import HomeworkHelpSession from "../models/HomeworkHelpSession.js";
import AiCreditAccount from "../models/AiCreditAccount.js";
import AiCreditEntry from "../models/AiCreditEntry.js";
import AiCreditSetting from "../models/AiCreditSetting.js";
import logger from "../utils/logger.js";
import {
  askVoice,
  clearVoiceSessionCaches,
  startVoiceSession,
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

const noProvider = async () => {
  throw new Error("no provider may be contacted");
};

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

/** The three §2.1 conditions are stubbed per test; everything else matches S2. */
const stubVoiceWorld = (
  t,
  { explainAllowed = false, preference = null, classAccess = null } = {},
) => {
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
      homeworkEnabled: true,
      homeworkExplainAllowed: explainAllowed,
    }),
  );
  t.mock.method(TutorClassAccess, "findOne", () => query(classAccess));
  t.mock.method(HomeworkHelperPreference, "findOne", () => query(preference));
  t.mock.method(AiCreditAccount, "findOne", () =>
    query({ balanceCents: 1000, paused: false }),
  );
  t.mock.method(TutorWallet, "findOne", () => query({ paused: false }));
  t.mock.method(Student, "find", () => query([]));
};

const explainParent = { allowedModes: ["guide", "explain"] };

const fakeAiReply = (reply) => {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), body: String(init.body || "") });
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

const promptOf = (call) => JSON.parse(call.body).messages[0].content;

const repeat = (t) => {
  clearVoiceSessionCaches();
  clearSpeechCache();
  clearVoiceRosterCache();
  return stubLedger(t);
};

const sourceSession = ({ mode = "guide", messages = null } = {}) => ({
  _id: sessionId,
  status: "active",
  classId,
  language: "en",
  languageLevel: "on_level",
  grade: "5",
  subject: null,
  subjectName: "",
  lesson: null,
  mode,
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
  messages:
    messages || [
      {
        role: "tutor",
        text: "Let's look at your homework together. Pick a problem and tell me what you already know, or where you are stuck.",
        spoken:
          "Let's look at your homework together. Pick a problem and tell me what you already know, or where you are stuck.",
        stage: "prompt",
      },
    ],
});

const captureUpdates = (t) => {
  const updates = [];
  t.mock.method(TutorVoiceSession, "updateOne", async (filter, update) => {
    updates.push({ filter, update });
    return { matchedCount: 1 };
  });
  return updates;
};

const solutionReply = {
  stage: "solution",
  verdict: "none",
  wrapUp: false,
  lead: "Two plus three is five.",
  emphasis: "five",
  blocks: [{ type: "steps", items: ["Start at two.", "Count on three more."] }],
  followUp: "What is 4 + 1?",
};

test("the tapped worked solution is refused while the class exam block is on", async (t) => {
  repeat(t);
  stubVoiceWorld(t, {
    explainAllowed: true,
    preference: explainParent,
    classAccess: {
      homeworkExplainBlockedUntil: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  t.mock.method(TutorVoiceSession, "updateOne", () => {
    throw new Error("a refused turn must not write");
  });

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(noProvider, async () => {
      await assert.rejects(
        () =>
          askVoice({
            schoolId,
            student,
            sessionId,
            text: "",
            mode: "explain",
            lazy: true,
          }),
        (error) => {
          assert.equal(error.statusCode, 403);
          assert.equal(error.code, "HOMEWORK_EXPLAIN_BLOCKED");
          assert.equal(typeof error.data?.until, "string");
          assert.ok(new Date(error.data.until).getTime() > Date.now());
          return true;
        },
      );
    }),
  );
});

test("the tapped worked solution is refused until a parent opts in", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: null });
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  t.mock.method(TutorVoiceSession, "updateOne", () => {
    throw new Error("a refused turn must not write");
  });

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(noProvider, async () => {
      await assert.rejects(
        () =>
          askVoice({
            schoolId,
            student,
            sessionId,
            text: "",
            mode: "explain",
            lazy: true,
          }),
        (error) => {
          assert.equal(error.statusCode, 403);
          assert.equal(error.code, "HOMEWORK_MODE_NOT_ALLOWED");
          return true;
        },
      );
    }),
  );
});

test("a tapped worked solution runs with no words and no recording", async (t) => {
  const entries = repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: explainParent });
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  const updates = captureUpdates(t);
  const provider = fakeAiReply(solutionReply);

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "",
        mode: "explain",
        lazy: true,
      });
      assert.equal(result.mode, "explain");
      assert.equal(result.stage, "solution");
      assert.equal(result.transcript, "");
      assert.deepEqual(result.allowedModes, ["guide", "explain"]);
      assert.equal(result.explainBlockedUntil, null);
      assert.equal(result.blocks[0].type, "steps");
    }),
  );

  // No transcription attempt: one chat call only.
  assert.equal(provider.calls.length, 1);
  assert.match(provider.calls[0].url, /\/chat\/completions$/);
  const sent = promptOf(provider.calls[0]);
  assert.match(sent, /The student asked for the worked solution\./);
  assert.match(sent, /Set "stage" to "solution"/);
  assert.match(sent, /Then ask ONE short practice question/);
  assert.equal(sent.includes("Do not hand over finished homework"), false);

  assert.equal(updates.length, 1);
  assert.equal(updates[0].update.$set.mode, "explain");
  const stored = updates[0].update.$push.messages.$each;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].role, "tutor");
  assert.equal(stored[0].mode, "explain");
  assert.equal(stored[0].stage, "solution");
  assert.equal(stored[0].promptVersion, HOMEWORK_PROMPT_VERSIONS.explainVoice);

  const [entry] = entries;
  assert.equal(entry.feature, "voice-tutor");
  assert.equal(entry.chargedCents, VOICE_DEFAULTS.messageCredits);
});

test("a spoken request for the steps switches a guide turn to explain", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: explainParent });
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  const updates = captureUpdates(t);
  // A model that answers with a guide stage still lands on the solution.
  const provider = fakeAiReply({
    ...solutionReply,
    stage: "hint",
    wrapUp: true,
  });

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "Can you show me the steps?",
        lazy: true,
      });
      assert.equal(result.mode, "explain");
      assert.equal(result.stage, "solution");
      assert.equal(result.wrapUp, false);
    }),
  );

  const sent = promptOf(provider.calls[0]);
  assert.match(sent, /The student asked for the worked solution/);
  assert.match(sent, /Can you show me the steps\?/);
  assert.equal(sent.includes("Do not hand over finished homework"), false);
  assert.equal(updates[0].update.$set.mode, "explain");
  assert.equal(updates[0].update.$push.messages.$each.length, 2);
  assert.equal(updates[0].update.$push.messages.$each[1].mode, "explain");
});

test("a forbidden spoken request stays in the guide ladder", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: null });
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));
  const updates = captureUpdates(t);
  const provider = fakeAiReply({
    stage: "prompt",
    verdict: "none",
    wrapUp: false,
    questionType: "short",
    lead: "Let's work it out together. What do you add first?",
    emphasis: "",
    blocks: [],
    followUp: "What is 2 + 2?",
  });

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "show me the answer",
        lazy: true,
      });
      assert.equal(result.mode, "guide");
      assert.equal(result.stage, "prompt");
      assert.deepEqual(result.allowedModes, ["guide"]);
    }),
  );

  const sent = promptOf(provider.calls[0]);
  assert.equal(sent.includes("The student asked for the worked solution"), false);
  assert.match(sent, /Do NOT reveal the answer/);
  assert.match(sent, /Do not hand over finished homework/);
  assert.equal(updates[0].update.$set.mode, "guide");
  assert.equal(updates[0].update.$push.messages.$each[1].mode, "guide");
});

test("answering the practice question gets the feedback ladder", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: explainParent });
  const session = sourceSession({
    mode: "explain",
    messages: [
      {
        role: "student",
        text: "show me the steps",
        at: new Date(),
      },
      {
        role: "tutor",
        text: "Two plus three is five. What is 4 + 1?",
        spoken: "Two plus three is five. What is 4 + 1?",
        stage: "solution",
        verdict: "none",
        mode: "explain",
        at: new Date(),
      },
    ],
  });
  t.mock.method(TutorVoiceSession, "findOne", () => query(session));
  captureUpdates(t);
  const provider = fakeAiReply({
    stage: "feedback",
    verdict: "partly",
    wrapUp: false,
    lead: "Four plus one is not six. Count on from four once.",
    emphasis: "",
    blocks: [],
    followUp: "What is 4 + 1?",
  });

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(provider.fetch, async () => {
      const result = await askVoice({
        schoolId,
        student,
        sessionId,
        text: "six",
        mode: "explain",
        lazy: true,
      });
      assert.equal(result.mode, "explain");
      assert.equal(result.stage, "feedback");
    }),
  );

  const sent = promptOf(provider.calls[0]);
  assert.match(sent, /The student is answering your practice question/);
  assert.equal(sent.includes("The student asked for the worked solution"), false);
});

test("an empty tap while answering the check asks for the answer first", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: explainParent });
  const session = sourceSession({
    mode: "explain",
    messages: [
      {
        role: "tutor",
        text: "Two plus three is five. What is 4 + 1?",
        spoken: "Two plus three is five. What is 4 + 1?",
        stage: "solution",
        verdict: "none",
        mode: "explain",
      },
    ],
  });
  t.mock.method(TutorVoiceSession, "findOne", () => query(session));

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(noProvider, async () => {
      await assert.rejects(
        () =>
          askVoice({
            schoolId,
            student,
            sessionId,
            text: "",
            mode: "explain",
            lazy: true,
          }),
        (error) => {
          assert.equal(error.statusCode, 400);
          assert.match(error.message, /Say your answer first/);
          return true;
        },
      );
    }),
  );
});

test("an unknown mode is refused before the provider", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: explainParent });
  t.mock.method(TutorVoiceSession, "findOne", () => query(sourceSession()));

  await withEnv({ OPENAI_API_KEY: "test-key" }, () =>
    withFetch(noProvider, async () => {
      await assert.rejects(
        () =>
          askVoice({
            schoolId,
            student,
            sessionId,
            text: "hello",
            mode: "answer",
            lazy: true,
          }),
        (error) => {
          assert.equal(error.statusCode, 400);
          assert.match(error.message, /Pick how you want help/);
          return true;
        },
      );
    }),
  );
});

test("a source session opens with both modes when the gate allows them", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: explainParent });
  t.mock.method(HomeworkHelpSession, "findOne", () => query(homework));
  const created = [];
  t.mock.method(TutorVoiceSession, "create", async (payload) => {
    created.push(payload);
    return {
      toObject: () => ({ _id: sessionId, status: "active", ...payload }),
    };
  });

  await withEnv({ HOMEWORK_HELPER: "on" }, () =>
    withFetch(noProvider, async () => {
      const result = await startVoiceSession({
        schoolId,
        student,
        homeworkSessionId: homeworkId,
        lazy: true,
      });
      assert.equal(result.mode, "guide");
      assert.deepEqual(result.allowedModes, ["guide", "explain"]);
      assert.equal(result.explainBlockedUntil, null);
      assert.equal(result.explainReason, null);
    }),
  );

  assert.equal(created[0].mode, "guide");
});

test("a blocked class opens the session with guide only and the date", async (t) => {
  repeat(t);
  const until = new Date(Date.now() + 48 * 60 * 60 * 1000);
  stubVoiceWorld(t, {
    explainAllowed: true,
    preference: explainParent,
    classAccess: { homeworkExplainBlockedUntil: until },
  });
  t.mock.method(HomeworkHelpSession, "findOne", () => query(homework));
  t.mock.method(TutorVoiceSession, "create", async (payload) => ({
    toObject: () => ({ _id: sessionId, status: "active", ...payload }),
  }));

  await withEnv({ HOMEWORK_HELPER: "on" }, () =>
    withFetch(noProvider, async () => {
      const result = await startVoiceSession({
        schoolId,
        student,
        homeworkSessionId: homeworkId,
        lazy: true,
      });
      assert.deepEqual(result.allowedModes, ["guide"]);
      assert.equal(result.explainBlockedUntil.getTime(), until.getTime());
      assert.equal(result.explainReason, "class");
    }),
  );
});

test("without the parent opt-in the session says why explain is missing", async (t) => {
  repeat(t);
  stubVoiceWorld(t, { explainAllowed: true, preference: null });
  t.mock.method(HomeworkHelpSession, "findOne", () => query(homework));
  t.mock.method(TutorVoiceSession, "create", async (payload) => ({
    toObject: () => ({ _id: sessionId, status: "active", ...payload }),
  }));

  await withEnv({ HOMEWORK_HELPER: "on" }, () =>
    withFetch(noProvider, async () => {
      const result = await startVoiceSession({
        schoolId,
        student,
        homeworkSessionId: homeworkId,
        lazy: true,
      });
      assert.deepEqual(result.allowedModes, ["guide"]);
      assert.equal(result.explainBlockedUntil, null);
      assert.equal(result.explainReason, "parent");
    }),
  );
});