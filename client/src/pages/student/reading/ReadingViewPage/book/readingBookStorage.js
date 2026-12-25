const VIEW_MODE_KEY = 'gb.reading.viewMode';
const LAST_PAGE_PREFIX = 'gb.reading.lastPage.';

const read = (key) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key, value) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or a full quota should not break the book.
  }
};

export const readViewMode = () => (read(VIEW_MODE_KEY) === 'list' ? 'list' : 'book');

export const writeViewMode = (mode) => write(VIEW_MODE_KEY, mode === 'list' ? 'list' : 'book');

export const readLastPage = (assignmentId) => {
  if (!assignmentId) return null;
  const raw = read(`${LAST_PAGE_PREFIX}${assignmentId}`);
  if (raw === null || raw === '') return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : null;
};

export const writeLastPage = (assignmentId, pageIndex) => {
  if (!assignmentId || !Number.isInteger(pageIndex) || pageIndex < 0) return;
  write(`${LAST_PAGE_PREFIX}${assignmentId}`, String(pageIndex));
};

// Chromebooks are shared, so a student's place carries their id. It also keeps the
// number of pages, because the page alone cannot say "Page 2 of 6".
const placeKey = (assignmentId, studentId) => `${LAST_PAGE_PREFIX}${assignmentId}.${studentId}`;

/** The student's place on this device: { page, total }, page counted from 1, or null. */
export const readReadingPlace = (assignmentId, studentId) => {
  if (!assignmentId || !studentId) return null;
  const [page, total] = String(read(placeKey(assignmentId, studentId)) || '').split('/').map(Number);
  if (!Number.isInteger(page) || !Number.isInteger(total) || page < 1 || page > total) return null;
  return { page, total };
};

export const writeReadingPlace = (assignmentId, studentId, { page, total } = {}) => {
  if (!assignmentId || !studentId) return;
  if (!Number.isInteger(page) || !Number.isInteger(total) || page < 1 || page > total) return;
  write(placeKey(assignmentId, studentId), `${page}/${total}`);
};

const TEXT_SIZE_KEY = 'gb.reading.textSize';

export const readTextSize = () => read(TEXT_SIZE_KEY);

export const writeTextSize = (size) => write(TEXT_SIZE_KEY, String(size));
