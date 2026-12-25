import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OTHER_STRAND,
  buildCsv,
  buildGridRows,
  buildStrands,
  latestResultDates,
  levelOrder,
  shownStandardIds,
  statusTally,
  strandOf
} from './gridView.js';
import { practiceTally } from './skillpathPractice.js';

const standards = [
  { id: 's1', code: 'RL.5.1', name: 'Read closely' },
  { id: 's2', code: 'RL.5.2', name: 'Theme' },
  { id: 's3', code: 'RI.5.1', name: 'Quote accurately' },
  { id: 's4', code: 'L.5.1', name: 'Grammar' }
];
const students = [
  { id: 'st1', name: 'Bilal' },
  { id: 'st2', name: 'Aya' },
  { id: 'st3', name: 'Huda' }
];
const cells = [
  { studentId: 'st1', standardId: 's1', level: 'met' },
  { studentId: 'st1', standardId: 's2', level: 'not_yet' },
  { studentId: 'st2', standardId: 's1', level: 'met' },
  { studentId: 'st2', standardId: 's2', level: 'met' },
  { studentId: 'st3', standardId: 's1', level: 'insufficient' }
];
const summaries = new Map([
  ['s1', { standardId: 's1', met: 2, notYet: 0, insufficient: 1, noEvidence: 0 }],
  ['s2', { standardId: 's2', met: 1, notYet: 1, insufficient: 0, noEvidence: 1 }]
]);

test('strandOf reads the letter strand from common code shapes', () => {
  assert.equal(strandOf({ code: 'RL.5.1' }), 'RL');
  assert.equal(strandOf({ code: 'ELA.5.L.1.A' }), 'L');
  assert.equal(strandOf({ code: '5.RI.2' }), 'RI');
  assert.equal(strandOf({ code: 'W.5.3' }), 'W');
  assert.equal(strandOf({ code: '5.3' }), OTHER_STRAND);
  assert.equal(strandOf({}), OTHER_STRAND);
});

test('buildStrands groups standards in first-seen order', () => {
  const strands = buildStrands(standards);
  assert.deepEqual(strands.map((strand) => strand.key), ['RL', 'RI', 'L']);
  assert.equal(strands[0].standards.length, 2);
});

test('levelOrder puts not-yet first and met last', () => {
  assert.ok(levelOrder('not_yet') < levelOrder('insufficient'));
  assert.ok(levelOrder('insufficient') < levelOrder('no_evidence'));
  assert.ok(levelOrder('no_evidence') < levelOrder('met'));
  assert.equal(levelOrder(undefined), levelOrder('no_evidence'));
});

test('rows carry per-student mastered and not-yet counts', () => {
  const view = buildGridRows({ students, standards, cells, summaryMap: summaries });
  const bilal = view.rows.find((row) => row.student.id === 'st1');
  assert.equal(bilal.mastered, 1);
  assert.equal(bilal.notYet, 1);
  assert.equal(view.rows[0].student.name, 'Aya');
});

test('footer stats use the server summaries, not the filtered rows', () => {
  const view = buildGridRows({
    students,
    standards,
    cells,
    summaryMap: summaries,
    query: 'Bilal'
  });
  const first = view.standardsWithStats.find((stat) => stat.standard.id === 's1');
  assert.equal(first.met, 2);
  assert.equal(first.total, 3);
  assert.equal(first.percent, 67);
});

test('filters: hidden strand and strand filter', () => {
  const noL = buildGridRows({
    students, standards, cells, summaryMap: summaries,
    hiddenStrands: new Set(['L'])
  });
  assert.deepEqual(noL.visibleStrands.map((strand) => strand.key), ['RL', 'RI']);

  const onlyRI = buildGridRows({
    students, standards, cells, summaryMap: summaries, strandFilter: 'RI'
  });
  assert.deepEqual(onlyRI.visibleStandards.map((standard) => standard.id), ['s3']);
});

test('sorting by name, mastered count and a single standard', () => {
  const byMastered = buildGridRows({
    students, standards, cells, summaryMap: summaries, sortKey: 'mastered'
  });
  assert.equal(byMastered.rows[0].student.id, 'st2');

  const byStandard = buildGridRows({
    students, standards, cells, summaryMap: summaries, sortKey: 'standard:s2'
  });
  assert.deepEqual(byStandard.rows.map((row) => row.student.id), ['st1', 'st3', 'st2']);
});

test('rows carry the open-cycle support marker per visible standard', () => {
  const supportByCell = new Map([['st1:s2', { outcome: 'met_after_support' }]]);
  const view = buildGridRows({ students, standards, cells, summaryMap: summaries, supportByCell });

  const bilal = view.rows.find((row) => row.student.id === 'st1');
  assert.deepEqual(bilal.support[1], { outcome: 'met_after_support' });
  assert.equal(bilal.support[0], null);
  assert.equal(view.rows.every((row) => row.support.length === standards.length), true);
});

test('buildCsv quotes names and adds a BOM', () => {
  const csv = buildCsv({
    standards,
    rows: [{ student: { name: 'Ali, Jr.' }, cells: [{ level: 'met' }], mastered: 1 }],
    levelLabels: { met: 'Met', not_yet: 'Not yet', insufficient: 'Not enough', no_evidence: 'No evidence' }
  });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"Ali, Jr."'));
  assert.ok(csv.includes('RL.5.1'));
  assert.ok(csv.includes('Met'));
});

test('each row counts the standards the student was assessed on, and each column its assessed students', () => {
  const view = buildGridRows({ students, standards, cells, summaryMap: summaries });
  const bilal = view.rows.find((row) => row.student.id === 'st1');
  const huda = view.rows.find((row) => row.student.id === 'st3');
  assert.equal(bilal.mastered, 1);
  assert.equal(bilal.assessed, 2);
  assert.equal(huda.assessed, 0);
  const theme = view.standardsWithStats.find((stat) => stat.standard.id === 's2');
  assert.equal(theme.met, 1);
  assert.equal(theme.assessed, 2);
  assert.equal(theme.total, 3);
  assert.equal(theme.percent, 33);
});

const result = (standardId, level, reported, extra = {}) => ({ studentId: 'st1', standardId, level, reported, ...extra });
const quiz = (level) => ({ level, overridden: false, basis: { percent: 60 } });
const none = { level: null, overridden: false, basis: null };
const idsIn = (mode, list) => [...shownStandardIds(list, mode)];

test('each view shows only standards at least one student has a result on', () => {
  const list = [
    result('s1', 'met', quiz(3)),
    result('s2', 'not_yet', none),
    result('s3', 'no_evidence', none),
    result('s3', 'no_evidence', none, { studentId: 'st2' }),
    result('s4', 'insufficient', none)
  ];
  assert.deepEqual(idsIn('reported', list), ['s1'], 'practice only is not a report result');
  assert.deepEqual(idsIn('current', list), ['s1', 's2', 's4'], 'no work at all is never shown');
  assert.deepEqual(idsIn('reported', []), []);
});

test('one result is enough, and the other students show a dash', () => {
  const list = [result('s1', 'no_evidence', none), result('s1', 'not_yet', quiz(1), { studentId: 'st2' })];
  assert.deepEqual(idsIn('reported', list), ['s1']);
  assert.deepEqual(idsIn('current', list), ['s1']);
});

test('a level set by hand is not a result unless there is work behind it', () => {
  assert.deepEqual(idsIn('reported', [result('s1', 'met', { ...none, level: 3, overridden: true })]), []);
  assert.deepEqual(idsIn('reported', [result('s1', 'met', { ...quiz(3), overridden: true })]), ['s1']);
});

test('free practice does not show a standard, and work the school leaves out is no evidence', () => {
  const free = result('s1', 'no_evidence', none, { skillpath: { answered: 9, right: 8 } });
  const leftOut = result('s2', 'met', quiz(3), { teachingStatus: { view: { state: 'not_counted' } } });
  assert.deepEqual(idsIn('current', [free, leftOut]), []);
  assert.deepEqual(idsIn('reported', [free, leftOut]), ['s2']);
});

test('the practice view shows every standard someone practised, and nothing else', () => {
  const cells = [
    result('s1', 'no_evidence', none, { skillpath: { answered: 1, right: 0 } }),
    result('s2', 'met', quiz(3)),
    result('s3', 'not_yet', none, { skillpath: { answered: 0, right: 0 } })
  ];
  assert.deepEqual(idsIn('practice', cells), ['s1']);
});

test('sorting a standard in the practice view puts the fewest right first, and no practice last', () => {
  const practised = [['st1', 9, 8], ['st2', 8, 2]].map(([studentId, answered, right]) => ({ studentId, standardId: 's1', skillpath: { answered, right } }));
  const order = buildGridRows({ students, standards, cells: practised, mode: 'practice', sortKey: 'standard:s1', tallyOf: practiceTally }).rows;
  assert.deepEqual(order.map((row) => row.student.id), ['st2', 'st1', 'st3']);
  assert.deepEqual(order[0].tally, { there: 2, total: 8, percent: 25 });
});

test('a dash is never counted as zero', () => {
  assert.deepEqual(statusTally([{ level: 'met' }, { level: 'not_yet' }, { level: 'no_evidence' }, null]), { there: 1, total: 2, percent: 50 });
  assert.equal(statusTally([{ level: 'no_evidence' }]).total, 0);
});

test('most help first and strongest first follow the view, with students without results last', () => {
  const orderOf = (options) => buildGridRows({ students, standards, cells, ...options }).rows.map((row) => row.student.id);
  assert.deepEqual(orderOf({ sortKey: 'support' }), ['st1', 'st2', 'st3']);
  assert.deepEqual(orderOf({ sortKey: 'mastered' }), ['st2', 'st1', 'st3']);
  const levels = [['st1', 4], ['st2', 1], ['st3', 2]].map(([studentId, level]) => ({ studentId, standardId: 's1', reported: quiz(level) }));
  assert.deepEqual(orderOf({ cells: levels, mode: 'reported', sortKey: 'standard:s1' }), ['st2', 'st3', 'st1']);
});

test('the newest result date is found per standard', () => {
  const dates = latestResultDates([
    { standardId: 's1', latest: { date: '2026-11-02' } },
    { standardId: 's1', latest: { date: '2026-12-17' } },
    { standardId: 's2', latest: null }
  ]);
  assert.equal(new Date(dates.get('s1')).toISOString().slice(0, 10), '2026-12-17');
  assert.equal(dates.has('s2'), false);
});

test('every row keeps the first and last name, and search finds either', () => {
  const people = [{ id: 's1', name: 'Test Student One' }, { id: 's2', name: 'Sample Learner Two' }];
  const namesFor = (query) => buildGridRows({ students: people, standards, cells: [], query })
    .rows.map((row) => row.student.name);
  assert.deepEqual(namesFor(''), ['Sample Learner Two', 'Test Student One']);
  assert.deepEqual(namesFor('test'), ['Test Student One']);
  assert.deepEqual(namesFor('two'), ['Sample Learner Two']);
  assert.deepEqual(namesFor('Learner Two'), ['Sample Learner Two']);
});
