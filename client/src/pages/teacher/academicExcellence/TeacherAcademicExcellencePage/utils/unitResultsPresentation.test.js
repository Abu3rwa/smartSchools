import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_STANDARDS_KEY,
  cellKey,
  choiceToDecision,
  decisionPresentation,
  hasAnyEvidence,
  indexCells,
  indexSummaries,
  isAllStandards,
  isLowerPrecision,
  levelPresentation,
  meetsAnchor,
  reportedBadges,
  reportedLevelPresentation,
  reportedLevelValue,
  resolveUnitSelection,
  selectStartHere,
  sourceTypeLabelKey,
  startHereChipParts,
  supportDecisionFor,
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

test('a null reported level has no level instead of becoming 0 or "null"', () => {
  assert.equal(reportedLevelValue(null), null);
  assert.equal(reportedLevelValue(undefined), null);
  assert.equal(reportedLevelValue(''), null);
  assert.equal(reportedLevelValue('3'), 3);
  assert.equal(reportedLevelPresentation(null, 4).tone, 'none');
  assert.equal(reportedLevelPresentation(null, 4).labelKey, 'unitResults.reportedLevels.none');
  assert.equal(reportedLevelPresentation('', 4).tone, 'none');
  assert.equal(reportedLevelPresentation('3', 4).labelKey, 'unitResults.reportedLevels.meets');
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

test('the unit on screen is the pick, then the current unit, then the first unit', () => {
  const units = [{ key: 'u1' }, { key: 'u2' }, { key: 'u3' }];
  assert.equal(resolveUnitSelection({ requestedKey: 'u2', currentUnitKey: 'u3', units }), 'u2');
  assert.equal(resolveUnitSelection({ requestedKey: 'gone', currentUnitKey: 'u3', units }), 'u3');
  assert.equal(resolveUnitSelection({ requestedKey: '', currentUnitKey: 'gone', units }), 'u1');
  assert.equal(resolveUnitSelection({ units: [] }), '');
  assert.equal(resolveUnitSelection({}), '');
});

test('the All standards choice is never read as a unit key', () => {
  assert.equal(isAllStandards(ALL_STANDARDS_KEY), true);
  assert.equal(isAllStandards('u1'), false);
  assert.equal(isAllStandards(''), false);
  assert.equal(
    resolveUnitSelection({ requestedKey: ALL_STANDARDS_KEY, currentUnitKey: 'u2', units: [{ key: 'u1' }, { key: 'u2' }] }),
    'u2'
  );
});

test('supporting one student is individual and more is a small group', () => {
  assert.equal(supportDecisionFor(0), null);
  assert.equal(supportDecisionFor(1), 'individual');
  assert.equal(supportDecisionFor(2), 'small_group');
  assert.equal(supportDecisionFor(9), 'small_group');
  assert.equal(supportDecisionFor('3'), 'small_group');
});

test('the three cards choices map to the stored decisions', () => {
  assert.equal(choiceToDecision('move_on', 0), 'move_on');
  assert.equal(choiceToDecision('reteach', 5), 'whole_class');
  assert.equal(choiceToDecision('support', 1), 'individual');
  assert.equal(choiceToDecision('support', 4), 'small_group');
  assert.equal(choiceToDecision('support', 0), null);
  assert.equal(choiceToDecision('unknown', 3), null);
});

test('move_on has its own recorded sentence', () => {
  assert.equal(decisionPresentation('move_on').labelKey, 'unitResults.decision.moveOn');
  assert.equal(decisionPresentation('move_on').tone, 'move_on');
});

test('explicit response decisions pass through and extend has its own sentence', () => {
  assert.equal(choiceToDecision('individual', 0), 'individual');
  assert.equal(choiceToDecision('whole_class', 0), 'whole_class');
  assert.equal(choiceToDecision('small_group', 5), 'small_group');
  assert.equal(choiceToDecision('extend', 0), 'extend');
  assert.equal(decisionPresentation('extend').labelKey, 'unitResults.decision.extend');
  assert.equal(decisionPresentation('extend').tone, 'extend');
});

test('Start here keeps actionable summaries in order, up to three', () => {
  const standards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const summaries = [
    { standardId: 'a', decision: 'small_group', met: 1, notYet: 3 },   // assessed 4 → keep
    { standardId: 'b', decision: 'none', met: 5, notYet: 0 },          // none → skip
    { standardId: 'c', decision: 'individual', met: 0, notYet: 2 },    // assessed 2 < 3 → skip
    { standardId: 'd', decision: 'whole_class', met: 2, notYet: 3 }    // assessed 5 → keep
  ];
  const items = selectStartHere(standards, summaries);
  assert.deepEqual(items.map((item) => item.standard.id), ['a', 'd']);
  assert.equal(items[0].assessed, 4);
});

test('Start here respects a custom minimum and cap', () => {
  const standards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const summaries = standards.map((standard) => ({
    standardId: standard.id,
    decision: 'individual',
    met: 0,
    notYet: 2
  }));
  assert.deepEqual(
    selectStartHere(standards, summaries, { minPoints: 2, max: 2 }).map((item) => item.standard.id),
    ['a', 'b']
  );
  assert.deepEqual(selectStartHere(standards, summaries, { minPoints: 5 }), []);
});

test('Start here tolerates missing summaries and missing arrays', () => {
  assert.deepEqual(selectStartHere(), []);
  assert.deepEqual(selectStartHere([{ id: 'a' }], []), []);
  assert.deepEqual(selectStartHere([{ id: 'a' }], [{ standardId: 'x', decision: 'individual', notYet: 5 }]), []);
});

test('Start here chips carry the short code, ratio and decision', () => {
  const parts = startHereChipParts({
    standard: { code: 'ELA.5.L.2.C', name: 'Verb tenses' },
    summary: { decision: 'whole_class', notYet: 9 },
    assessed: 14
  });
  assert.deepEqual(parts, {
    code: 'ELA.5.L.2.C',
    notYet: 9,
    assessed: 14,
    ratio: '9/14',
    decision: 'whole_class'
  });
  assert.equal(startHereChipParts({ standard: { name: 'Fallback' } }).code, 'Fallback');
  assert.equal(startHereChipParts().ratio, '0/0');
});

test('each evidence source maps to its own label, defaulting to gradebook', () => {
  assert.equal(sourceTypeLabelKey('standards_test'), 'hub.assessments.sourceTypes.standard_assignment');
  assert.equal(sourceTypeLabelKey('standards_practice'), 'hub.assessments.sourceTypes.standards_practice');
  assert.equal(sourceTypeLabelKey('google_form'), 'hub.assessments.sourceTypes.google_form');
  assert.equal(sourceTypeLabelKey('in_app_quiz'), 'hub.assessments.sourceTypes.in_app_quiz');
  assert.equal(sourceTypeLabelKey('live_lesson'), 'hub.assessments.sourceTypes.live_lesson');
  assert.equal(sourceTypeLabelKey('gradebook_assessment'), 'hub.assessments.sourceTypes.gradebook_assessment');
  assert.equal(sourceTypeLabelKey('unknown'), 'hub.assessments.sourceTypes.gradebook_assessment');
});
