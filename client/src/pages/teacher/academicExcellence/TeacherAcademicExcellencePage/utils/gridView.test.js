import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OTHER_STRAND,
  buildCsv,
  buildGridRows,
  buildStrands,
  latestResultDates,
  levelOrder,
  standardIdsWithResults,
  strandOf
} from './gridView.js';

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

test('filters: hidden strand, strand filter, support only, status', () => {
  const noL = buildGridRows({
    students, standards, cells, summaryMap: summaries,
    hiddenStrands: new Set(['L'])
  });
  assert.deepEqual(noL.visibleStrands.map((strand) => strand.key), ['RL', 'RI']);

  const onlyRI = buildGridRows({
    students, standards, cells, summaryMap: summaries, strandFilter: 'RI'
  });
  assert.deepEqual(onlyRI.visibleStandards.map((standard) => standard.id), ['s3']);

  const support = buildGridRows({
    students, standards, cells, summaryMap: summaries, needsSupportOnly: true
  });
  assert.deepEqual(support.rows.map((row) => row.student.id), ['st1']);

  const notYet = buildGridRows({
    students, standards, cells, summaryMap: summaries, statusFilter: 'not_yet'
  });
  assert.deepEqual(notYet.rows.map((row) => row.student.id), ['st1']);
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

test('in support only keeps students with a visible marked cell', () => {
  const supportByCell = new Map([['st1:s2', { outcome: null }]]);
  const support = buildGridRows({
    students, standards, cells, summaryMap: summaries, supportByCell, inSupportOnly: true
  });
  assert.deepEqual(support.rows.map((row) => row.student.id), ['st1']);

  const hiddenStrand = buildGridRows({
    students, standards, cells, summaryMap: summaries, supportByCell, inSupportOnly: true, hiddenStrands: new Set(['RL'])
  });
  assert.deepEqual(hiddenStrand.rows, []);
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

test('standards nobody has a result for can be left out of the grid', () => {
  const shown = buildGridRows({ students, standards, cells, hideEmpty: true });
  assert.deepEqual(shown.visibleStandards.map((standard) => standard.id), ['s1', 's2']);
  assert.deepEqual(shown.visibleStrands.map((strand) => strand.key), ['RL']);
  assert.equal(shown.allStrands.length, 3);
  assert.equal(shown.rows[0].cells.length, 2);
  assert.equal(buildGridRows({ students, standards, cells }).visibleStandards.length, 4);
});

test('a report level alone keeps a standard on screen', () => {
  const reported = [{ studentId: 'st1', standardId: 's3', level: 'no_evidence', reported: { level: 2 } }];
  assert.deepEqual([...standardIdsWithResults(reported)], ['s3']);
  assert.equal(standardIdsWithResults([{ standardId: 's4', level: 'no_evidence', reported: { level: null } }]).size, 0);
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
