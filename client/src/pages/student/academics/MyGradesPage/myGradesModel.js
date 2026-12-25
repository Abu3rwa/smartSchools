import { splitRemarksBySentiment } from '../../../../utils/remarkSentiment.js';

export const PAGE_SIZE = 10;
// The server never sends more than this in one answer.
const MAX_LIMIT = 100;

export const NO_DATES = { semester: '', month: '', startDate: '', endDate: '' };
export const NO_FILTERS = { subjectId: '', category: '', ...NO_DATES };

export const hasDates = (filters) => Object.keys(NO_DATES).some((key) => Boolean(filters[key]));

/** Everything that decides which grades are in the list. */
export const listKeyOf = (filters, year) => JSON.stringify([
  year || '', filters.subjectId, filters.category, filters.semester, filters.month, filters.startDate, filters.endDate,
]);

/** What the student asked to see. `year` says for which school year "Show more" was pressed. */
export const FIRST_VIEW = { filters: NO_FILTERS, year: null, count: PAGE_SIZE };

/** Another filter or school year starts again from the first grades. */
export const changeView = (view, patch) => {
  const isSame = Object.keys(patch).every((key) => view.filters[key] === patch[key]);
  return isSame ? view : { ...FIRST_VIEW, filters: { ...view.filters, ...patch } };
};
export const countOf = (view, year) => (view.year === year ? view.count : PAGE_SIZE);
export const moreOf = (view, year) => ({ ...view, year, count: countOf(view, year) + PAGE_SIZE });

const averagesKeyOf = (filters, year) => listKeyOf({ ...filters, subjectId: '' }, year);

/**
 * The answer that holds the first `count` grades. Grades of one day have no
 * fixed order on the server, so a longer first page is asked for: a second page
 * could leave one out.
 */
const pageFor = (count) => (count <= MAX_LIMIT
  ? { page: 1, limit: count }
  : { page: Math.ceil(count / PAGE_SIZE), limit: PAGE_SIZE });

export const requestParams = (filters, year, count) => {
  const params = pageFor(count);
  if (filters.subjectId) params.subjectId = filters.subjectId;
  if (filters.category) params.category = filters.category;
  for (const key of Object.keys(NO_DATES)) if (filters[key]) params[key] = filters[key];
  if (year) params.academicYear = year;
  return params;
};

export const EMPTY_STATE = {
  requestId: 0,
  listKey: null,
  averagesKey: null,
  subjectId: '',
  status: 'loading', // loading | ready | error
  grades: [],
  total: 0,
  hasMore: false,
  categories: [],
  subjects: [],
  student: null,
  averages: {},
  // The averages on screen; the old ones stay while new ones load.
  shownAverages: null,
};

const list = (value) => (Array.isArray(value) ? value : []);

/** The rows on screen keep their place and get the newest marks; new ones come after them. */
const addGrades = (current, next) => {
  const incoming = new Map(next.map((grade) => [grade._id, grade]));
  const kept = current.map((grade) => incoming.get(grade._id) || grade);
  for (const grade of current) incoming.delete(grade._id);
  return [...kept, ...incoming.values()];
};

/**
 * The server filters the averages by subject too. So an answer for one subject
 * only adds to what is known for the same type and dates.
 */
const readAverages = (known, subjectId, data, total) => {
  const byId = Object.fromEntries(list(data.bySubject).map(({ subject, average }) => [subject?._id, average]));
  if (!subjectId) return { complete: true, total, byId };
  const before = known || { complete: false, total: null, byId: {} };
  return { ...before, byId: { ...before.byId, [subjectId]: byId[subjectId] ?? null } };
};

const answered = (state, { data, count }) => {
  const total = Number(data.pagination?.total) || 0;
  const { page, limit } = pageFor(count);
  const entry = readAverages(state.averages[state.averagesKey], state.subjectId, data, total);
  return {
    ...state,
    status: 'ready',
    grades: addGrades(state.grades, list(data.grades)),
    total,
    hasMore: page * limit < total,
    categories: list(data.availableCategories),
    subjects: list(data.availableSubjects).filter((subject) => subject?._id && subject?.name),
    student: data.student || state.student,
    averages: { ...state.averages, [state.averagesKey]: entry },
    shownAverages: entry,
  };
};

/** Only the answer to the newest request counts; a late one changes nothing. */
export const gradesReducer = (state, action) => {
  if (action.type === 'asked') {
    const { requestId, filters, year } = action;
    const listKey = listKeyOf(filters, year);
    const averagesKey = averagesKeyOf(filters, year);
    const isSameList = listKey === state.listKey;
    return {
      ...state,
      requestId,
      listKey,
      averagesKey,
      subjectId: filters.subjectId,
      status: 'loading',
      grades: isSameList ? state.grades : [],
      total: isSameList ? state.total : 0,
      hasMore: isSameList && state.hasMore,
      shownAverages: state.averages[averagesKey] || state.shownAverages,
    };
  }
  if (action.requestId !== state.requestId) return state;
  if (action.type === 'answered') return answered(state, action);
  return { ...state, status: 'error', shownAverages: state.averages[state.averagesKey] || null };
};

/** One row per subject. `average` is null without grades and undefined when it is not known. */
export const subjectRows = ({ subjects, shownAverages }) => subjects.map(({ _id, name }) => {
  const average = shownAverages?.byId[_id];
  return { id: _id, name, average: average === undefined && shownAverages?.complete ? null : average };
});

/** The chosen type stays a button when the chosen subject or dates have none of it. */
export const categoryOptions = (categories, chosen) => (chosen && !categories.includes(chosen) ? [...categories, chosen] : categories);

/** Newest first, one group for each month. The year shows when it differs from the group before. */
export const groupByMonth = (grades) => {
  const groups = [];
  const sorted = [...grades].sort((left, right) => new Date(right.date) - new Date(left.date));
  for (const grade of sorted) {
    const date = new Date(grade.date);
    const year = date.getFullYear();
    const key = `${year}-${date.getMonth() + 1}`;
    const last = groups.at(-1);
    if (last?.key === key) last.grades.push(grade);
    else groups.push({ key, date, year, showYear: Boolean(last) && last.year !== year, grades: [grade] });
  }
  return groups;
};

/** The teacher's title, or the type when there is none. The type never shows twice. */
export const gradeHeading = (title, type) => {
  const own = String(title || '').trim();
  const isSame = own.toLocaleLowerCase() === type.toLocaleLowerCase();
  return own && !isSame ? { title: own, type } : { title: type, type: '' };
};

export const gradePercent = ({ marks, maxMarks }) => (maxMarks > 0 ? Math.round((marks / maxMarks) * 100) : null);

/** Lesson names; a lesson without one gets its number. */
export const lessonNames = (lessonPlanIds, fallback) => list(lessonPlanIds)
  .filter(Boolean)
  .map((lesson, index) => lesson.title || lesson.topic || lesson.name || fallback(index + 1));

const round = (value) => Math.round(value * 100) / 100;
const sum = (points) => round(points.reduce((total, { value }) => total + value, 0));

// "Participation (+1)", as splitRemarksBySentiment writes it.
const toPoint = (remark) => {
  const at = remark.lastIndexOf('(');
  return { text: remark.slice(0, at).trim(), value: Number(remark.slice(at + 1, -1)) };
};

/** What the teacher wrote: the points, whether they make up the mark, and the plain words. */
export const readRemarks = ({ remarks, marks }) => {
  const { positives, negatives, others } = splitRemarksBySentiment(remarks);
  const good = positives.map(toPoint);
  const work = negatives.map(toPoint);
  const goodTotal = sum(good);
  const workTotal = sum(work);
  return {
    good,
    work,
    goodTotal,
    workTotal,
    hasPoints: good.length + work.length > 0,
    addsUp: round(goodTotal + workTotal) === round(Number(marks)),
    note: others.join('; '),
  };
};

/** "+5" and "−1", with a real minus sign. */
export const signed = (value) => (value < 0 ? `\u2212${Math.abs(value)}` : `+${value}`);
