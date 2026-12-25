// Answers a student has not sent yet, kept on this device so a refresh or a
// lost connection never loses them. Chromebooks are shared, so every draft
// belongs to one student, and logging out removes them all.
const PREFIX = 'answerDraft:';

const getWindowStorage = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

const keyOf = (studentId, attemptId) => `${PREFIX}${studentId}:${attemptId}`;

const isEmpty = (value) => value === null || value === undefined || value === ''
  || (Array.isArray(value) && value.length === 0);

/** `question` guards a draft that has no attempt yet: it only fits the same question. */
export const readDraft = ({ studentId, attemptId, question = '' }, storage = getWindowStorage()) => {
  if (!studentId || !attemptId || !storage) return null;
  try {
    const saved = JSON.parse(storage.getItem(keyOf(studentId, attemptId)) || 'null');
    if (!saved || (question && saved.question !== question)) return null;
    return saved.value ?? null;
  } catch {
    return null;
  }
};

export const writeDraft = ({ studentId, attemptId, question = '' }, value, storage = getWindowStorage()) => {
  if (!studentId || !attemptId || !storage) return;
  try {
    if (isEmpty(value)) storage.removeItem(keyOf(studentId, attemptId));
    else storage.setItem(keyOf(studentId, attemptId), JSON.stringify({ question, value }));
  } catch {
    // A full or blocked storage must never break answering.
  }
};

export const clearDraft = (place, storage = getWindowStorage()) => writeDraft(place, null, storage);

export const clearAllDrafts = (storage = getWindowStorage()) => {
  if (!storage) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    keys.filter((key) => key?.startsWith(PREFIX)).forEach((key) => storage.removeItem(key));
  } catch {
    // ignore
  }
};
