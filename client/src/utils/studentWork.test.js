import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWorkRow, categoriesOf, dayText, dueView, filterWork, groupWork, orderForToday, progressView, sortWork, subjectsOf,
} from './studentWork.js';
import { mapPracticeRows, plpTaskRows, readingRows, skillPathRows } from './studentExtraWork.js';

const now = new Date(2026, 11, 10, 12);
const day = (offset) => new Date(2026, 11, 10 + offset, 8).toISOString();
const work = (id, extra = {}) => ({
  id, title: `Work ${id}`, subject: { id: 's1', name: 'English' }, gradebookCategory: 'homework',
  detailsUrl: `/portal/assignments/${id}`, studentProgress: { state: 'not_started' }, ...extra,
});

test('due words follow the day, and finished work has none', () => {
  const key = (extra) => dueView(work('a', extra), now)?.key;
  assert.equal(key({ dueDate: day(0) }), 'today');
  assert.equal(key({ dueDate: day(1) }), 'tomorrow');
  assert.equal(key({ dueDate: day(5) }), 'on');
  assert.equal(key({ dueDate: day(-1) }), 'was');
  assert.equal(key({}), 'none');
  assert.equal(key({ opensAt: day(2) }), 'opens');
  assert.equal(key({ practiceAssignmentId: 'p', closesAt: day(-1) }), 'closed');
  assert.equal(key({ dueDate: day(0), studentProgress: { state: 'submitted' } }), undefined);
});

test('a score shows only once the work is done', () => {
  const score = { score: 4, maxScore: 5 };
  assert.equal(progressView(work('a', { studentProgress: { state: 'in_progress', ...score } })).key, null);
  assert.deepEqual(progressView(work('a', { studentProgress: { state: 'graded', ...score } })), {
    key: 'marks', values: { part: 4, whole: 5 }, percent: 80,
  });
  assert.equal(progressView(work('a', { practiceProgress: { answered: 2, questionCount: 6 } })).key, 'done');
});

test('titles from an older server lose their standard code', () => {
  const row = buildWorkRow(work('a', { title: '5.NF.B.4 Multiply fractions', standard: { code: '5.NF.B.4', name: 'Multiply fractions' } }), now);
  assert.ok(!/5\.NF/.test(`${row.title} ${row.skill}`));
});

test('search, filters, sort and groups', () => {
  const items = [
    work('a', { title: 'Beta', dueDate: day(3), semester: 1 }),
    work('b', { title: 'Alpha', dueDate: day(1), gradebookCategory: 'quiz', studentProgress: { state: 'graded' } }),
    work('c', { title: 'Gamma', subject: { id: 's2', name: 'Math' }, semester: 2 }),
  ];
  const ids = (rows) => rows.map(({ id }) => id).join('');
  assert.equal(ids(filterWork(items, { q: 'math' }, now)), 'c');
  assert.equal(ids(filterWork(items, { subject: 's1' }, now)), 'ab');
  assert.equal(ids(filterWork(items, { state: 'completed' }, now)), 'b');
  assert.equal(ids(filterWork(items, { state: 'upcoming' }, now)), 'a');
  assert.equal(ids(filterWork(items, { semester: '1' }, now)), 'ab');
  assert.equal(ids(sortWork(items, 'title')), 'bac');
  assert.equal(ids(sortWork(items, 'dueDate')), 'bac');
  assert.deepEqual(groupWork(items, 'todo').map(({ key, items: rows }) => key + ids(rows)), ['todoac', 'doneb']);
  assert.deepEqual(groupWork(items, 'subject')[0].left, 1);
  assert.deepEqual(subjectsOf(items).map(({ name }) => name), ['English', 'Math']);
  assert.deepEqual(categoriesOf(items, [{ key: 'quiz' }]).map(({ key, count }) => [key, count]), [['quiz', 1], ['homework', 2]]);
});

test('next work is the nearest due date, then started, new and late work', () => {
  const items = [
    work('late', { dueDate: day(-2) }), work('new'), work('soon', { dueDate: day(1) }), work('today', { dueDate: day(0) }),
    work('started', { studentProgress: { state: 'in_progress' } }), work('done', { studentProgress: { state: 'graded' } }),
  ];
  assert.deepEqual(orderForToday(items, now).map(({ id }) => id), ['today', 'soon', 'started', 'new', 'late']);
});

test('other parts of the portal give rows of the same shape, work to do first', () => {
  const plp = plpTaskRows([{ _id: '1', title: 'A', status: 'completed' }, { _id: '2', title: 'B', status: 'needs_revision' }]);
  assert.deepEqual(plp.map((row) => [row.id, row.done, row.action.key]), [['2', false, 'work.fix'], ['1', true, 'student.actions.view']]);
  assert.equal(plp[0].action.to, '/portal/plp?tab=my-tasks');
  assert.equal(plpTaskRows([{ _id: '3', title: 'C', status: 'assigned', roundClosed: true }]).length, 0);
  const reading = readingRows([{ _id: 'r', text: { _id: 't', title: 'Fox' }, completed: true, score: { correctCount: 3, totalCount: 4 } }]);
  assert.deepEqual([reading[0].progress.key, reading[0].progress.percent], ['correct', 75]);
  const map = mapPracticeRows({ assignedSets: [{ _id: 'm', set: { _id: 's', title: 'Set', questionCount: 10 } }] });
  assert.equal(map[0].action.to, '/portal/map-test-prep/student?assignmentId=m');
  assert.equal(skillPathRows({ assignments: [{ _id: 'k', pack: { title: 'P' }, completed: 1 }] })[0].done, true);
  for (const make of [plpTaskRows, readingRows, mapPracticeRows, skillPathRows]) assert.deepEqual(make(null), []);
});

test('a day is written the same way for every student, with the year only when it is another year', () => {
  const at = { timeZone: 'UTC' };
  assert.equal(dayText('2026-12-25T00:00:00Z', 'en', { ...at, now: new Date('2026-12-26T00:00:00Z') }), '25 December');
  assert.equal(dayText('2026-12-25T00:00:00Z', 'en', { ...at, now: new Date('2027-01-03T00:00:00Z') }), '25 December 2026');
  assert.equal(dayText('2026-12-25T00:00:00Z', 'ar', { ...at, now: new Date('2026-12-26T00:00:00Z') }), '25 ديسمبر');
});
