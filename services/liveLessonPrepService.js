// Phase 4 of the live lessons plan: less prep and a faster reteach. Pure helpers only, so the
// controller stays thin and every rule here is testable without a database.

import { createHash } from "node:crypto";
import { describeLiveAnswerKey, describeLiveStudentAnswer } from "./liveLessonQuestionService.js";

/** Below this share of correct answers a question counts as one the class missed. */
export const RETEACH_THRESHOLD_PERCENT = 70;
/** A reteach lesson covers a few ideas well rather than every question again. */
export const RETEACH_MAX_QUESTIONS = 5;
/** Common wrong answers listed per question; enough to show the misconception, not a tally. */
const RETEACH_WRONG_ANSWERS = 3;

const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const stripHtml = (value) => text(String(value ?? "")
  .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&"));

/**
 * How each marked question went in one session: answered, correct, percent and the most common
 * wrong answers in the class's own words. Written answers waiting for a mark are left out, since
 * they have no verdict yet. Names never enter this: it describes questions, not students.
 */
export const summarizeQuestionResults = (slides = [], responses = []) => {
  const bySlide = new Map();
  for (const response of responses) {
    const key = String(response.slideId);
    if (!bySlide.has(key)) bySlide.set(key, []);
    bySlide.get(key).push(response);
  }
  const rows = [];
  slides.forEach((slide, index) => {
    if (!slide?.question) return;
    const answers = (bySlide.get(String(slide._id)) || []).filter((row) => row.isCorrect === true || row.isCorrect === false);
    if (!answers.length) return;
    const correct = answers.filter((row) => row.isCorrect === true).length;
    const wrongCounts = new Map();
    for (const row of answers) {
      if (row.isCorrect !== false) continue;
      const said = text(describeLiveStudentAnswer(slide.question, row)).slice(0, 200);
      if (!said) continue;
      wrongCounts.set(said, (wrongCounts.get(said) || 0) + 1);
    }
    rows.push({
      slideId: String(slide._id),
      index,
      title: text(slide.title) || `Slide ${index + 1}`,
      kind: slide.question.kind,
      prompt: text(slide.question.prompt),
      answerKey: text(describeLiveAnswerKey(slide.question)),
      explanation: text(slide.question.explanation),
      answered: answers.length,
      correct,
      percentCorrect: Math.round((correct / answers.length) * 100),
      commonWrong: [...wrongCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, RETEACH_WRONG_ANSWERS)
        .map(([answer, count]) => ({ answer, count })),
    });
  });
  return rows;
};

/** The questions worth reteaching: under the threshold, weakest first, a few at most. */
export const pickReteachQuestions = (rows = [], {
  threshold = RETEACH_THRESHOLD_PERCENT,
  max = RETEACH_MAX_QUESTIONS,
} = {}) => rows
  .filter((row) => row.percentCorrect < threshold)
  .sort((a, b) => a.percentCorrect - b.percentCorrect || a.index - b.index)
  .slice(0, max);

/**
 * The source text for a reteach draft. It names the ideas the class missed and the wrong answers
 * they gave, and tells the builder plainly to teach the ideas again with new questions, because a
 * reteach that repeats the same questions only checks memory.
 */
export const buildReteachSourceText = ({ lessonTitle, subject, grade, questions = [] }) => {
  const lines = [
    `Reteach lesson for: ${text(lessonTitle) || "a live lesson"}`,
    [subject && `Subject: ${text(subject)}`, grade && `Grade: ${text(grade)}`].filter(Boolean).join(" · "),
    "",
    "Goal: teach these ideas again, more simply and with fresh examples, then check understanding.",
    "Write NEW questions on the same ideas. Do not copy or lightly reword the questions below.",
    "Address the wrong answers listed, since they show what the class misunderstood.",
    "",
  ];
  questions.forEach((question, index) => {
    lines.push(`Idea ${index + 1} (${question.percentCorrect}% answered correctly):`);
    lines.push(`- Original question, for context only: ${question.prompt}`);
    if (question.answerKey) lines.push(`- Correct answer: ${question.answerKey}`);
    if (question.explanation) lines.push(`- Why: ${question.explanation}`);
    if (question.commonWrong.length) {
      lines.push(`- Common wrong answers: ${question.commonWrong.map((row) => `"${row.answer}" (${row.count})`).join(", ")}`);
    }
    lines.push("");
  });
  return lines.filter((line, index, all) => !(line === "" && all[index - 1] === "")).join("\n").trim();
};

/** A short line per weak slide for the "last time" card before the next session starts. */
export const buildLastSessionCard = ({ session, rows = [] }) => ({
  sessionId: String(session._id),
  endedAt: session.endedAt || null,
  note: text(session.teacherNote),
  weakSlides: pickReteachQuestions(rows, { max: 3 }).map((row) => ({
    index: row.index,
    title: row.title,
    percentCorrect: row.percentCorrect,
  })),
});

/** The plain text a question bank item is found by: prompt, options and the slide title. */
export const questionBankSearchText = (question, title = "") => text([
  title,
  question?.prompt,
  ...(Array.isArray(question?.options) ? question.options.map((option) => option?.text) : []),
].filter(Boolean).join(" ")).slice(0, 1500);

export const slideTitleText = (slide) => text(slide?.title) || stripHtml(slide?.body).slice(0, 80);

/** Same kind and prompt is the same saved question, so saving it twice updates one copy. */
export const questionBankKey = (question) => createHash("sha1")
  .update(`${text(question?.kind)}\n${text(question?.prompt).toLowerCase()}`)
  .digest("hex");

/**
 * A lesson copy for "Duplicate": everything the teacher wrote, under a new title, with no share
 * or builder links so the copy is plainly theirs and a retried approval can't collide with it.
 */
export const buildLessonCopy = (lesson, { ownerId, title } = {}) => {
  const plain = typeof lesson.toObject === "function" ? lesson.toObject() : lesson;
  const copyTitle = text(title) || `${text(plain.title)} (copy)`.slice(0, 200);
  return {
    school: plain.school,
    ownerId,
    classId: plain.classId ?? null,
    academicYear: plain.academicYear ?? null,
    subjectId: plain.subjectId ?? null,
    title: copyTitle.slice(0, 200),
    description: plain.description || "",
    subject: plain.subject || "",
    grade: plain.grade || "",
    language: plain.language || "en",
    isDone: false,
    source: plain.source || "csv",
    originLessonId: plain._id,
    originOwnerId: plain.ownerId,
    sourceMeta: plain.sourceMeta || {},
    // Each slide gets a fresh id, so saved answers and bank links never point at the copy.
    slides: (plain.slides || []).map((slide) => {
      const rest = { ...slide };
      delete rest._id;
      return rest;
    }),
  };
};
