import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_CLASSES,
  NO_CLASS,
  answerMarks,
  buildRows,
  classFromLink,
  classOptions,
  countByText,
  filterByShow,
  headerStats,
  publishStateOf,
  searchRows,
  selectRow,
  sortRows,
} from './workspaceModel.js';

const texts = [
  { _id: 't1', title: 'Brave', isShared: true, createdAt: '2026-01-03' },
  { _id: 't2', title: 'Animals', createdAt: '2026-01-02' },
  { _id: 't3', title: 'Cities', createdAt: '2026-01-01' },
];
const r = { _id: 'c1', name: 'Grade 5-R' };
const z = { _id: 'c2', name: 'Grade 5-Z' };
const make = (_id, text, klass, extra = {}) => ({
  _id, text: { _id: text, title: `title ${text}` }, class: klass,
  studentCount: 10, completedCount: 4, averagePercent: 70, createdAt: '2026-02-01', ...extra,
});
const assignments = [
  make('a1', 't1', r),
  make('a2', 't1', r, { createdAt: '2026-03-01', completedCount: 10 }),
  make('a3', 't2', r, { isActive: false }),
  make('a4', 't1', z),
  make('a5', 'gone', r),
  make('a6', 't3', null),
];
const rowsFor = (classKey) => buildRows({ texts, assignments, classKey });
const keys = (rows) => rows.map((row) => row.key);

test('class options have no repeats and include loose assignments', () => {
  assert.deepEqual(classOptions([r], assignments).map((o) => o.id), ['c1', 'c2', NO_CLASS]);
  assert.deepEqual(classOptions([], [make('x', 't1', 'c9')]), []);
  assert.deepEqual(classOptions([{ _id: 'c9', name: 'Nine' }], [make('x', 't1', 'c9')]), [{ id: 'c9', name: 'Nine' }]);
});

test('a reading missing from the library is still listed', () => {
  const row = rowsFor('c1').find((item) => item.assignmentId === 'a5');
  assert.equal(row.inLibrary, false);
  assert.equal(row.text.title, 'title gone');
});

test('null text, null class and an empty roster do not break rows or numbers', () => {
  const odd = [{ _id: 'n', text: null, class: null, studentCount: 0 }];
  const rows = buildRows({ texts: [], assignments: odd });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].textId, '');
  assert.equal(filterByShow(rows, 'pending').length, 1);
  assert.equal(filterByShow(rows, 'complete').length, 0);
  assert.equal(headerStats([], odd).students, 0);
  assert.equal(sortRows(rows, { key: 'added', direction: 'desc' }).length, 1);
});

test('readings with no or only removed assignments show as not assigned', () => {
  const rows = rowsFor('c1');
  assert.ok(keys(rows).includes('text:t2'));
  assert.ok(keys(rows).includes('a3'));
  assert.ok(keys(rows).includes('text:t3'));
  assert.ok(!keys(rows).includes('text:t1'));
});

test('the same class given a reading twice is marked on both rows', () => {
  const repeated = rowsFor('c1').filter((row) => row.repeated);
  assert.deepEqual(keys(repeated), ['a1', 'a2']);
});

test('all classes lists every assignment plus readings nobody has', () => {
  assert.deepEqual(keys(rowsFor(ALL_CLASSES)), ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'text:t2']);
  const covered = buildRows({ texts: [texts[0]], assignments });
  assert.ok(!covered.some((row) => !row.assignment));
});

test('every Show option, alone and with a class', () => {
  const all = rowsFor(ALL_CLASSES);
  assert.deepEqual(keys(filterByShow(all, 'all')), ['a1', 'a2', 'a4', 'a5', 'a6', 'text:t2']);
  assert.deepEqual(keys(filterByShow(all, 'pending')), ['a1', 'a4', 'a5', 'a6']);
  assert.deepEqual(keys(filterByShow(all, 'complete')), ['a2']);
  assert.deepEqual(keys(filterByShow(all, 'none')), ['text:t2']);
  assert.deepEqual(keys(filterByShow(all, 'removed')), ['a3']);
  assert.equal(filterByShow(all, 'every').length, 7);
  assert.deepEqual(keys(filterByShow(rowsFor('c2'), 'pending')), ['a4']);
  assert.deepEqual(keys(filterByShow(rowsFor('c2'), 'none')), ['text:t2', 'text:t3']);
  assert.deepEqual(keys(filterByShow(rowsFor(NO_CLASS), 'all')), ['a6', 'text:t1', 'text:t2']);
});

test('header numbers for one class and for all', () => {
  assert.deepEqual(headerStats(texts, assignments), {
    readings: 3, assigned: 2, shared: 1, assignments: 5, students: 50, submitted: 26,
  });
  assert.deepEqual(headerStats(texts, assignments, 'c2'), {
    readings: 3, assigned: 1, shared: 1, assignments: 1, students: 10, submitted: 4,
  });
});

test('search matches the reading or the class, and sort follows the library rules', () => {
  assert.deepEqual(keys(searchRows(rowsFor(ALL_CLASSES), '5-z')), ['a4']);
  assert.deepEqual(keys(searchRows(rowsFor(ALL_CLASSES), 'anim')), ['a3', 'text:t2']);
  const sorted = sortRows(rowsFor('c2'), { key: 'reading', direction: 'asc' }, countByText(assignments));
  assert.deepEqual(keys(sorted), ['text:t2', 'a4', 'text:t3']);
});

test('scheduled and unpublished assignments', () => {
  const now = Date.parse('2026-05-01');
  assert.equal(publishStateOf({ isPublished: false }, now), 'unpublished');
  assert.equal(publishStateOf({ publishAt: '2026-06-01' }, now), 'scheduled');
  assert.equal(publishStateOf({ publishAt: '2026-04-01' }, now), 'published');
});

test('the open row follows the link, then what was open, then the first', () => {
  const rows = rowsFor('c1');
  const visible = filterByShow(rows, 'all');
  assert.equal(selectRow({ rows, visible, assignmentId: 'a3' }).key, 'a3');
  assert.equal(selectRow({ rows, visible, textId: 't1' }).key, 'a2');
  assert.equal(selectRow({ rows, visible, textId: 't2' }).key, 'text:t2');
  assert.equal(selectRow({ rows, visible, assignmentId: 'nope' }).key, visible[0].key);
  assert.equal(selectRow({ rows: rowsFor('c2'), visible: [], pinned: { key: 'a2', textId: 't1' } }).key, 'a4');
  assert.equal(selectRow({ rows: [], visible: [] }), null);
});

test('old links choose their class', () => {
  assert.equal(classFromLink(assignments, { assignmentId: 'a4' }), 'c2');
  assert.equal(classFromLink(assignments, { textId: 't1' }), 'c1');
  assert.equal(classFromLink(assignments, { textId: 't2' }), '');
  assert.equal(classFromLink(assignments, { assignmentId: 'nope' }), '');
});

test('answer marks', () => {
  const student = { completed: { responses: [{ questionId: 'q1', answer: '1' }, { questionId: 'q2', answer: '' }] } };
  const questions = [{ _id: 'q1', correctIndex: 1 }, { _id: 'q2', correctIndex: 0 }];
  assert.deepEqual(answerMarks(student, questions, [{ _id: 'q3' }]), ['right', 'wrong', 'written']);
  assert.deepEqual(answerMarks({ completed: null }, questions), []);
});
