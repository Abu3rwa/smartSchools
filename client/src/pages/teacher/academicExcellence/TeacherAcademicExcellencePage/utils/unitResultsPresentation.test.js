import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cellKey,
  decisionPresentation,
  hasAnyEvidence,
  indexCells,
  indexSummaries,
  isLowerPrecision,
  levelPresentation,
  meetsAnchor,
  reportedBadges,
  reportedLevelPresentation,
  unitOptionLabel
} from './unitResultsPresentation.js';

test('each level has its own class, symbol and label (never colour alone)', () => {
  const met = levelPresentation('met');
  const notYet = levelPresentation('not_yet');
  const none = levelPresentation('no_evidence');

  assert.deepEqual(
    [met.symbol, notYet.symbol, none.symbol],
    ['✓', '✗', '–']
  );
  assert.deepEqual(
    [met.className, notYet.className, none.className],
    ['mastered', 'at_risk', 'not_started']
  );
  assert.equal(new Set([met.labelKey, notYet.labelKey, none.labelKey]).size, 3);
});

test('an unknown level falls back to no_evidence', () => {
  assert.equal(levelPresentation('mystery'), levelPresentation('no_evidence'));
  assert.equal(levelPresentation(undefined), levelPresentation('no_evidence'));
});

test('every reteach decision maps to a distinct tone and sentence key', () => {
  const keys = ['none', 'individual', 'small_group', 'whole_class']
    .map((decision) => decisionPresentation(decision).labelKey);
  assert.equal(new Set(keys).size, 4);
  assert.equal(decisionPresentation('unknown').tone, 'none');
  assert.equal(decisionPresentation('whole_class').tone, 'whole_class');
});

test('only question precision counts as precise', () => {
  assert.equal(isLowerPrecision('question'), false);
  assert.equal(isLowerPrecision('standard_section'), true);
  assert.equal(isLowerPrecision('whole_assessment'), true);
  assert.equal(isLowerPrecision(null), false);
});

test('cells are indexed by student and standard together', () => {
  const map = indexCells([
    { studentId: 's1', standardId: 'a', level: 'met' },
    { studentId: 's1', standardId: 'b', level: 'not_yet' },
    null
  ]);
  assert.equal(map.size, 2);
  assert.equal(map.get(cellKey('s1', 'b')).level, 'not_yet');
  assert.equal(map.get(cellKey('s1', 'missing')), undefined);
});

test('summaries are indexed by standard id', () => {
  const map = indexSummaries([{ standardId: 'a', met: 3 }, { standardId: 'b', notYet: 1 }]);
  assert.equal(map.get('a').met, 3);
  assert.equal(map.get('b').notYet, 1);
  assert.equal(map.size, 2);
});

test('a grid has evidence only when at least one cell is not no_evidence', () => {
  assert.equal(hasAnyEvidence([]), false);
  assert.equal(hasAnyEvidence([{ level: 'no_evidence' }]), false);
  assert.equal(hasAnyEvidence([{ level: 'no_evidence' }, { level: 'met' }]), true);
});

test('insufficient has its own symbol, class and label', () => {
  const insufficient = levelPresentation('insufficient');
  assert.equal(insufficient.symbol, '?');
  assert.equal(insufficient.className, 'insufficient');
  assert.equal(insufficient.labelKey, 'unitResults.levels.insufficient');
});

test('meets sits at level 3 unless the scale has five levels', () => {
  assert.equal(meetsAnchor(3), 3);
  assert.equal(meetsAnchor(4), 3);
  assert.equal(meetsAnchor(5), 4);
});

test('reported levels map to tones and labels on each scale', () => {
  const tones = (levelCount) => [1, 2, 3, 4]
    .map((level) => reportedLevelPresentation(level, levelCount).tone);
  assert.deepEqual(tones(4), ['beginning', 'developing', 'meets', 'exceeds']);
  assert.deepEqual(tones(5), ['beginning', 'developing', 'developing', 'meets']);
  assert.equal(reportedLevelPresentation(undefined, 4).tone, 'none');
  assert.equal(
    reportedLevelPresentation(3, 4).labelKey,
    'unitResults.reportedLevels.meets'
  );
});

test('reported badges appear only for the flags that are set', () => {
  assert.deepEqual(reportedBadges({}), []);
  const badges = reportedBadges({ overridden: true, provisional: true, needsConfirmation: true });
  assert.deepEqual(
    badges.map((badge) => badge.tone),
    ['overridden', 'provisional', 'confirm']
  );
  assert.deepEqual(
    badges.map((badge) => badge.labelKey),
    [
      'unitResults.reported.overridden',
      'unitResults.reported.provisional',
      'unitResults.reported.confirm'
    ]
  );
});

test('the unit option label exposes title and weeks without throwing', () => {
  assert.deepEqual(unitOptionLabel({ title: ' Poetry ', startWeek: 3, endWeek: 5 }), {
    title: 'Poetry',
    startWeek: 3,
    endWeek: 5
  });
  assert.deepEqual(unitOptionLabel({}), { title: '', startWeek: null, endWeek: null });
});
