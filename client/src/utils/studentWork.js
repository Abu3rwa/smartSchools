// What one row of student work says, and how the list is searched, sorted and
// grouped. Pure, so the dashboard and My work always agree.
import { deriveStudentAssignmentCard } from './studentAssignmentProgress.js';
import { getSupportLockView } from './supportLock.js';
import { formatStandardName, formatStudentTitle } from './standardLabel.js';

// The student has nothing left to do, even if the teacher still has.
const DONE_STATES = new Set([
  'completed', 'mastered', 'graded', 'released', 'submitted', 'late', 'excused',
  'awaiting_release', 'awaiting_review', 'sync_failed', 'closed',
]);
// The states of the "Status" filter, as the server sorts them.
const FINISHED_STATES = new Set(['completed', 'mastered', 'graded', 'released', 'submitted', 'late', 'excused']);
const REVIEW_STATES = new Set(['awaiting_review', 'needs_review', 'sync_failed', 'awaiting_release']);
const DAY_MS = 24 * 60 * 60 * 1000;

export const localeOf = (language = '') => (language.startsWith('ar') ? 'ar-EG' : 'en-GB');

/** "25 December", with the year when it is not this year. The digits are the same in both languages. */
export const dayText = (value, language, { now = new Date(), timeZone } = {}) => {
  const day = new Date(value);
  const yearOf = (date) => date.toLocaleDateString('en-GB', { year: 'numeric', timeZone });
  return day.toLocaleDateString(`${localeOf(language)}-u-nu-latn-ca-gregory`, {
    day: 'numeric', month: 'long', timeZone, ...(yearOf(day) === yearOf(now) ? {} : { year: 'numeric' }),
  });
};

export const PRACTICE_CATEGORY = 'practice';
export const OTHER_CATEGORY = 'other';

const timeOf = (value) => {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(time) ? time : null;
};
const stateOf = (item) => String(item?.studentProgress?.state || item?.status || '');
const startOfDay = (time) => new Date(time).setHours(0, 0, 0, 0);

export const isWorkDone = (item) => DONE_STATES.has(stateOf(item));

/** A server that has not been updated still sends the standard with its code. */
export const skillOf = (item) => item.skill ?? formatStandardName(item.standard);
export const titleOf = (item) => formatStudentTitle(item.title, item.standard);

export const categoryOf = (item) => {
  const category = String(item.gradebookCategory || '').toLowerCase();
  if (category) return category;
  return item.practiceAssignmentId || item.feedType === 'practice' ? PRACTICE_CATEGORY : OTHER_CATEGORY;
};

/** When the work is due, as a text key and a date to put in it. */
export const dueView = (item, now = new Date()) => {
  if (isWorkDone(item)) return null;
  const nowTime = now.getTime();
  const opens = timeOf(item.opensAt);
  const closes = timeOf(item.closesAt);
  if (opens !== null && opens > nowTime) return { key: 'opens', date: opens, blocked: true };
  // Only practice answers are refused after the closing time.
  if (item.practiceAssignmentId && closes !== null && closes < nowTime) {
    return { key: 'closed', date: closes, blocked: true };
  }
  const due = timeOf(item.dueDate);
  if (due === null) return { key: 'none', date: null };
  const days = Math.round((startOfDay(due) - startOfDay(nowTime)) / DAY_MS);
  if (days < 0) return { key: 'was', date: due };
  if (days === 0) return { key: 'today', date: due };
  if (days === 1) return { key: 'tomorrow', date: due };
  return { key: 'on', date: due };
};

/** How far the student is: a text key with numbers, and a bar when it helps. */
export const progressView = (item) => {
  const progress = item.studentProgress || {};
  const practice = item.practiceProgress;
  const bar = (part, whole) => Math.max(0, Math.min(100, Math.round((part / whole) * 100)));

  if (practice?.isComplete && practice.answered > 0) {
    return {
      key: 'correct',
      values: { part: practice.correct, whole: practice.answered },
      percent: bar(practice.correct, practice.answered),
    };
  }
  if (Number.isFinite(progress.score) && progress.maxScore > 0 && isWorkDone(item)) {
    return {
      key: 'marks',
      values: { part: progress.score, whole: progress.maxScore },
      percent: bar(progress.score, progress.maxScore),
    };
  }
  const total = Number(practice ? practice.questionCount : progress.questionLimit) || 0;
  const answered = Number(practice ? practice.answered : progress.answeredCount) || 0;
  if (total > 0 && !isWorkDone(item)) {
    const done = Math.min(answered, total);
    return { key: 'done', values: { part: done, whole: total }, percent: bar(done, total) };
  }
  return { key: null, values: {}, percent: null };
};

/** Everything a row needs besides its words. */
export const buildWorkRow = (item, now = new Date()) => {
  const card = deriveStudentAssignmentCard(item);
  const done = isWorkDone(item);
  const lock = done ? null : getSupportLockView(item.supportLock);
  const due = dueView(item, now);

  let action = card.actionKey
    ? { key: card.actionKey, to: card.destination, external: card.actionType === 'external' }
    : null;
  if (lock) {
    action = lock.canOpen
      ? { key: lock.started ? 'work.continuePractice' : 'work.startPractice', to: lock.practicePath, external: false }
      : null;
  } else if (due?.blocked && card.actionType === 'practice') {
    action = null;
  }

  return {
    id: String(item.id),
    title: titleOf(item),
    skill: skillOf(item),
    subject: item.subject?.name || '',
    category: categoryOf(item),
    statusKey: card.statusKey,
    sync: card.sync,
    done,
    due,
    lock,
    progress: progressView(item),
    action,
  };
};

const byText = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base' });

export const sortWork = (items, sort = 'assignedDate') => {
  const dateFirst = (field, direction) => (a, b) => {
    const left = timeOf(a[field]);
    const right = timeOf(b[field]);
    if (left === right) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return (left - right) * direction;
  };
  const byId = (a, b) => String(b.id).localeCompare(String(a.id));
  const compare = {
    title: (a, b) => byText(titleOf(a), titleOf(b)),
    dueDate: dateFirst('dueDate', 1),
  }[sort] || dateFirst('assignedDate', -1);
  return [...items].sort((a, b) => compare(a, b) || byId(a, b));
};

const matchesState = (item, state, now) => {
  const current = String(item.studentProgress?.state || '');
  if (state === 'completed') return FINISHED_STATES.has(current);
  if (state === 'needs_review') return REVIEW_STATES.has(current);
  if (FINISHED_STATES.has(current)) return false;
  const due = timeOf(item.dueDate);
  const isLater = due !== null && due > now.getTime();
  return state === 'upcoming' ? isLater : !isLater;
};

export const filterWork = (items, { q = '', subject = '', state = '', semester = '', category = '' } = {}, now = new Date()) => {
  const search = q.trim().toLowerCase();
  return items.filter((item) => {
    if (category && categoryOf(item) !== category) return false;
    if (subject && String(item.subject?.id || '') !== subject) return false;
    // Work without a semester belongs to the whole year.
    if (semester && item.semester && String(item.semester) !== String(semester)) return false;
    if (state && !matchesState(item, state, now)) return false;
    if (!search) return true;
    return [titleOf(item), item.subject?.name, skillOf(item), item.assignmentType?.name, categoryOf(item)]
      .join(' ').toLowerCase().includes(search);
  });
};

export const subjectsOf = (items) => {
  const names = new Map();
  for (const { subject } of items) if (subject?.id) names.set(String(subject.id), subject.name || '');
  return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => byText(a.name, b.name));
};

/** The categories the student really has work in, in the gradebook's order. */
export const categoriesOf = (items, configured = []) => {
  const counts = new Map();
  for (const item of items) counts.set(categoryOf(item), (counts.get(categoryOf(item)) || 0) + 1);
  const known = configured.filter(({ key }) => counts.has(key));
  const rest = [...counts.keys()].filter((key) => !known.some((entry) => entry.key === key));
  return [...known, ...rest.map((key) => ({ key }))].map((entry) => ({ ...entry, count: counts.get(entry.key) }));
};

/**
 * Groups for "Show by". Work without a subject or skill comes last, and in
 * every group what is still to do comes before what is done.
 */
export const groupWork = (items, view = 'subject') => {
  const keyOf = {
    subject: (item) => item.subject?.name || '',
    type: categoryOf,
    skill: skillOf,
    todo: (item) => (isWorkDone(item) ? 'done' : 'todo'),
  }[view];
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item) || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups]
    .map(([key, rows]) => ({
      key,
      items: [...rows.filter((item) => !isWorkDone(item)), ...rows.filter(isWorkDone)],
      left: rows.filter((item) => !isWorkDone(item)).length,
    }))
    .sort((a, b) => (a.key === '') - (b.key === '')
      || (view === 'todo' ? (a.key === 'done') - (b.key === 'done') : (b.left > 0) - (a.left > 0)));
};

/**
 * What to do next: the nearest due date still to come, then started work,
 * then new work with no date, then work that is late, newest first.
 */
export const orderForToday = (items, now = new Date()) => {
  const today = startOfDay(now.getTime());
  const rank = (item) => {
    const due = timeOf(item.dueDate);
    if (due !== null && startOfDay(due) >= today) return [0, due];
    if (stateOf(item) === 'in_progress') return [1, -(due || timeOf(item.assignedDate) || 0)];
    return due === null ? [2, -(timeOf(item.assignedDate) || 0)] : [3, -due];
  };
  return items
    .filter((item) => !isWorkDone(item) && buildWorkRow(item, now).action)
    .map((item) => ({ item, order: rank(item) }))
    .sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1])
    .map(({ item }) => item);
};
