import assert from "node:assert/strict";
import test from "node:test";

import {
  HOMEWORK_MAX_PROBLEMS,
  HOMEWORK_PROBLEM_CHARS,
  allowedHomeworkModes,
  buildHomeworkTurnPrompt,
  detectRequestedMode,
  matchesSafeguarding,
  nextProblemStatus,
  parseHomeworkReadReply,
  readExplainReply,
  readGuideReply,
  splitVerdictLine,
  summarizeHomeworkSession,
} from "../services/homeworkHelperCore.js";

const problem = { label: "3", text: "What is 3/4 + 2/3?" };
const basePrompt = {
  mode: "guide",
  problem,
  grade: 5,
  language: "en",
  languageLevel: "on_level",
};

test("the read parser accepts plain JSON, fences and surrounding prose", () => {
  const body = JSON.stringify({
    readable: true,
    subject: "math",
    problems: [{ label: "1", text: "4 + 5" }, { label: "2b", text: "10 - 3" }],
  });
  for (const raw of [body, `\`\`\`json\n${body}\n\`\`\``, `Here you go:\n${body}\nDone.`]) {
    const parsed = parseHomeworkReadReply(raw);
    assert.equal(parsed.readable, true);
    assert.equal(parsed.subjectGuess, "math");
    assert.deepEqual(parsed.problems.map((row) => row.text), ["4 + 5", "10 - 3"]);
    assert.deepEqual(parsed.problems.map((row) => row.index), [0, 1]);
  }
});

test("the read parser fails closed on broken JSON or no usable problem", () => {
  assert.deepEqual(parseHomeworkReadReply("not json"), {
    readable: false,
    subjectGuess: "other",
    problems: [],
  });
  const empty = parseHomeworkReadReply('{"readable":true,"subject":"math","problems":[]}');
  assert.equal(empty.readable, false);
  const blanks = parseHomeworkReadReply('{"readable":true,"problems":[{"text":"   "}]}');
  assert.equal(blanks.readable, false);
});

test("the read parser clips, re-indexes, caps and rejects an unknown subject", () => {
  const many = Array.from({ length: 14 }, (_, index) => ({
    label: `Question ${index} ` + "y".repeat(30),
    text: "x".repeat(HOMEWORK_PROBLEM_CHARS + 50),
  }));
  const parsed = parseHomeworkReadReply(
    JSON.stringify({ readable: true, subject: "astrology", problems: many }),
  );
  assert.equal(parsed.subjectGuess, "other");
  assert.equal(parsed.problems.length, HOMEWORK_MAX_PROBLEMS);
  assert.equal(parsed.problems[0].text.length, HOMEWORK_PROBLEM_CHARS);
  assert.equal(parsed.problems[0].label.length, 20);
  assert.deepEqual(parsed.problems.map((row) => row.index), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("explain is only offered with the school switch and the parent opt-in", () => {
  const combos = [
    [true, ["guide", "explain"], null],
    [true, ["guide"], "parent"],
    [false, ["guide", "explain"], "school"],
    [false, ["guide"], "school"],
  ];
  for (const [schoolOn, parentModes, reason] of combos) {
    const result = allowedHomeworkModes({
      settings: { homeworkExplainAllowed: schoolOn },
      preference: { allowedModes: parentModes },
    });
    assert.deepEqual(result.allowed, schoolOn && parentModes.includes("explain") ? ["guide", "explain"] : ["guide"]);
    assert.equal(result.explainReason, reason, `${schoolOn} / ${parentModes.join("+")}`);
  }
});

test("a class exam block removes explain and returns the date", () => {
  const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const blocked = allowedHomeworkModes({
    settings: { homeworkExplainAllowed: true },
    preference: { allowedModes: ["guide", "explain"] },
    classAccess: { homeworkExplainBlockedUntil: future },
  });
  assert.deepEqual(blocked.allowed, ["guide"]);
  assert.equal(blocked.explainBlockedUntil.getTime(), future.getTime());
  assert.equal(blocked.explainReason, "class");

  const past = allowedHomeworkModes({
    settings: { homeworkExplainAllowed: true },
    preference: { allowedModes: ["guide", "explain"] },
    classAccess: { homeworkExplainBlockedUntil: new Date(Date.now() - 1000) },
  });
  assert.deepEqual(past.allowed, ["guide", "explain"]);
  assert.equal(past.explainBlockedUntil, null);
  assert.equal(past.explainReason, null);
});

test("a spoken request for the steps is recognised in English and Arabic", () => {
  for (const words of [
    "show me how",
    "Can you show me the steps, please?",
    "just tell me the answer",
    "what’s the answer",
    "أرني الحل من فضلك",
    "اعطني الجواب",
  ]) {
    assert.equal(detectRequestedMode(words), "explain", words);
  }
  for (const words of [
    "",
    "is five right?",
    "I think the answer is five",
    "show me the page",
    "give me a hint",
    "أريد تلميحا",
  ]) {
    assert.equal(detectRequestedMode(words), null, words);
  }
});

test("guide prompts carry the matching ladder and the delimited problem", () => {
  const prompts = [0, 1, 2].map((tries) => buildHomeworkTurnPrompt({ ...basePrompt, tries, studentMessage: "I think 11/12" }));
  assert.match(prompts[0], /has not tried yet/);
  assert.match(prompts[1], /tried once/);
  assert.match(prompts[2], /has tried 2 times/);
  for (const prompt of prompts) {
    assert.match(prompt, /<<<PROBLEM\nProblem 3: What is 3\/4 \+ 2\/3\?\nPROBLEM>>>/);
    assert.match(prompt, /VERDICT: right/);
  }
});

test("explain prompts differ on the first turn and on the check answer", () => {
  const first = buildHomeworkTurnPrompt({
    ...basePrompt,
    mode: "explain",
    studentMessage: "",
  });
  assert.match(first, /asked for the worked solution/);
  assert.match(first, /Tag the reply \[SOLUTION\]/);
  assert.match(first, /Answer:" and gives the final answer/);

  const check = buildHomeworkTurnPrompt({
    ...basePrompt,
    mode: "explain",
    lastTutorStage: "solution",
    studentMessage: "My check answer is 5",
  });
  assert.match(check, /answering your check question/);
  assert.match(check, /\[FEEDBACK\]/);
});

test("the bilingual and level rules reach the prompt", () => {
  const prompt = buildHomeworkTurnPrompt({
    ...basePrompt,
    language: "en_ar",
    languageLevel: "support",
    studentMessage: "help",
  });
  assert.match(prompt, /Reply mainly in English/);
  assert.match(prompt, /denominator \(المقام\)/);
  assert.match(prompt, /needs language support/);
  assert.match(prompt, /under 12 words/);
});

test("no prompt contains the student's name and an empty context is still valid", () => {
  const prompt = buildHomeworkTurnPrompt({
    ...basePrompt,
    studentName: "Mariam",
    student: { firstName: "Mariam" },
    className: "5B",
    school: "AMLY",
    history: [
      { role: "student", text: "I think it is 5/7" },
      { role: "tutor", text: "Close. Look at the denominators." },
    ],
    studentMessage: "I say 5/7",
    lessons: [],
    standards: [],
  });
  // The builder reads no identity field at all; the service scrubs stored text.
  assert.doesNotMatch(prompt, /Mariam|AMLY|5B/);
  assert.match(prompt, /CONVERSATION SO FAR ON THIS PROBLEM/);
});

test("the verdict line is one parser for both modes", () => {
  assert.deepEqual(splitVerdictLine("VERDICT: partly\nGood start."), {
    verdict: "partly",
    text: "Good start.",
  });
  assert.deepEqual(splitVerdictLine("No verdict here."), {
    verdict: null,
    text: "No verdict here.",
  });
  assert.deepEqual(readGuideReply("[HINT]\nVERDICT: wrong\nTry the ones column."), {
    stage: "hint",
    verdict: "wrong",
    text: "Try the ones column.",
  });
  assert.deepEqual(readExplainReply("[SOLUTION]\n1. Step one\nAnswer: 5"), {
    stage: "solution",
    verdict: null,
    text: "1. Step one\nAnswer: 5",
  });
  assert.deepEqual(readExplainReply("[FEEDBACK]\nVERDICT: right\nExactly."), {
    stage: "feedback",
    verdict: "right",
    text: "Exactly.",
  });
  assert.deepEqual(readExplainReply("No tag but an answer."), {
    stage: "solution",
    verdict: null,
    text: "No tag but an answer.",
  });
});

test("a solved problem never reopens", () => {
  assert.equal(nextProblemStatus({ current: "open", mode: "guide", stage: "hint" }), "open");
  assert.equal(nextProblemStatus({ current: "open", mode: "guide", stage: "answer" }), "solved");
  assert.equal(nextProblemStatus({ current: "solved", mode: "guide", stage: "hint" }), "solved");
  assert.equal(nextProblemStatus({ current: "open", mode: "explain", stage: "solution" }), "explained");
  assert.equal(
    nextProblemStatus({ current: "explained", mode: "explain", stage: "feedback", verdict: "wrong" }),
    "explained",
  );
  assert.equal(
    nextProblemStatus({ current: "explained", mode: "explain", stage: "feedback", verdict: "right" }),
    "solved",
  );
});

test("the parent summary is deterministic and counts each status", () => {
  const summary = summarizeHomeworkSession({
    _id: "abc",
    createdAt: "2026-11-27T10:00:00.000Z",
    subjectGuess: "math",
    language: "ar",
    creditsSpent: 4,
    problems: [
      { index: 0, label: "1", status: "solved", maxTriesReached: false },
      { index: 1, label: "2", status: "explained", maxTriesReached: true },
      { index: 2, label: "", status: "open", maxTriesReached: true },
    ],
    messages: [{ mode: "guide" }, { mode: "explain" }],
  });
  assert.equal(summary.id, "abc");
  assert.equal(summary.problemCount, 3);
  assert.equal(summary.solved, 1);
  assert.equal(summary.explained, 1);
  assert.equal(summary.open, 1);
  assert.equal(summary.usedExplainMode, true);
  assert.deepEqual(summary.struggled, ["2", "3"]);
  assert.equal(summary.creditsSpent, 4);
});

test("safeguarding matches whole EN and AR phrases and ignores near misses", () => {
  assert.equal(matchesSafeguarding("Sometimes I want to die"), true);
  assert.equal(matchesSafeguarding("I could kill myself tonight"), true);
  assert.equal(matchesSafeguarding("I don't want to diet"), false);
  assert.equal(matchesSafeguarding("This homework is killing me"), false);
  assert.equal(matchesSafeguarding("أريد أن أموت"), true);
  assert.equal(matchesSafeguarding("اُريدُ اَنْ اَمُوتُ"), true);
  assert.equal(matchesSafeguarding("اللغة العربية جميلة"), false);
  assert.equal(matchesSafeguarding(""), false);
});