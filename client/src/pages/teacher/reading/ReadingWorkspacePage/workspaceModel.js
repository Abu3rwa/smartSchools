/** Pure rules for the one-page Reading workspace: class options, list rows, filters and numbers. */
import {
  filterReadings,
  readingSummary,
  sortReadings,
} from '../ReadingTextsListPage/readingTablePresentation.js';
import { assignmentSummary, isObjectiveCorrect } from '../ReadingAssignmentsPage/resultsPresentation.js';

export const ALL_CLASSES = 'all';
/** Assignments given to hand-picked students have no class. */
export const NO_CLASS = 'none';
export const SHOW_OPTIONS = ['all', 'pending', 'complete', 'none', 'removed', 'every'];
export const SORT_KEYS = ['added', 'reading', 'difficulty', 'levels', 'questions', 'assignments', 'sharing'];

export const idOf = (value) => String(value?._id || value || '');

export const classKeyOf = (assignment) => (assignment?.class ? idOf(assignment.class) : NO_CLASS);

export const publishStateOf = (assignment, now = Date.now()) => {
  if (assignment?.isPublished === false) return 'unpublished';
  if (assignment?.publishAt && new Date(assignment.publishAt).getTime() > now) return 'scheduled';
  return 'published';
};

/** What an assignment's answers count for. Older assignments have no saved choice. */
export const EVIDENCE_USES = ['teaching_only', 'reported_level'];
export const evidenceUseOf = (assignment) => assignment?.evidenceUse || EVIDENCE_USES[0];

const isRemoved = (assignment) => assignment?.isActive === false;

export const classOptions = (classes, assignments) => {
  const names = new Map();
  for (const item of classes || []) {
    if (item?._id) names.set(String(item._id), item.name || '');
  }
  let loose = false;
  for (const assignment of assignments || []) {
    const key = classKeyOf(assignment);
    if (key === NO_CLASS) loose = true;
    else if (!names.get(key)) names.set(key, assignment.class?.name || '');
  }
  const options = [...names]
    .filter(([, name]) => name)
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  // The name of "Selected students" is translated by the page.
  if (loose) options.push({ id: NO_CLASS, name: '' });
  return options;
};

/** How many assignments each reading has, removed ones included (as the old library counted). */
export const countByText = (assignments) => {
  const counts = new Map();
  for (const assignment of assignments || []) {
    const id = idOf(assignment.text);
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
};

const fallbackText = (assignment) => ({
  _id: idOf(assignment.text),
  title: assignment.text?.title || '',
  subjectArea: assignment.text?.subjectArea || '',
});

const inClass = (assignment, classKey) => classKey === ALL_CLASSES || classKeyOf(assignment) === classKey;

/**
 * One row per assignment of the chosen class, then one "not assigned" row per reading that
 * class has no active assignment for.
 */
export const buildRows = ({ texts = [], assignments = [], classKey = ALL_CLASSES, classNames = new Map() }) => {
  const library = new Map(texts.map((text) => [String(text._id), text]));
  const shown = assignments.filter((assignment) => inClass(assignment, classKey));
  const activeCount = new Map();
  const sameKey = (assignment) => `${idOf(assignment.text)}|${classKeyOf(assignment)}`;
  for (const assignment of shown) {
    if (!isRemoved(assignment)) {
      activeCount.set(sameKey(assignment), (activeCount.get(sameKey(assignment)) || 0) + 1);
    }
  }

  const covered = new Set();
  const rows = shown.map((assignment) => {
    const textId = idOf(assignment.text);
    const removed = isRemoved(assignment);
    if (!removed) covered.add(textId);
    const owned = library.get(textId);
    const total = Number(assignment.studentCount || 0);
    const done = Number(assignment.completedCount || 0);
    return {
      key: String(assignment._id),
      assignmentId: String(assignment._id),
      textId,
      text: owned || fallbackText(assignment),
      inLibrary: Boolean(owned),
      assignment,
      classKey: classKeyOf(assignment),
      className: assignment.class?.name || classNames.get(classKeyOf(assignment)) || '',
      removed,
      done,
      total,
      average: assignment.averagePercent ?? null,
      repeated: !removed && activeCount.get(sameKey(assignment)) > 1,
    };
  });

  for (const text of texts) {
    const textId = String(text._id);
    if (covered.has(textId)) continue;
    rows.push({
      key: `text:${textId}`,
      assignmentId: null,
      textId,
      text,
      inLibrary: true,
      assignment: null,
      classKey: null,
      className: '',
      removed: false,
      done: 0,
      total: 0,
      average: null,
      repeated: false,
    });
  }
  return rows;
};

const isFull = (row) => row.total > 0 && row.done >= row.total;

export const filterByShow = (rows, show = 'all') => rows.filter((row) => {
  if (show === 'every') return true;
  if (show === 'removed') return row.removed;
  if (row.removed) return false;
  if (show === 'pending') return Boolean(row.assignment) && !isFull(row);
  if (show === 'complete') return Boolean(row.assignment) && isFull(row);
  if (show === 'none') return !row.assignment;
  return true;
});

export const searchRows = (rows, term) => {
  const needle = String(term || '').normalize('NFKC').toLocaleLowerCase().trim();
  if (!needle) return rows;
  const matched = new Set(filterReadings(rows.map((row) => row.text), needle));
  return rows.filter((row) => matched.has(row.text)
    || row.className.normalize('NFKC').toLocaleLowerCase().includes(needle));
};

/** Orders rows by their reading, using the library's own sort rules. */
export const sortRows = (rows, sort, counts = new Map()) => {
  const texts = new Map();
  for (const row of rows) if (!texts.has(row.textId)) texts.set(row.textId, row.text);
  const ordered = sortReadings(
    [...texts.values()],
    sort.key,
    sort.direction,
    (id) => counts.get(String(id)) || 0,
  );
  const rank = new Map(ordered.map((text, index) => [String(text._id), index]));
  return [...rows].sort((a, b) => rank.get(a.textId) - rank.get(b.textId));
};

export const headerStats = (texts, assignments, classKey = ALL_CLASSES) => {
  const active = assignments.filter((assignment) => !isRemoved(assignment) && inClass(assignment, classKey));
  const counts = countByText(active);
  const library = readingSummary(texts, (id) => counts.get(String(id)) || 0);
  const work = assignmentSummary(active);
  return {
    readings: library.total,
    assigned: library.assigned,
    shared: library.shared,
    assignments: work.total,
    students: work.students,
    submitted: work.submitted,
  };
};

const newest = (rows) => rows.reduce((best, row) => (
  !best || new Date(row.assignment.createdAt || 0) > new Date(best.assignment.createdAt || 0) ? row : best
), null);

const rowForText = (rows, textId) => {
  const mine = rows.filter((row) => row.textId === textId);
  return newest(mine.filter((row) => row.assignment && !row.removed))
    || mine.find((row) => !row.assignment)
    || mine[0]
    || null;
};

/** The open row: what the link asks for, else what was open, else the first in the list. */
export const selectRow = ({ rows, visible, assignmentId = '', textId = '', pinned = null }) => {
  const linked = assignmentId && rows.find((row) => row.assignmentId === assignmentId);
  if (linked) return linked;
  if (textId) {
    const match = rowForText(rows, textId);
    if (match) return match;
  }
  if (pinned) {
    const kept = rows.find((row) => row.key === pinned.key) || rowForText(rows, pinned.textId);
    if (kept) return kept;
  }
  return visible[0] || null;
};

/** The class an old link (?assignment= or ?text=) should open in, or '' to leave it as it is. */
export const classFromLink = (assignments, { assignmentId = '', textId = '' }) => {
  if (assignmentId) {
    const found = assignments.find((assignment) => String(assignment._id) === assignmentId);
    return found ? classKeyOf(found) : '';
  }
  if (!textId) return '';
  const mine = assignments
    .filter((assignment) => idOf(assignment.text) === textId && !isRemoved(assignment))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return mine.length ? classKeyOf(mine[0]) : '';
};

/** One mark per question a student was asked: right, wrong or written. */
export const answerMarks = (student, questions = [], thinking = []) => {
  if (!student?.completed) return [];
  const answers = new Map((student.completed.responses || [])
    .map((entry) => [String(entry.questionId), entry.answer]));
  return [
    ...questions.map((question) => (
      isObjectiveCorrect(question, answers.get(String(question._id))) ? 'right' : 'wrong'
    )),
    ...thinking.map(() => 'written'),
  ];
};
