import { liveQuestionKind, isLiveWrittenKind } from "../constants/liveLessonQuestionKinds.js";
import { describeLiveStudentAnswer } from "./liveLessonQuestionService.js";

// What the teacher's live answer panel shows for the slide on screen. It travels to staff
// sockets only: it names students and carries their answers, so it never reaches a student.

const text = (value) => String(value ?? "").trim();
const keyList = (value) => (Array.isArray(value) ? value : [value]).map(text).filter(Boolean);
const OPTION_KINDS = ["mcq", "tf", "multi_select"];

const statusOf = (response, written) => {
  if (written) return response.grade?.status === "graded" ? (response.isCorrect ? "correct" : "wrong") : "pending";
  if (response.isCorrect === true) return "correct";
  if (response.isCorrect === false) return "wrong";
  return "pending";
};

/**
 * @param {object} input
 * @param {object} input.slide the session slide on screen (with its key; staff only)
 * @param {Array} input.responses LiveResponse rows for that slide
 * @param {Array<{studentId: string}>} input.roster the class
 * @param {(studentId: string) => object} [input.questionFor] the question a student was shown
 *   (levelled slides give each group its own version)
 */
export const buildLiveAnswerSummary = ({ slide, responses = [], roster = [], questionFor = null }) => {
  const question = slide?.question || null;
  if (!slide || !question) return null;
  const kind = liveQuestionKind(question);
  const written = isLiveWrittenKind(kind);
  const levelled = Array.isArray(slide.variants) && slide.variants.length > 0;
  const rosterIds = roster.map((student) => String(student.studentId)).filter(Boolean);
  const inClass = new Set(rosterIds);

  const students = [];
  const counts = new Map();
  let correct = 0;
  let wrong = 0;
  let pending = 0;
  let changed = 0;
  for (const response of responses) {
    const studentId = String(response.studentId);
    if (!inClass.has(studentId)) continue;
    const shown = (questionFor && questionFor(studentId)) || question;
    const status = statusOf(response, written);
    if (status === "correct") correct += 1;
    else if (status === "wrong") wrong += 1;
    else pending += 1;
    if (Number(response.changeCount) > 0) changed += 1;
    const chosen = kind === "multi_select" ? keyList(response.response) : keyList(response.selectedOptionId);
    if (!levelled && OPTION_KINDS.includes(kind)) {
      for (const id of chosen) counts.set(id, [...(counts.get(id) || []), studentId]);
    }
    students.push({
      studentId,
      status,
      answer: describeLiveStudentAnswer(shown, response).slice(0, 300),
      ...(Number(response.changeCount) > 0 ? { changed: true } : {}),
    });
  }

  const answeredIds = new Set(students.map((student) => student.studentId));
  const correctIds = new Set(kind === "multi_select"
    ? keyList(question.correctOptionIds)
    : keyList(question.correctOptionId));
  const options = !levelled && OPTION_KINDS.includes(kind)
    ? (Array.isArray(question.options) ? question.options : []).map((option) => {
      const id = text(option?.id);
      const studentIds = counts.get(id) || [];
      return { id, text: text(option?.text).slice(0, 200), correct: correctIds.has(id), count: studentIds.length, studentIds };
    })
    : [];

  return {
    slideId: String(slide._id),
    kind,
    levelled,
    total: rosterIds.length,
    answered: students.length,
    correct,
    wrong,
    pending,
    changed,
    options,
    students,
    notAnswered: rosterIds.filter((studentId) => !answeredIds.has(studentId)),
  };
};

/** A short outline of the lesson for the teacher's slide strip: titles only, no content. */
const plain = (value) => text(value)
  .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<[^>]*>/g, " ")
  .replace(/&nbsp;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/\s+/g, " ")
  .trim();

const htmlHeading = (html) => {
  const match = String(html || "").match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i);
  return match ? plain(match[1]) : "";
};

export const buildSlideOutline = (slides = []) => slides.map((slide, index) => {
  const title = plain(slide?.title)
    || plain(slide?.question?.prompt)
    || htmlHeading(slide?.html)
    || plain(slide?.html).slice(0, 80);
  return {
    index,
    title: (title || `Slide ${index + 1}`).slice(0, 80),
    question: Boolean(slide?.question),
  };
});
