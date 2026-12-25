import test from 'node:test';
import assert from 'node:assert/strict';

import { classSummary, practiceOnlyStandardIds, reportedByStandard, reportedTally } from './classSummary.js';
import { buildGridRows } from './gridView.js';
import { MIN_LEVELS_FOR_CLASS_LEVEL, isTooFew } from '../../../../../utils/classLevel.js';
import { shortCode, shortCodes } from '../../../../../utils/standardCodes.js';

const cell = (studentId, standardId, level, reported = null, extra = {}) => ({
  studentId, standardId, level, reported: { level: reported }, ...extra
});
const cells = [
  cell('s1', 'a', 'met', 3), cell('s2', 'a', 'not_yet', 2), cell('s3', 'a', 'met', 4),
  cell('s1', 'b', 'met'), cell('s2', 'b', 'not_yet', null, { latest: { percent: 70 } }), cell('s3', 'b', 'no_evidence'),
  cell('s1', 'c', 'no_evidence')
];
const counts = (summary) => Object.fromEntries(summary.parts.map((part) => [part.labelKey.split('.').pop(), part.count]));

test('the report view counts quiz levels, on the school\'s own scale', () => {
  const four = classSummary({ cells, mode: 'reported', levelCount: 4 });
  assert.deepEqual([four.there, four.total, four.percent, four.standardCount], [2, 3, 67, 1]);
  assert.deepEqual(counts(four), { exceeds: 1, meets: 1, developing: 1, beginning: 0 });

  const five = classSummary({ cells, mode: 'reported', levelCount: 5 });
  assert.deepEqual([five.there, counts(five)], [1, { exceeds: 0, meets: 1, developing: 2, beginning: 0 }]);

  const three = classSummary({ cells: cells.slice(0, 2), mode: 'reported', levelCount: 3 });
  assert.deepEqual(counts(three), { meets: 1, developing: 1, beginning: 0 }, 'no Exceeds on three levels');
});

test('the current view counts students with a score', () => {
  const now = classSummary({ cells, mode: 'current', levelCount: 4, developingPercent: 50 });
  assert.deepEqual([now.there, now.total, now.percent, now.standardCount], [3, 5, 60, 2]);
  assert.deepEqual(counts(now), { met: 3, almost: 1, notYet: 1 });
});

test('a class percent needs enough levels', () => {
  assert.equal(isTooFew(0), false, 'no levels at all is its own message');
  assert.equal(isTooFew(1), true);
  assert.equal(isTooFew(MIN_LEVELS_FOR_CLASS_LEVEL - 1), true);
  assert.equal(isTooFew(MIN_LEVELS_FOR_CLASS_LEVEL), false);
});

test('rows and columns of the report view use the same count', () => {
  assert.deepEqual(reportedTally(cells.filter(({ studentId }) => studentId === 's2'), 4), { there: 0, total: 1, percent: 0 });
  assert.deepEqual(reportedByStandard(cells, 4).get('a'), { there: 2, total: 3, percent: 67 });
  assert.equal(reportedByStandard(cells, 4).get('b').total, 0);
});

test('standards with practice only leave the report view until asked for', () => {
  const practiceOnly = practiceOnlyStandardIds(cells);
  assert.deepEqual([...practiceOnly], ['b'], 'a standard with no work at all is not practice');

  const scope = {
    students: [{ id: 's1', name: 'Test One' }],
    standards: ['a', 'b', 'c'].map((id) => ({ id, code: `RL.5.${id}` })),
    cells,
    hideEmpty: true
  };
  const idsOf = (model) => model.visibleStandards.map((standard) => standard.id);
  assert.deepEqual(idsOf(buildGridRows({ ...scope, hiddenStandardIds: practiceOnly })), ['a']);
  assert.deepEqual(idsOf(buildGridRows(scope)), ['a', 'b']);
});

test('column codes are short, and stay different from each other', () => {
  assert.equal(shortCode('ELA.5.L.2.B'), 'L.2.B');
  assert.equal(shortCode('CCSS.ELA-LITERACY.RL.5.1'), 'RL.5.1');
  assert.equal(shortCode('CCSS.MATH.CONTENT.5.NBT.A.1'), '5.NBT.A.1');
  assert.equal(shortCode('RL.5.1'), 'RL.5.1');
  assert.equal(shortCode('MATH.5.1'), 'MATH.5.1', 'never only a number');
  const labels = shortCodes([
    { id: 1, code: 'ELA.4.L.2' }, { id: 2, code: 'ELA.5.L.2' }, { id: 3, code: 'ELA.5.L.3' }, { id: 4, code: '', name: 'Reading aloud' }
  ]);
  assert.deepEqual([...labels.values()], ['ELA.4.L.2', 'ELA.5.L.2', 'L.3', 'Reading aloud']);
});
