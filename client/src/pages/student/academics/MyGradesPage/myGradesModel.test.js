import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_STATE, FIRST_VIEW, NO_FILTERS, categoryOptions, changeView, countOf, gradeHeading, gradePercent, gradesReducer, groupByMonth, hasDates,
  lessonNames, listKeyOf, moreOf, readRemarks, requestParams, signed, subjectRows,
} from './myGradesModel.js';

const YEAR = '2026-2027';
const ELA = { _id: 'ela', name: 'English Language Arts 5' };
const SOCIAL = { _id: 'ss', name: 'Social Studies 5' };
const grade = (number, date = '2026-11-19T10:00:00') => ({ _id: `g${number}`, date });
const manyGrades = (from, to) => Array.from({ length: to - from }, (_, index) => grade(from + index));

const answer = ({ grades = [], total = grades.length, bySubject = [], ...rest } = {}) => ({
  grades,
  bySubject,
  availableSubjects: [ELA, SOCIAL],
  availableCategories: ['classwork', 'homework'],
  pagination: { total },
  ...rest,
});
const BOTH = [{ subject: ELA, average: 60 }, { subject: SOCIAL, average: 61 }];

const ask = (state, requestId, filters = {}, year = YEAR) => gradesReducer(state, {
  type: 'asked', requestId, year, filters: { ...NO_FILTERS, ...filters },
});
const reply = (state, requestId, data, count = 10) => gradesReducer(state, { type: 'answered', requestId, data: answer(data), count });
const averagesOf = (state) => Object.fromEntries(subjectRows(state).map(({ id, average }) => [id, average]));

test('grades are grouped by month, newest first', () => {
  const groups = groupByMonth([
    grade(1, '2026-10-26T10:00:00'), grade(2, '2026-11-04T10:00:00'), grade(3, '2026-11-24T10:00:00'),
  ]);
  assert.deepEqual(groups.map(({ key }) => key), ['2026-11', '2026-10']);
  assert.deepEqual(groups[0].grades.map(({ _id }) => _id), ['g3', 'g2']);
  assert.deepEqual(groups.map(({ showYear }) => showYear), [false, false]);
});

test('the year shows only where it changes', () => {
  const groups = groupByMonth(['2027-02-01', '2027-01-10', '2026-12-08', '2026-11-08'].map((day, index) => grade(index, `${day}T10:00:00`)));
  assert.deepEqual(groups.map(({ showYear }) => showYear), [false, false, true, false]);
  assert.deepEqual(groupByMonth([]), []);
});

test('the same month of two years makes two groups', () => {
  const groups = groupByMonth([grade(1, '2026-11-08T10:00:00'), grade(2, '2025-11-08T10:00:00')]);
  assert.deepEqual(groups.map(({ key, showYear }) => [key, showYear]), [['2026-11', false], ['2025-11', true]]);
});

test('points that make up the mark', () => {
  const result = readRemarks({
    marks: 3,
    remarks: "Completed classwork on time (+5); Participation (+1); Talking out of turn (-1); Off-task / Not working (-1); Touched someone's property (-1)",
  });
  assert.equal(result.addsUp, true);
  assert.equal(result.goodTotal, 6);
  assert.equal(result.workTotal, -3);
  assert.deepEqual(result.good[0], { text: 'Completed classwork on time', value: 5 });
  assert.deepEqual(result.work[2], { text: "Touched someone's property", value: -1 });
  assert.equal(result.note, '');
});

test('points that do not make up the mark', () => {
  const result = readRemarks({ marks: 7, remarks: 'Completed classwork on time (+5); Incomplete classwork (-2)' });
  assert.equal(result.hasPoints, true);
  assert.equal(result.addsUp, false);
});

test('half points add up exactly', () => {
  assert.equal(readRemarks({ marks: 0.3, remarks: 'A (+0.1); B (+0.2)' }).addsUp, true);
  assert.equal(readRemarks({ marks: 1.5, remarks: 'A (+2.5); B (-1)' }).addsUp, true);
});

test('a plain note has no points, and keeps the teacher\'s words', () => {
  const plain = readRemarks({ marks: 6, remarks: 'Classwork based on live session answers.' });
  assert.equal(plain.hasPoints, false);
  assert.equal(plain.note, 'Classwork based on live session answers.');
  assert.equal(readRemarks({ marks: 6, remarks: 'Good start; read it again (page 2)' }).note, 'Good start; read it again (page 2)');
  assert.equal(readRemarks({ marks: 6 }).note, '');

  const mixed = readRemarks({ marks: 5, remarks: 'Participation (+5); See me on Sunday' });
  assert.equal(mixed.hasPoints, true);
  assert.equal(mixed.note, 'See me on Sunday');
});

test('points show their sign', () => {
  assert.equal(signed(5), '+5');
  assert.equal(signed(-1.5), '\u22121.5');
});

test('the title is the teacher\'s, or the type, and the type never shows twice', () => {
  assert.deepEqual(gradeHeading('Interdependence Test Review', 'Homework'), { title: 'Interdependence Test Review', type: 'Homework' });
  assert.deepEqual(gradeHeading('', 'Classwork'), { title: 'Classwork', type: '' });
  assert.deepEqual(gradeHeading(undefined, 'Classwork'), { title: 'Classwork', type: '' });
  assert.deepEqual(gradeHeading(' classwork ', 'Classwork'), { title: 'Classwork', type: '' });
});

test('every linked lesson has a name', () => {
  const names = lessonNames([{ _id: '1', title: 'Greek Roots' }, { _id: '2', topic: 'Explorers' }, '3', { _id: '4' }], (number) => `Lesson ${number}`);
  assert.deepEqual(names, ['Greek Roots', 'Explorers', 'Lesson 3', 'Lesson 4']);
  assert.deepEqual(lessonNames(undefined, String), []);
});

test('the percentage is rounded', () => {
  assert.equal(gradePercent({ marks: 2, maxMarks: 3 }), 67);
  assert.equal(gradePercent({ marks: 2, maxMarks: 0 }), null);
});

test('the other averages stay after choosing a subject', () => {
  let state = reply(ask(EMPTY_STATE, 1), 1, { bySubject: BOTH, total: 63 });
  state = ask(state, 2, { subjectId: 'ela' });
  assert.deepEqual(averagesOf(state), { ela: 60, ss: 61 }, 'while the subject loads');
  state = reply(state, 2, { bySubject: [{ subject: ELA, average: 60 }], total: 40 });
  assert.deepEqual(averagesOf(state), { ela: 60, ss: 61 });
  assert.equal(state.total, 40);
  assert.equal(state.shownAverages.total, 63, '"All subjects" keeps its own number');
});

test('averages of another type or date are never mixed in', () => {
  let state = reply(ask(EMPTY_STATE, 1), 1, { bySubject: BOTH });
  state = reply(ask(state, 2, { subjectId: 'ela' }), 2, { bySubject: [BOTH[0]] });
  state = reply(ask(state, 3, { subjectId: 'ela', category: 'homework' }), 3, { bySubject: [{ subject: ELA, average: 90 }] });
  assert.deepEqual(averagesOf(state), { ela: 90, ss: undefined }, 'the homework average of the other subject is not known');
  state = reply(ask(state, 4, { subjectId: 'ss', category: 'homework' }), 4, { bySubject: [] });
  assert.deepEqual(averagesOf(state), { ela: 90, ss: null }, 'no homework in the other subject');
});

test('a subject without grades of the chosen type has no average', () => {
  const state = reply(ask(EMPTY_STATE, 1, { category: 'homework' }), 1, { bySubject: [BOTH[0]] });
  assert.deepEqual(averagesOf(state), { ela: 60, ss: null });
});

test('"Show more" adds ten grades under the same list', () => {
  let state = reply(ask(EMPTY_STATE, 1), 1, { grades: manyGrades(0, 10), total: 23 });
  assert.equal(state.hasMore, true);
  state = ask(state, 2);
  assert.equal(state.grades.length, 10, 'the list stays while more load');
  state = reply(state, 2, { grades: manyGrades(0, 20), total: 23 }, 20);
  assert.deepEqual(state.grades.map(({ _id }) => _id), manyGrades(0, 20).map(({ _id }) => _id));
  assert.equal(state.hasMore, true);
  state = reply(ask(state, 3), 3, { grades: manyGrades(0, 23), total: 23 }, 30);
  assert.equal(state.grades.length, 23);
  assert.equal(state.hasMore, false);
});

test('grades of one day in another order are not lost or doubled', () => {
  let state = reply(ask(EMPTY_STATE, 1), 1, { grades: [grade(1), grade(2)], total: 3 });
  state = reply(ask(state, 2), 2, { grades: [grade(3), grade(2), grade(1)], total: 3 }, 20);
  assert.deepEqual(state.grades.map(({ _id }) => _id), ['g1', 'g2', 'g3']);
});

test('the request asks for the first grades, up to the most the server sends', () => {
  assert.deepEqual(requestParams(NO_FILTERS, YEAR, 10), { page: 1, limit: 10, academicYear: YEAR });
  assert.deepEqual(requestParams(NO_FILTERS, '', 100), { page: 1, limit: 100 });
  assert.deepEqual(requestParams(NO_FILTERS, '', 110), { page: 11, limit: 10 });
  assert.deepEqual(
    requestParams({ ...NO_FILTERS, subjectId: 'ela', category: 'quiz', month: '11', startDate: '2026-11-01' }, YEAR, 10),
    { page: 1, limit: 10, subjectId: 'ela', category: 'quiz', month: '11', startDate: '2026-11-01', academicYear: YEAR },
  );
});

test('a changed filter starts again from 10, also when it was open before', () => {
  let view = moreOf(moreOf(FIRST_VIEW, YEAR), YEAR);
  assert.equal(countOf(view, YEAR), 30);
  assert.equal(countOf(view, '2025-2026'), 10);
  view = changeView(view, { category: 'homework' });
  assert.equal(countOf(view, YEAR), 10);
  view = changeView(view, { category: '' });
  assert.deepEqual(view, FIRST_VIEW);
  assert.equal(changeView(view, { category: '' }), view, 'the chosen button pressed again asks for nothing');
});

test('a changed filter or school year starts a new list', () => {
  const state = reply(ask(EMPTY_STATE, 1), 1, { grades: manyGrades(0, 10), total: 23 });
  assert.equal(ask(state, 2, { category: 'homework' }).grades.length, 0);
  assert.equal(ask(state, 2, {}, '2025-2026').grades.length, 0);
  assert.notEqual(listKeyOf(NO_FILTERS, YEAR), listKeyOf({ ...NO_FILTERS, month: '11' }, YEAR));
});

test('an old answer that arrives late changes nothing', () => {
  let state = ask(EMPTY_STATE, 1);
  state = ask(state, 2, { subjectId: 'ss' });
  state = reply(state, 2, { grades: [grade(7)], bySubject: [BOTH[1]] });
  assert.equal(reply(state, 1, { grades: manyGrades(0, 10), bySubject: BOTH, total: 63 }), state);
  assert.equal(gradesReducer(state, { type: 'failed', requestId: 1 }), state);
});

test('a failed request is an error, not an empty list, and keeps the grades on screen', () => {
  const failed = (state, requestId) => gradesReducer(state, { type: 'failed', requestId });
  assert.equal(failed(ask(EMPTY_STATE, 1), 1).status, 'error');
  const loaded = reply(ask(EMPTY_STATE, 1), 1, { grades: manyGrades(0, 10), total: 23 });
  const state = failed(ask(loaded, 2), 2);
  assert.equal(state.status, 'error');
  assert.equal(state.grades.length, 10);
});

test('the chosen type stays a button, and only date filters count as dates', () => {
  assert.deepEqual(categoryOptions(['classwork'], 'quiz'), ['classwork', 'quiz']);
  assert.deepEqual(categoryOptions(['classwork'], 'classwork'), ['classwork']);
  assert.equal(hasDates({ ...NO_FILTERS, subjectId: 'ela', category: 'quiz' }), false);
  assert.equal(hasDates({ ...NO_FILTERS, semester: '1' }), true);
});
