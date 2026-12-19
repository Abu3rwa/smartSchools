// Phase 4 of the live lessons plan: duplicate a lesson, start a reteach draft from what the class
// missed, keep good questions in a question bank, and a note from the last session.

import mongoose from "mongoose";
import LiveLesson from "../models/LiveLesson.js";
import LiveQuestionBankItem from "../models/LiveQuestionBankItem.js";
import LiveResponse from "../models/LiveResponse.js";
import LiveSession from "../models/LiveSession.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { LIVE_LESSON_BUILDER } from "../config/liveLessonBuilderConfig.js";
import createLiveLessonDraft from "../services/liveLessonBuilderDraftService.js";
import { validateLiveQuestion } from "../services/liveLessonQuestionService.js";
import {
  buildLastSessionCard,
  buildLessonCopy,
  buildReteachSourceText,
  pickReteachQuestions,
  questionBankKey,
  questionBankSearchText,
  summarizeQuestionResults,
} from "../services/liveLessonPrepService.js";
import { findOwnedSession } from "./liveLessonController.js";
import { liveGatewayCapacity } from "../realtime/liveLessonsGateway.js";

const validId = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));
const BANK_PAGE_SIZE = 50;
const BANK_MAX_ITEMS = 2000;

const ownLesson = (req, id, projection) => LiveLesson.findOne({
  _id: id,
  school: req.schoolId,
  ownerId: req.user._id,
}).select(projection || undefined);

const sessionResults = async (req, session) => {
  const responses = await LiveResponse.find({ school: req.schoolId, sessionId: session._id })
    .select("slideId selectedOptionId response text isCorrect")
    .lean();
  return summarizeQuestionResults(session.lessonSnapshot?.slides || [], responses);
};

/** POST /lessons/:id/duplicate — a full copy the teacher owns, opened next for editing. */
export const duplicateLiveLesson = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid lesson ID." });
  const lesson = await ownLesson(req, req.params.id);
  if (!lesson) return res.status(404).json({ success: false, message: "Lesson not found." });
  const copy = await LiveLesson.create(buildLessonCopy(lesson, {
    ownerId: req.user._id,
    title: req.body?.title,
  }));
  return res.status(201).json({ success: true, data: { lesson: { _id: copy._id, title: copy.title } } });
});

/**
 * POST /sessions/:id/reteach-draft — opens a builder draft whose source text lists the ideas the
 * class missed. Nothing is generated here, so no AI credit is spent until the teacher builds it.
 */
export const createReteachDraft = asyncHandler(async (req, res) => {
  const session = await findOwnedSession(req, res);
  if (!session) return;
  const questions = pickReteachQuestions(await sessionResults(req, session));
  if (!questions.length) {
    return res.status(422).json({
      success: false,
      code: "NOTHING_TO_RETEACH",
      message: "Every marked question was answered well, so there is nothing to reteach.",
    });
  }
  const snapshot = session.lessonSnapshot || {};
  const lessonTitle = String(snapshot.title || "Live lesson");
  const draft = await createLiveLessonDraft({
    schoolId: req.schoolId,
    ownerId: req.user._id,
    setup: {
      title: `Reteach: ${lessonTitle}`.slice(0, LIVE_LESSON_BUILDER.titleMax),
      grade: String(snapshot.grade || "").slice(0, 80),
      subjectText: String(snapshot.subject || "").slice(0, 120),
      language: String(snapshot.language || "").toLowerCase() === "ar" ? "ar" : "en",
      slideCount: Math.min(LIVE_LESSON_BUILDER.maxSlides, 4 + questions.length),
      questionCount: Math.min(10, Math.max(3, questions.length * 2)),
      questionKinds: [...new Set(questions.map((question) => question.kind).filter(Boolean))],
      pastedText: buildReteachSourceText({
        lessonTitle,
        subject: snapshot.subject,
        grade: snapshot.grade,
        questions,
      }).slice(0, LIVE_LESSON_BUILDER.maxSourceChars),
    },
  });
  return res.status(201).json({
    success: true,
    data: {
      draftId: String(draft._id),
      questions: questions.map(({ slideId, index, title, percentCorrect }) => ({ slideId, index, title, percentCorrect })),
    },
  });
});

/** PATCH /sessions/:id/note — the teacher's note for next time. */
export const updateLiveSessionNote = asyncHandler(async (req, res) => {
  const session = await findOwnedSession(req, res);
  if (!session) return;
  const note = String(req.body?.note ?? "").replace(/\s+\n/g, "\n").trim();
  if (note.length > 1000) {
    return res.status(400).json({ success: false, message: "Keep the note under 1,000 characters." });
  }
  await LiveSession.updateOne({ _id: session._id, school: req.schoolId }, { $set: { teacherNote: note } });
  return res.json({ success: true, data: { note } });
});

/** GET /lessons/:id/last-session — the note and weak slides from the last ended session. */
export const getLastLiveSessionCard = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid lesson ID." });
  const lesson = await ownLesson(req, req.params.id, "_id");
  if (!lesson) return res.status(404).json({ success: false, message: "Lesson not found." });
  const session = await LiveSession.findOne({
    school: req.schoolId,
    lessonId: lesson._id,
    teacherId: req.user._id,
    status: "ended",
  })
    .sort({ endedAt: -1, createdAt: -1 })
    .select("_id endedAt teacherNote lessonSnapshot.slides")
    .lean();
  if (!session) return res.json({ success: true, data: { card: null } });
  const card = buildLastSessionCard({ session, rows: await sessionResults(req, session) });
  return res.json({ success: true, data: { card: card.note || card.weakSlides.length ? card : null } });
});

/** GET /question-bank?q= — the teacher's saved questions, newest first. */
export const listQuestionBank = asyncHandler(async (req, res) => {
  const query = { school: req.schoolId, ownerId: req.user._id };
  const search = String(req.query?.q || "").trim().slice(0, 80);
  if (search) {
    query.searchText = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }
  if (req.query?.kind) query.kind = String(req.query.kind).slice(0, 40);
  const page = Math.max(1, Math.trunc(Number(req.query?.page) || 1));
  const items = await LiveQuestionBankItem.find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * BANK_PAGE_SIZE)
    .limit(BANK_PAGE_SIZE + 1)
    .select("title subject grade kind question explanation sourceLessonId createdAt")
    .lean();
  return res.json({
    success: true,
    data: { items: items.slice(0, BANK_PAGE_SIZE), hasMore: items.length > BANK_PAGE_SIZE, page },
  });
});

/**
 * POST /question-bank { question, title?, subject?, grade?, lessonId? } — keeps a copy of the
 * question as it stands in the editor, saved or not. Saving the same question again updates the
 * saved copy instead of adding a second one.
 */
export const saveToQuestionBank = asyncHandler(async (req, res) => {
  const raw = req.body?.question;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return res.status(400).json({ success: false, message: "Send the question to save." });
  }
  const question = JSON.parse(JSON.stringify(raw));
  // A standard tag belongs to the source lesson's subject; the bank keeps the question without it.
  delete question.standardId;
  const errors = validateLiveQuestion(question);
  if (errors?.length) {
    return res.status(400).json({ success: false, message: "That question can't be saved as it is.", errors });
  }
  if (JSON.stringify(question).length > 60000) {
    return res.status(400).json({ success: false, message: "That question is too large to save." });
  }
  const lessonId = validId(req.body?.lessonId) ? req.body.lessonId : null;
  const lesson = lessonId ? await ownLesson(req, lessonId, "_id subject grade") : null;
  const count = await LiveQuestionBankItem.countDocuments({ school: req.schoolId, ownerId: req.user._id });
  if (count >= BANK_MAX_ITEMS) {
    return res.status(409).json({ success: false, message: `The question bank holds ${BANK_MAX_ITEMS} questions. Delete a few to save more.` });
  }
  const title = String(req.body?.title || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const item = await LiveQuestionBankItem.findOneAndUpdate(
    {
      school: req.schoolId,
      ownerId: req.user._id,
      sourceLessonId: lesson?._id || null,
      questionKey: questionBankKey(question),
    },
    {
      $set: {
        title,
        subject: String(req.body?.subject || lesson?.subject || "").trim().slice(0, 120),
        grade: String(req.body?.grade || lesson?.grade || "").trim().slice(0, 80),
        kind: question.kind,
        question,
        explanation: String(question.explanation || "").slice(0, 2000),
        searchText: questionBankSearchText(question, title),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  return res.status(201).json({ success: true, data: { item } });
});

/** DELETE /question-bank/:itemId */
export const deleteQuestionBankItem = asyncHandler(async (req, res) => {
  if (!validId(req.params.itemId)) return res.status(400).json({ success: false, message: "Invalid question ID." });
  const result = await LiveQuestionBankItem.deleteOne({
    _id: req.params.itemId,
    school: req.schoolId,
    ownerId: req.user._id,
  });
  if (!result.deletedCount) return res.status(404).json({ success: false, message: "Question not found." });
  return res.json({ success: true });
});

/**
 * GET /capacity?sessionId= — how many classes are live on this server against its limit, so a
 * teacher about to start is warned when the server is full. The teacher's own waiting room does
 * not count against them.
 */
export const getLiveCapacity = asyncHandler(async (req, res) => {
  const sessionId = validId(req.query?.sessionId) ? String(req.query.sessionId) : "";
  const { classes, maxClasses, full } = liveGatewayCapacity({ excludeSessionId: sessionId });
  return res.json({ success: true, data: { classes, maxClasses, full } });
});
