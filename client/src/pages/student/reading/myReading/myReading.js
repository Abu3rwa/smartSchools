import { chapterStatus } from '../ReadingViewPage/book/chapterStatus.js';

const timeOf = (value) => {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? Infinity : time;
};

// Array sort is stable, so chapters due on the same day stay in book order.
const bySoonest = (field) => (a, b) => {
  const [left, right] = [timeOf(a[field]), timeOf(b[field])];
  return left === right ? 0 : left - right;
};

/** A saved place on this device also means the student opened the chapter. */
export const statusOf = (chapter, place = null) => {
  const status = chapterStatus(chapter);
  return status === 'new' && place ? 'inProgress' : status;
};

const partsLeft = (chapter) => Boolean(chapter.fluency?.enabled)
  && Number(chapter.fluency.partsDone) < Number(chapter.fluency.parts);

/**
 * The one chapter to show first: one in progress, then the unfinished one due soonest,
 * then the oldest new one. When all are finished, one that still has parts to read aloud.
 */
export const pickKeepReading = (chapters = [], placeOf = () => null) => {
  const open = chapters.filter((chapter) => !chapter.locked && chapter.text?._id);
  const unfinished = open.filter((chapter) => !chapter.completed);
  if (unfinished.length) {
    const started = unfinished.filter((chapter) => statusOf(chapter, placeOf(chapter)) === 'inProgress');
    const [chapter] = [...(started.length ? started : unfinished)].sort(bySoonest('dueDate'));
    return { kind: started.length ? 'continue' : 'start', chapter };
  }
  if (open.length) {
    const chapter = open.find(partsLeft) || null;
    return { kind: chapter ? 'readAloud' : 'finished', chapter };
  }
  const [next] = chapters.filter((chapter) => chapter.locked).sort(bySoonest('publishAt'));
  return { kind: next ? 'waiting' : 'empty', chapter: next || null };
};

/**
 * The steps this chapter really has. A step is done only when the server says so, and
 * the first one that is not done is the current one.
 */
export const readingSteps = (chapter) => {
  const finished = Boolean(chapter?.completed);
  const counts = chapter?.questionCounts || {};
  const steps = [{ id: 'read', done: finished || Boolean(chapter?.readingGate?.readFinishedAt) }];
  if (Number(counts.criticalThinking) > 0) {
    steps.push({ id: 'think', done: finished, count: Number(counts.criticalThinking) });
  }
  if (Number(counts.comprehension) > 0) {
    steps.push({ id: 'check', done: finished, count: Number(counts.comprehension) });
  }
  if (chapter?.fluency?.enabled && Number(chapter.fluency.parts) > 0) {
    const total = Number(chapter.fluency.parts);
    const partsDone = Math.min(total, Number(chapter.fluency.partsDone) || 0);
    steps.push({ id: 'aloud', done: partsDone >= total, partsDone, total });
  }
  const current = steps.find((step) => !step.done);
  return steps.map((step) => ({ ...step, current: step === current }));
};

export const hasQuestions = (chapter) => {
  const counts = chapter?.questionCounts || {};
  return (Number(counts.comprehension) || 0) + (Number(counts.criticalThinking) || 0) > 0;
};

export const isPastDue = (dueDate, now = Date.now()) => {
  const time = timeOf(dueDate);
  if (time === Infinity) return false;
  // Due dates are days, so a reading is late only when its day is over.
  const end = new Date(time);
  end.setHours(23, 59, 59, 999);
  return end.getTime() < now;
};

export const storyPath = (chapter) =>
  `/portal/reading/view/${chapter.text._id}?assignmentId=${encodeURIComponent(chapter._id)}`;

export const readAloudPath = (chapter) => `/portal/reading/${chapter._id}/practice`;
