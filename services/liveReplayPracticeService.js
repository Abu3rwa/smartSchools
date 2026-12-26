import { liveQuestionKind, isLiveWrittenKind } from "../constants/liveLessonQuestionKinds.js";
import {
  buildLiveStudentQuestion,
  buildLiveStudentReview,
  gradeLiveAnswer,
  isLiveAnswerEmpty,
  resolveLiveQuestionForStudent,
  sanitizeLiveAnswer,
} from "./liveLessonQuestionService.js";
import { liveQuestionSeed, safeSlide } from "./liveLessonService.js";

/**
 * The lesson a student sees in a replay: the question written for their own level, laid out as it
 * was in the live lesson (shuffled steps and matches, blank ids), with every answer key removed.
 */
export const buildStudentReplaySlides = (session, groupId = null) =>
  (session.lessonSnapshot?.slides || []).map((slide) => {
    const question = resolveLiveQuestionForStudent(slide, groupId);
    if (!question) return safeSlide(slide);
    return safeSlide({
      ...(typeof slide.toObject === "function" ? slide.toObject() : slide),
      question: buildLiveStudentQuestion(question, liveQuestionSeed(session, slide, groupId)),
    });
  });

/**
 * Checks one practice answer given in a replay. It only reads: nothing here touches a model, so a
 * practice answer never becomes a response, a mark, a point or evidence. The key for this one
 * question goes back with the result, after the student has answered. A written answer has no key,
 * so it gets no verdict.
 */
export const checkReplayPracticeAnswer = (session, { slideId, groupId = null, data = {} } = {}) => {
  const slide = (session.lessonSnapshot?.slides || [])
    .find((item) => String(item._id) === String(slideId));
  const question = resolveLiveQuestionForStudent(slide, groupId);
  if (!question) return { error: "NOT_FOUND" };

  const answer = sanitizeLiveAnswer(question, data);
  if (isLiveAnswerEmpty(question, answer)) return { error: "EMPTY" };

  const graded = gradeLiveAnswer(question, answer);
  const score = graded.score === null || graded.score === undefined ? null : Number(graded.score);
  return {
    result: {
      slideId: String(slide._id),
      kind: liveQuestionKind(question),
      written: isLiveWrittenKind(liveQuestionKind(question)),
      answer,
      isCorrect: graded.isCorrect ?? null,
      partlyCorrect: graded.isCorrect === false && score > 0 && score < 1,
      review: buildLiveStudentReview(question, answer),
      explanation: String(question.explanation || "").slice(0, 2000),
    },
  };
};
