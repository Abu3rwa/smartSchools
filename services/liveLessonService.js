import mongoose from "mongoose";
import { clearTimeout, setTimeout } from "node:timers";
import logger from "../utils/logger.js";

import LiveGroup from "../models/LiveGroup.js";
import LiveResponse from "../models/LiveResponse.js";
import LiveSession from "../models/LiveSession.js";
import LiveSessionEvent from "../models/LiveSessionEvent.js";
import Student from "../models/Student.js";
import { parseBooleanEnv } from "../config/booleanEnv.js";
import { TUTOR_SOURCE_MAX_CHARS } from "./tutorSourceCore.js";
import {
  buildLiveStudentQuestion,
  buildLiveStudentReview,
  buildLiveTeacherAnswer,
  resolveLiveQuestionForStudent,
} from "./liveLessonQuestionService.js";
import { buildSlideOutline } from "./liveAnswerSummaryService.js";

export const studentEnrollmentFilter = (classId, userId) => ({
  user: userId,
  $or: [{ currentClass: classId }, { enrolledClasses: classId }],
});

export const isStudentEnrolled = async (classId, userId) =>
  Boolean(await Student.exists(studentEnrollmentFilter(classId, userId)));

export const listEnrolledUserIds = async (classId) => {
  const students = await Student.find({
    $or: [{ currentClass: classId }, { enrolledClasses: classId }],
  })
    .select("user")
    .lean();
  return new Set(students.map((student) => String(student.user)));
};

const participantsOf = (session) =>
  (session?.participantIds?.length ? new Set(Array.from(session.participantIds, String)) : null);

export const isForChosenStudents = (session) => participantsOf(session) !== null;

/** Sessions this student may see: the whole class's, and those they were chosen for. */
export const openToStudentFilter = (userId) => ({
  $or: [{ "participantIds.0": { $exists: false } }, { participantIds: userId }],
});

/**
 * May this student join? The one rule behind the pop-up, the code, the link, the live
 * connection and replays: in the class, and chosen when the session is only for some students.
 */
export const mayStudentJoin = async (session, userId) => {
  const participants = participantsOf(session);
  if (participants && !participants.has(String(userId))) return false;
  return isStudentEnrolled(session.classId, userId);
};

/** Everyone who may join, as User ids. */
export const listAllowedUserIds = async (session) => {
  const enrolled = await listEnrolledUserIds(session.classId);
  const participants = participantsOf(session);
  return participants ? new Set([...enrolled].filter((userId) => participants.has(userId))) : enrolled;
};

/** The student list saved on a session: reports and billing count exactly these students. */
export const buildSessionRoster = async (session) => {
  const participants = participantsOf(session);
  return (await listClassStudents(session.classId))
    .map((student) => ({
      studentId: String(student.user?._id || ""),
      name: `${student.firstName} ${student.lastName}`.trim(),
    }))
    .filter((student) => student.studentId && (!participants || participants.has(student.studentId)));
};

export const listClassStudents = async (classId) =>
  Student.find({
    $or: [{ currentClass: classId }, { enrolledClasses: classId }],
  })
    .select("user firstName lastName")
    .populate("user", "_id")
    .lean();

export const getSessionStudents = async (session) => {
  if (session.rosterCapturedAt && Array.isArray(session.rosterSnapshot)) {
    return session.rosterSnapshot.map((student) => ({
      studentId: String(student.studentId),
      name: student.name || "Student",
    }));
  }
  return buildSessionRoster(session);
};

export const liveEventActorRole = (role) =>
  ["teacher", "admin", "department_principal"].includes(role) ? "teacher" : role;

/**
 * One shuffle per session slide and level: the authored order never reaches a browser, while every
 * student in a level sees the same layout so the teacher can talk the class through it.
 */
export const liveQuestionSeed = (session, slide, groupId) =>
  `${session._id}:${slide._id}:${groupId || "class"}`;

export const groupIdsByStudent = async (session, studentIds = []) => {
  const wanted = studentIds.length ? new Set(studentIds.map(String)) : null;
  const groups = await LiveGroup.find({ school: session.school, classId: session.classId })
    .select("_id studentIds")
    .lean();
  const byStudent = new Map();
  for (const group of groups) {
    for (const studentId of group.studentIds || []) {
      const key = String(studentId);
      if (!wanted || wanted.has(key)) byStudent.set(key, String(group._id));
    }
  }
  return byStudent;
};

export const groupIdForStudent = async (session, studentId) =>
  (await groupIdsByStudent(session, [studentId])).get(String(studentId)) || null;

export const resolveLiveSessionSubjectId = (lesson, classSubjects = []) => {
  const assignedSubjectIds = new Set(classSubjects
    .map((assignment) => String(assignment.subject?._id || assignment.subject || ""))
    .filter(Boolean));
  if (lesson.subjectId && assignedSubjectIds.has(String(lesson.subjectId))) {
    return String(lesson.subjectId);
  }

  const normalizedLessonSubject = String(lesson.subject || "").trim().toLowerCase();
  if (!normalizedLessonSubject) return null;
  const matchingSubjectIds = new Set(classSubjects
    .filter((assignment) => (
      assignment.subject?.name?.trim().toLowerCase() === normalizedLessonSubject
    ))
    .map((assignment) => String(assignment.subject?._id || assignment.subject || ""))
    .filter(Boolean));
  return matchingSubjectIds.size === 1 ? [...matchingSubjectIds][0] : null;
};

// When each question last opened, kept in memory so grading an answer's speed doesn't need an
// event read per answer. A miss (another process, a restart) falls back to the event log.
const QUESTION_OPENED_MAX = 5000;
const questionOpenedAt = new Map();
const questionOpenedKey = (sessionId, slideId) => `${sessionId}:${slideId}`;

export const recentQuestionOpenedAt = (sessionId, slideId) =>
  questionOpenedAt.get(questionOpenedKey(sessionId, slideId)) || null;

export const appendLiveEvent = async (session, type, actor, payload = {}, at = new Date()) => {
  const updated = await LiveSession.findOneAndUpdate(
    { _id: session._id, school: session.school },
    { $inc: { eventSeq: 1 } },
    { new: true },
  );
  if (!updated) throw new Error("Live session disappeared while recording an event.");
  session.eventSeq = updated.eventSeq;
  // The database counter is the only source of event numbers. Without this, a later save of this
  // document writes its older number back over answers counted meanwhile, and the next event
  // collides with an existing one.
  if (typeof session.unmarkModified === "function") session.unmarkModified("eventSeq");
  if (type === "question:opened" && payload?.slideId) {
    const key = questionOpenedKey(session._id, payload.slideId);
    questionOpenedAt.delete(key);
    questionOpenedAt.set(key, at);
    if (questionOpenedAt.size > QUESTION_OPENED_MAX) questionOpenedAt.delete(questionOpenedAt.keys().next().value);
  }
  const offsetMs = Math.max(0, at.getTime() - (session.startedAt || session.createdAt).getTime());
  return LiveSessionEvent.create({
    school: session.school,
    sessionId: session._id,
    seq: updated.eventSeq,
    type,
    at,
    offsetMs,
    actor: { role: liveEventActorRole(actor.role), userId: actor.userId },
    payload,
  });
};

// Answers arrive in bursts (a class answering at once), so their log entries are written together:
// one counter update and one insert for every batch instead of two round trips per answer.
const EVENT_BATCH_MS = 250;
const EVENT_BATCH_MAX = 100;
const eventBatches = new Map();

const flushLiveEventBatch = async (key) => {
  const batch = eventBatches.get(key);
  if (!batch) return;
  eventBatches.delete(key);
  clearTimeout(batch.timer);
  const { session, events } = batch;
  try {
    const updated = await LiveSession.findOneAndUpdate(
      { _id: session._id, school: session.school },
      { $inc: { eventSeq: events.length } },
      { new: true, projection: { eventSeq: 1 } },
    );
    if (!updated) return;
    const first = updated.eventSeq - events.length + 1;
    const start = (session.startedAt || session.createdAt).getTime();
    await LiveSessionEvent.insertMany(events.map((event, index) => ({
      school: session.school,
      sessionId: session._id,
      seq: first + index,
      type: event.type,
      at: event.at,
      offsetMs: Math.max(0, event.at.getTime() - start),
      actor: { role: liveEventActorRole(event.actor.role), userId: event.actor.userId },
      payload: event.payload,
    })), { ordered: false });
  } catch (error) {
    logger.error("live_event_batch_failed", { sessionId: key, count: events.length, error: error?.message || String(error) });
  }
};

/** Logs an event without waiting for it; used for answers, whose order inside a burst is kept. */
export const queueLiveEvent = (session, type, actor, payload = {}, at = new Date()) => {
  const key = String(session._id);
  let batch = eventBatches.get(key);
  if (!batch) {
    batch = {
      session: { _id: session._id, school: session.school, startedAt: session.startedAt, createdAt: session.createdAt },
      events: [],
      timer: setTimeout(() => void flushLiveEventBatch(key), EVENT_BATCH_MS),
    };
    batch.timer.unref?.();
    eventBatches.set(key, batch);
  }
  batch.events.push({ type, actor, payload, at });
  if (batch.events.length >= EVENT_BATCH_MAX) void flushLiveEventBatch(key);
};

/** Writes any queued events for a session now, before something that reads the log. */
export const flushLiveEvents = (sessionId) => flushLiveEventBatch(String(sessionId));

// Any field that carries the answer key, whatever kind the question is.
const TEACHER_ONLY_SLIDE_FIELDS = [
  "correctOptionId",
  "correctOptionIds",
  "correctAnswer",
  "matchingPairs",
  "blanks",
  "numericRule",
  "orderingKey",
  "criteria",
  "explanation",
  // A standards tag is teacher-only metadata; it must never reach a student payload.
  "standardId",
];

export const safeSlide = (slide) => {
  if (!slide) return null;
  const serialized = typeof slide.toObject === "function" ? slide.toObject() : { ...slide };
  delete serialized.speakerNotes;
  // A levelled variant is only meaningful to the group it was written for, and its key would be
  // readable by any student who opened the payload.
  delete serialized.variants;
  if (serialized.question) {
    const safeQuestion = { ...serialized.question };
    TEACHER_ONLY_SLIDE_FIELDS.forEach((field) => {
      delete safeQuestion[field];
    });
    serialized.question = safeQuestion;
  }
  return serialized;
};

export const sanitizeStudentReplayEvents = (events) => events
  .filter((event) => [
    "session:started",
    "session:paused",
    "session:resumed",
    "session:ended",
    "slide:changed",
    "slide:hidden",
    "question:opened",
    "question:closed",
    "results:revealed",
    "students:fullscreen",
    "students:fullscreen-exited",
  ].includes(event.type))
  .map((event) => ({
    seq: event.seq,
    type: event.type,
    at: event.at,
    offsetMs: event.offsetMs,
    actor: { role: "teacher" },
    payload: {
      ...(event.payload?.slideId ? { slideId: event.payload.slideId } : {}),
      ...(Number.isInteger(event.payload?.index) ? { index: event.payload.index } : {}),
      ...(typeof event.payload?.hidden === "boolean" ? { hidden: event.payload.hidden } : {}),
      ...(typeof event.payload?.enabled === "boolean" ? { enabled: event.payload.enabled } : {}),
    },
  }));

const STAFF_ROLES = ["teacher", "admin", "department_principal"];

/**
 * Everything about a session that is identical for every viewer, split out so a
 * broadcast can build it once and overlay the two per-student fields. A student viewer gets the
 * question levelled for their group, shuffled for that group, and with the key removed.
 */
export const buildSharedState = (session, viewer = null) => {
  const slides = session.lessonSnapshot?.slides || [];
  const slide = slides[session.currentSlideIndex] || null;
  const question = viewer
    ? resolveLiveQuestionForStudent(slide, viewer.groupId)
    : slide?.question || null;
  const viewSlide = viewer && question && slide
    ? {
      ...(typeof slide.toObject === "function" ? slide.toObject() : slide),
      question: buildLiveStudentQuestion(question, liveQuestionSeed(session, slide, viewer.groupId)),
    }
    : slide;
  const questionRevealed = Boolean(
    viewSlide && session.revealedSlideIds.includes(String(viewSlide._id)),
  );
  return {
    slide,
    question,
    questionRevealed,
    // The teacher's slide strip; students never get the outline of slides still to come.
    outline: viewer ? null : buildSlideOutline(slides),
    // What the question on screen is worth, for the score a student sees after release.
    maxMarks: Number((session.questionMarks || []).find((row) => String(row.slideId) === String(slide?._id))?.maxMarks) || 1,
    state: {
      sessionId: String(session._id),
      status: session.status,
      startedAt: session.startedAt || null,
      timerDurationMinutes: session.timerDurationMinutes || 0,
      paused: Boolean(session.paused),
      pausedAt: session.pausedAt || null,
      totalPausedMs: Number(session.totalPausedMs) || 0,
      currentSlideIndex: session.currentSlideIndex,
      totalSlides: slides.length,
      slideHidden: session.slideHidden,
      studentsFullscreen: Boolean(session.studentsFullscreen),
      questionOpen: session.questionOpen,
      // Students may change an answer until the teacher releases the results.
      allowAnswerChange: session.allowAnswerChange !== false,
      questionEndsAt: session.questionOpen && session.questionTimer?.endsAt
        && String(session.questionTimer.slideId) === String(slide?._id)
        ? session.questionTimer.endsAt
        : null,
      // Read-only source chip data; the lesson text never travels with it.
      sourceMeta: session.lessonSnapshot?.sourceMeta || null,
      slide: safeSlide(viewSlide),
      myAnswer: null,
      revealed: Boolean(questionRevealed && question),
    },
  };
};

export const applyStudentAnswer = (shared, answer) => ({
  ...shared.state,
  myAnswer: answer
    ? {
      ...(answer.selectedOptionId ? { selectedOptionId: answer.selectedOptionId } : {}),
      ...(answer.response === null || answer.response === undefined ? {} : { response: answer.response }),
      ...(answer.text ? { text: answer.text } : {}),
    }
    : null,
  // After release every student sees the teacher's explanation, answered or not.
  ...(shared.questionRevealed && shared.question?.explanation
    ? { myExplanation: String(shared.question.explanation).slice(0, 2000) }
    : {}),
  ...(shared.questionRevealed && answer && answer.score !== null && answer.score !== undefined
    ? { myMarks: { earned: Math.round(Number(answer.score) * (shared.maxMarks || 1) * 100) / 100, max: shared.maxMarks || 1 } }
    : {}),
  ...(shared.questionRevealed && answer
    ? {
      myIsCorrect: answer.isCorrect ?? null,
      ...(answer.score === null || answer.score === undefined ? {} : { myScore: answer.score }),
      ...(() => {
        const review = buildLiveStudentReview(shared.question, answer);
        return review ? { myReview: review } : {};
      })(),
    }
    : {}),
  ...(answer?.grade?.released && answer?.grade?.feedback
    ? { myGrade: { marks: answer.grade.marks, maxMarks: answer.grade.maxMarks, feedback: answer.grade.feedback } }
    : {}),
});

export const applyStaffExtras = (shared, roster, answerSummary = undefined) => ({
  ...shared.state,
  teacherAnswer: buildLiveTeacherAnswer(shared.question),
  // Notes are stripped from every student payload by safeSlide; staff read them here.
  speakerNotes: String(shared.slide?.speakerNotes || "").slice(0, 4000),
  slideOutline: shared.outline || [],
  ...(answerSummary !== undefined ? { answerSummary } : {}),
  // The teacher runs one lesson but marks several levels, so each level's key travels with it.
  ...(shared.slide?.variants?.length
    ? {
      levelAnswers: shared.slide.variants.map((variant) => ({
        groupId: String(variant.groupId),
        teacherAnswer: buildLiveTeacherAnswer(variant.question),
      })),
    }
    : {}),
  ...(roster ? { roster } : {}),
});

export const getStateForUser = async (session, user) => {
  if (user.role === "student") {
    const slide = (session.lessonSnapshot?.slides || [])[session.currentSlideIndex] || null;
    const shared = buildSharedState(session, {
      groupId: slide?.variants?.length ? await groupIdForStudent(session, user._id) : null,
    });
    const existingAnswer = shared.slide
      ? await LiveResponse.findOne({
          sessionId: session._id,
          studentId: user._id,
          slideId: String(shared.slide._id),
        })
          .select("selectedOptionId response text isCorrect score grade")
          .lean()
      : null;
    return applyStudentAnswer(shared, existingAnswer);
  }
  const shared = buildSharedState(session);
  if (!STAFF_ROLES.includes(user.role)) return { ...shared.state };

  const roster = (await getSessionStudents(session)).map(({ studentId, name }) => ({
    studentId: String(studentId),
    name,
    presence: "not_joined",
  }));
  return applyStaffExtras(shared, roster);
};

export const formatRoster = (students, presenceMap = new Map()) =>
  students.map((student) => ({
    studentId: String(student.user?._id || student.studentId || ""),
    name: student.name || `${student.firstName || ""} ${student.lastName || ""}`.trim(),
    presence: presenceMap.get(String(student.user?._id || student.studentId || "")) || "not_joined",
  }));

/* ------------------------------------------------------------------ */
/* Lessons to review (S4)                                              */
/* ------------------------------------------------------------------ */

export const liveLessonsOn = () => parseBooleanEnv(process.env.LIVE_LESSONS_ENABLED);

/** Every way a lesson cannot be reviewed answers with the same not-found. */
const reviewLessonError = () => Object.assign(
  new Error("That lesson is not available to review."),
  { statusCode: 404, code: "HOMEWORK_LESSON_NOT_FOUND", expose: true },
);

const cleanText = (value) => String(value ?? "")
  .replace(/<[^>]*>/g, " ")
  .replace(/&nbsp;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/&lt;/gi, "<")
  .replace(/&gt;/gi, ">")
  .replace(/&quot;/gi, '"')
  .replace(/&#39;/gi, "'")
  .replace(/\s+/g, " ")
  .trim();

/** One slide's student-visible words; safeSlide has already removed every key field. */
export const reviewSlideText = (slide) => {
  if (!slide) return "";
  const lines = [];
  if (slide.title) lines.push(cleanText(slide.title));
  if (slide.body) lines.push(cleanText(slide.body));
  if (slide.html) lines.push(cleanText(slide.html));
  const examples = (Array.isArray(slide.examples) ? slide.examples : [])
    .map(cleanText)
    .filter(Boolean);
  if (examples.length) lines.push(`Examples: ${examples.join("; ")}`);
  if (slide.question?.prompt) {
    lines.push(`Question: ${cleanText(slide.question.prompt)}`);
    const options = (Array.isArray(slide.question.options) ? slide.question.options : [])
      .map((row) => cleanText(row?.text))
      .filter(Boolean);
    if (options.length) lines.push(`Choices: ${options.join(" | ")}`);
    const items = (Array.isArray(slide.question.orderingItems) ? slide.question.orderingItems : [])
      .map((row) => cleanText(row?.text))
      .filter(Boolean);
    if (items.length) lines.push(`Items: ${items.join(" | ")}`);
    if (slide.question.guidance) lines.push(`Guidance: ${cleanText(slide.question.guidance)}`);
    if (Number(slide.question.minWords) > 0) lines.push(`Write at least ${Number(slide.question.minWords)} words.`);
    if (Number(slide.question.maxWords) > 0) lines.push(`Write at most ${Number(slide.question.maxWords)} words.`);
  }
  return lines.join("\n");
};

/**
 * The title and the student-visible words of a finished lesson, in slide
 * order. Slides are read through safeSlide, so a teacher's notes, a level
 * variant and every answer key are gone before this text can reach a prompt.
 */
export const lessonReviewText = (session) => {
  const title = String(session?.lessonSnapshot?.title || "").trim();
  const slides = (session?.lessonSnapshot?.slides || []).map(safeSlide);
  const parts = title ? [title] : [];
  let questionCount = 0;
  let length = title.length;
  for (const slide of slides) {
    if (slide?.question?.prompt) questionCount += 1;
    if (length > TUTOR_SOURCE_MAX_CHARS * 2) continue;
    const chunk = reviewSlideText(slide);
    if (!chunk) continue;
    parts.push(chunk);
    length += chunk.length + 2;
  }
  return { title, text: parts.join("\n\n"), slideCount: slides.length, questionCount };
};

/** The student's own finished lessons whose teacher shares the replay. */
export const listReviewLessons = async ({ schoolId, user }) => {
  if (!liveLessonsOn()) return [];
  const student = await Student.findOne({ school: schoolId, user: user._id })
    .select("currentClass enrolledClasses")
    .lean();
  const classIds = [...new Set([
    student?.currentClass,
    ...(student?.enrolledClasses || []),
  ].filter(Boolean).map(String))];
  const enrolled = [];
  for (const classId of classIds) {
    if (await isStudentEnrolled(classId, user._id)) enrolled.push(classId);
  }
  if (!enrolled.length) return [];

  const rows = await LiveSession.find({
    school: schoolId,
    classId: { $in: enrolled },
    status: "ended",
    replayAvailable: true,
    ...openToStudentFilter(user._id),
  })
    .sort({ endedAt: -1, _id: -1 })
    .limit(50)
    .select("lessonSnapshot.title classId endedAt")
    .populate("classId", "name grade section")
    .lean();

  return rows.map((row) => ({
    id: String(row._id),
    title: row.lessonSnapshot?.title || "",
    className: row.classId?.name || "",
    endedAt: row.endedAt || null,
  }));
};

/**
 * One lesson the student may review. Another class's lesson, a lesson the
 * teacher has not shared, a live lesson and a switched-off module all answer
 * the same not-found, so the endpoint never reveals what exists.
 */
export const getReviewLesson = async ({ schoolId, user, sessionId }) => {
  if (!liveLessonsOn() || !mongoose.isValidObjectId(sessionId)) throw reviewLessonError();
  const session = await LiveSession.findOne({
    _id: sessionId,
    school: schoolId,
    status: "ended",
    replayAvailable: true,
  })
    .select("lessonSnapshot classId participantIds endedAt")
    .lean();
  if (!session) throw reviewLessonError();
  if (!(await mayStudentJoin(session, user._id))) throw reviewLessonError();
  return {
    origin: String(session._id),
    classId: session.classId,
    subjectName: String(session.lessonSnapshot?.subject || "").trim(),
    ...lessonReviewText(session),
  };
};
