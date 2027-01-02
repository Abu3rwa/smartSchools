import test from 'node:test';
import assert from 'node:assert/strict';
import {
  currentCellCaption,
  currentCellText,
  reportedCellPercent,
  exactPercent,
  exactReportedLevel,
  DEFAULT_PASS_MARK,
  isAlmostThere,
  levelBands,
  levelStatusGap,
  passMarkFor,
  statusPresentation,
  studentNextStepKey,
  ALL_STANDARDS_KEY,
  cellKey,
  choiceToDecision,
  decisionPresentation,
  defaultSourceRole,
  formatSourceDate,
  groupSourcesByLink,
  hasAnyEvidence,
  indexCells,
  indexSummaries,
  isAllStandards,
  isGenericSourceTitle,
  isLowerPrecision,
  levelPresentation,
  meetsAnchor,
  reportedBadges,
  reportedBasisLines,
  reportedCellCaption,
  reportedCellMarker,
  reportedDrawerDetail,
  reportedLevelPresentation,
  reportedLevelValue,
  resolveUnitSelection,
  sourceDisplayTitle,
  sourceKey,
  sourceLinkPayload,
  sourceStandardCodes,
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
    ['overridden', 'confirm']
  );
  assert.deepEqual(
    badges.map((badge) => badge.labelKey),
    [
      'unitResults.reported.overridden',
      'unitResults.reported.confirm'
    ]
  );
  assert.equal(badges[1].shortKey, 'unitResults.reported.shortConfirm');
});

test('the cell shows one short marker, preferring the teacher\'s own decision then a check', () => {
  assert.equal(reportedCellMarker({}), null);
  assert.equal(reportedCellMarker({ provisional: true }), null);
  assert.equal(reportedCellMarker({ provisional: true, needsConfirmation: true }).tone, 'confirm');
  assert.equal(
    reportedCellMarker({ overridden: true, provisional: true, needsConfirmation: true }).tone,
    'overridden'
  );
  assert.equal(reportedCellMarker({ needsConfirmation: true }).shortKey, 'unitResults.reported.shortConfirm');
  assert.equal(reportedCellMarker({ overridden: true }).shortKey, 'unitResults.reported.shortOverridden');
});

const reportedCell = (level, percent, extra = {}, basis = {}) => ({
  level,
  ...extra,
  basis: {
    percent,
    method: 'latest',
    correct: 8,
    total: 10,
    unitemised: false,
    sources: [{ title: 'Grammar quiz', sourceType: 'in_app_quiz', date: '2026-12-10T08:00:00Z' }],
    ...basis
  }
});

test('a reported cell shows the percent cut down, never rounded up', () => {
  assert.deepEqual(reportedCellCaption(reportedCell(2, 79.6)), { tone: 'percent', percent: 79.6 });
  assert.equal(reportedCellCaption(reportedCell(3, 80)).percent, 80);
  assert.equal(reportedCellCaption(reportedCell(3, 99)).percent, 99);
});

test('override, check, practice and teacher score replace the percent', () => {
  const t = (key) => key;
  const overridden = reportedCell(3, 62, { overridden: true });
  assert.equal(reportedCellCaption(overridden).labelKey, 'unitResults.reported.shortOverridden');
  assert.deepEqual(reportedBasisLines(overridden, t), []);
  assert.equal(reportedDrawerDetail(overridden), null);

  const check = reportedCell(3, 86, { needsConfirmation: true });
  assert.equal(reportedCellCaption(check).labelKey, 'unitResults.reported.shortConfirm');
  assert.ok(reportedBasisLines(check, t).includes('unitResults.reported.percentLine'));

  assert.equal(
    reportedCellCaption({ level: null, basis: null }, { hasEvidence: true }).labelKey,
    'unitResults.reported.shortPractice'
  );
  assert.equal(reportedCellCaption({ level: null, basis: null }), null);

  const teacher = reportedCell(3, 80, {}, { teacherScoreOnly: true });
  assert.equal(reportedCellCaption(teacher).labelKey, 'unitResults.reported.teacherScore');
  assert.equal(reportedBasisLines(teacher, t).includes('unitResults.reported.percentLine'), false);
});

test('the tooltip names the method and the latest work', () => {
  const t = (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key);
  const lines = reportedBasisLines(reportedCell(3, 86, {}, { method: 'median_last_3' }), t, 'en');
  assert.deepEqual(lines, [
    'unitResults.reported.percentLine 86',
    'unitResults.reported.method.median_last_3',
    'unitResults.reported.latestWork Grammar quiz, Dec 10'
  ]);
});

test('the drawer warns under 5 questions only when every mark has its questions', () => {
  assert.equal(reportedDrawerDetail(reportedCell(3, 100, {}, { correct: 4, total: 4 })).fewQuestions, 4);
  assert.equal(reportedDrawerDetail(reportedCell(3, 80, {}, { total: 5 })).fewQuestions, null);
  assert.equal(reportedDrawerDetail(reportedCell(3, 80, {}, { total: 3, unitemised: true })).fewQuestions, null);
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
  assert.equal(sourceTypeLabelKey('reading_lesson'), 'hub.assessments.sourceTypes.reading_lesson');
  assert.equal(sourceTypeLabelKey('google_form'), 'hub.assessments.sourceTypes.google_form');
  assert.equal(sourceTypeLabelKey('in_app_quiz'), 'hub.assessments.sourceTypes.in_app_quiz');
  assert.equal(sourceTypeLabelKey('live_lesson'), 'hub.assessments.sourceTypes.live_lesson');
  assert.equal(sourceTypeLabelKey('gradebook_assessment'), 'hub.assessments.sourceTypes.gradebook_assessment');
  assert.equal(sourceTypeLabelKey('unknown'), 'hub.assessments.sourceTypes.gradebook_assessment');
});

test('generic source titles are detected regardless of case and spacing', () => {
  assert.equal(isGenericSourceTitle('Manual Assessment'), true);
  assert.equal(isGenericSourceTitle('  manual   assessment '), true);
  assert.equal(isGenericSourceTitle(''), true);
  assert.equal(isGenericSourceTitle('Untitled'), true);
  assert.equal(isGenericSourceTitle('Perfect Verb Tenses Test'), false);
});

test('source display titles keep real titles and fall back to standard + date', () => {
  const standardsById = new Map([
    ['std-1', { id: 'std-1', code: 'ELA.5.L.1.B', name: 'Perfect verb tenses' }]
  ]);
  const source = {
    sourceType: 'standards_test',
    sourceId: 'sa-1',
    title: 'Unit 3 test',
    date: '2026-11-06T12:00:00.000Z',
    standardIds: ['std-1']
  };
  assert.deepEqual(sourceStandardCodes(source, standardsById), ['ELA.5.L.1.B']);
  assert.equal(
    sourceDisplayTitle({ source, language: 'en', standardCodes: ['ELA.5.L.1.B'] }),
    'Unit 3 test'
  );

  const generic = { ...source, sourceType: 'gradebook_assessment', title: 'Manual Assessment' };
  const title = sourceDisplayTitle({ source: generic, language: 'en', standardCodes: ['ELA.5.L.1.B'] });
  assert.match(title, /^ELA\.5\.L\.1\.B · /);

  const bare = { sourceType: 'standards_test', sourceId: 'sa-2', title: '' };
  const t = (key) => `label:${key}`;
  assert.equal(
    sourceDisplayTitle({ source: bare, t }),
    'label:hub.assessments.sourceTypes.standard_assignment'
  );
});

test('source standard codes resolve names and de-duplicate', () => {
  const standardsById = new Map([
    ['std-1', { id: 'std-1', code: '5.NF.1' }],
    ['std-2', { id: 'std-2', name: 'Compare fractions' }]
  ]);
  assert.deepEqual(
    sourceStandardCodes({ standardIds: ['std-1', 'std-2', 'std-1'] }, standardsById),
    ['5.NF.1', 'Compare fractions']
  );
  assert.deepEqual(sourceStandardCodes({ standardId: 'std-2' }, standardsById), ['Compare fractions']);
  assert.deepEqual(sourceStandardCodes({}, standardsById), []);
});

test('formatSourceDate handles valid, empty and invalid values', () => {
  assert.equal(formatSourceDate(''), '');
  assert.equal(formatSourceDate('not-a-date'), '');
  assert.ok(formatSourceDate('2026-11-06T12:00:00.000Z', 'en').length > 0);
});

test('sources split into linked and unlinked groups keeping order', () => {
  const sources = [
    { sourceType: 'standards_test', sourceId: 'a', linked: true },
    { sourceType: 'gradebook_assessment', sourceId: 'b', linked: false },
    { sourceType: 'google_form', sourceId: 'c', linked: true }
  ];
  const grouped = groupSourcesByLink(sources);
  assert.deepEqual(grouped.linked.map((source) => source.sourceId), ['a', 'c']);
  assert.deepEqual(grouped.unlinked.map((source) => source.sourceId), ['b']);
  assert.deepEqual(groupSourcesByLink(), { linked: [], unlinked: [] });
});

test('source link payloads follow the existing unit assessment link model', () => {
  assert.deepEqual(
    sourceLinkPayload({ sourceType: 'standards_test', sourceId: 'sa-1' }, 'unit_test'),
    { role: 'unit_test', sourceType: 'standard_assignment', standardAssignmentId: 'sa-1' }
  );
  assert.deepEqual(
    sourceLinkPayload({ sourceType: 'gradebook_assessment', sourceId: 'g-1' }, 'quick_check'),
    { role: 'quick_check', sourceType: 'gradebook_assessment', assessmentGroupId: 'g-1' }
  );
  assert.deepEqual(
    sourceLinkPayload({ sourceType: 'google_form', sourceId: 'form-1' }, 'pre_check'),
    { role: 'pre_check', sourceType: 'google_form', formAssignmentId: 'form-1' }
  );
  assert.equal(sourceLinkPayload({ sourceType: 'standards_practice', sourceId: 'sp-1' }, 'quick_check'), null);
  assert.equal(sourceLinkPayload({ sourceType: 'live_lesson', sourceId: 'l-1' }, 'quick_check'), null);
  assert.equal(sourceLinkPayload({ sourceType: 'teacher_check', sourceId: 't-1' }, 'quick_check'), null);
  assert.equal(sourceLinkPayload({ sourceType: 'standards_test', sourceId: 'sa-1' }, ''), null);
});

test('default source role follows the assessment purpose', () => {
  assert.equal(defaultSourceRole({ sourceType: 'gradebook_assessment', purpose: 'summative' }), 'unit_test');
  assert.equal(defaultSourceRole({ sourceType: 'google_form', purpose: 'formative' }), 'quick_check');
  assert.equal(defaultSourceRole({ sourceType: 'standards_test', purpose: 'unclassified' }), 'unit_test');
  assert.equal(defaultSourceRole({ sourceType: 'gradebook_assessment', purpose: 'unclassified' }), 'quick_check');
});

test('sourceKey combines the source type and id', () => {
  assert.equal(sourceKey({ sourceType: 'standards_test', sourceId: 'sa-1' }), 'standards_test:sa-1');
  assert.equal(sourceKey(), ':');
});

test('a not-yet cell at or above the Developing cut reads as almost there, display only', () => {
  const cell = (percent) => ({ level: 'not_yet', latest: { percent } });
  assert.equal(isAlmostThere(cell(73), 50), true);
  assert.equal(isAlmostThere(cell(50), 50), true);
  assert.equal(isAlmostThere(cell(18), 50), false);
  assert.equal(isAlmostThere({ level: 'met', latest: { percent: 90 } }, 50), false);
  assert.equal(statusPresentation('not_yet', { almost: true }).labelKey, 'unitResults.levels.almost');
  assert.equal(statusPresentation('not_yet').labelKey, 'unitResults.levels.notYet');
  assert.equal(statusPresentation('met', { almost: true }).labelKey, 'unitResults.levels.met');
});

test('a cell with work but no reported level is marked practice only', () => {
  assert.equal(reportedCellMarker({ level: null }, { hasEvidence: true }).tone, 'practice');
  assert.equal(reportedCellMarker({ level: null }, { hasEvidence: false }), null);
  assert.equal(reportedCellMarker({ level: 2 }, { hasEvidence: true }), null);
  assert.equal(reportedCellMarker({ level: 2, overridden: true }, { hasEvidence: true }).tone, 'overridden');
});

test('level bands come from the school policy', () => {
  assert.deepEqual(levelBands({ levelCount: 4, developingPercent: 50, meetsPercent: 80 }), {
    levelCount: 4, developing: 50, meets: 80, developingTop: 79, hasExceeds: true
  });
  assert.equal(levelBands({ levelCount: 3 }).hasExceeds, false);
  assert.equal(levelBands(undefined).meets, 80);
  assert.equal(passMarkFor({ masteryThreshold: 70 }), 70);
  assert.equal(passMarkFor({}), DEFAULT_PASS_MARK);
});

test('level and status gaps are explained, agreement is not', () => {
  const latest = { sourceTitle: 'Exit ticket', date: '2026-11-20T00:00:00.000Z', percent: 90 };
  const basis = { sourceTitle: 'Unit test', date: '2026-11-08T00:00:00.000Z', percent: 64 };
  const ahead = levelStatusGap({ level: 'met', latest, reported: { level: 2, basis } }, 4);
  assert.equal(ahead.key, 'unitResults.drawer.gap.statusAhead');
  assert.equal(ahead.values.level, 2);
  assert.equal(ahead.values.reportDate, '2026-11-08');
  assert.equal(ahead.values.latestPercent, 90);
  assert.equal(levelStatusGap({ level: 'not_yet', latest, reported: { level: 3, basis } }, 4).key, 'unitResults.drawer.gap.statusBehind');
  assert.equal(levelStatusGap({ level: 'met', latest, reported: { level: 3, basis } }, 4), null);
  assert.equal(levelStatusGap({ level: 'not_yet', latest, reported: { level: 2, basis } }, 4), null);
  assert.equal(levelStatusGap({ level: 'met', latest, reported: { level: null } }, 4).key, 'unitResults.drawer.gap.practiceOnly');
  assert.equal(levelStatusGap({ level: 'met', latest, reported: { level: 2, overridden: true } }, 4).key, 'unitResults.drawer.gap.overridden');
  assert.equal(levelStatusGap({ level: 'no_evidence', reported: { level: null } }, 4), null);
});

test('the student next step follows that student, not the class', () => {
  assert.equal(studentNextStepKey({ level: 'met' }), 'unitResults.drawer.next.met');
  assert.equal(studentNextStepKey({ level: 'not_yet' }, { almost: true }), 'unitResults.drawer.next.almost');
  assert.equal(studentNextStepKey({ level: 'not_yet' }), 'unitResults.drawer.next.reteach');
  assert.equal(studentNextStepKey(null), 'unitResults.drawer.next.assess');
});

test('with the new scoring on, the next step, the almost mark and the gap follow the 0-4 status', () => {
  const view = (status, state = 'scored') => ({ teachingStatus: { view: { state, status, scale4: 3.2 } } });
  // Old engine says not yet at 73%, new scoring says Meets: the drawer must say Meets.
  const meets = { level: 'not_yet', latest: { percent: 73 }, ...view('meets') };
  assert.equal(studentNextStepKey(meets), 'unitResults.drawer.next.met');
  assert.equal(isAlmostThere(meets, 50), false);
  assert.equal(studentNextStepKey({ level: 'met', ...view('approaching') }), 'unitResults.drawer.next.approaching');
  assert.equal(studentNextStepKey({ level: 'met', ...view('not_yet') }), 'unitResults.drawer.next.reteach');
  assert.equal(studentNextStepKey({ level: 'met', ...view(null, 'early_read') }), 'unitResults.drawer.next.early');
  assert.equal(studentNextStepKey({ level: 'met', ...view(null, 'not_counted') }), 'unitResults.drawer.next.assess');
  // Without the new scoring the old mapping stays: approaching reads as close.
  assert.equal(studentNextStepKey({ level: 'approaching' }), 'unitResults.drawer.next.almost');
  // Reported level 3 agrees with a new-scoring Meets even though the old level is not_yet.
  assert.equal(levelStatusGap({ ...meets, reported: { level: 3, basis: {} } }, 4), null);
});

test('a reported level shows how far it is from the next one, and never becomes it', () => {
  const policy = { levelCount: 4, developingPercent: 50, meetsPercent: 80 };
  const shown = (level, percent, rules = policy) => exactReportedLevel(reportedCell(level, percent), rules);
  assert.deepEqual([shown(1, 0), shown(1, 35), shown(1, 49.999)], ['1.00', '1.70', '1.99']);
  assert.deepEqual([shown(2, 50), shown(2, 60.4), shown(2, 79.6), shown(2, 79.999)], ['2.00', '2.34', '2.98', '2.99']);
  assert.deepEqual([shown(3, 80), shown(3, 90), shown(3, 100), shown(4, 100)], ['3.00', '3.50', '3.99', '4.00']);

  const five = { ...policy, levelCount: 5 };
  assert.deepEqual([shown(2, 60, five), shown(3, 65, five), shown(4, 90, five), shown(5, 100, five)], ['2.66', '3.00', '4.50', '5.00']);
  assert.equal(shown(3, 90, { ...policy, levelCount: 3 }), '3.00', 'the top level has no next one');
});

test('a level without its own percent stays whole', () => {
  assert.equal(exactReportedLevel(reportedCell(3, 60, { overridden: true })), '3');
  assert.equal(exactReportedLevel(reportedCell(3, 80, {}, { teacherScoreOnly: true })), '3');
  assert.equal(exactReportedLevel({ level: 2, basis: null }), '2');
  assert.equal(exactReportedLevel({ level: null }), '–');
  assert.equal(exactReportedLevel(null), '–');
});

test('percents are cut to two decimals, never rounded up', () => {
  assert.deepEqual([79.6, 79.999, 200 / 3, 80, 0, null, ''].map(exactPercent), [79.6, 79.99, 66.66, 80, 0, null, null]);
});

test('the current status shows its latest percent, or the teacher score', () => {
  assert.equal(currentCellCaption({ percent: 66.6667, sourceType: 'standards_test' }), '66.66%');
  assert.equal(currentCellCaption({ percent: 75, scale4: 3, sourceType: 'teacher_check' }), '3/4');
  assert.equal(currentCellCaption({ percent: null }), '');
  assert.equal(currentCellCaption(null), '');
});

test('a current status cell reads as a whole percent and one word', () => {
  const textOf = (cell, options) => { const { value, wordKey } = currentCellText(cell, options); return [value, wordKey.split('.').pop()]; };
  assert.deepEqual(textOf({ level: 'met', latest: { percent: 96.66 } }), ['97%', 'met']);
  assert.deepEqual(textOf({ level: 'not_yet', latest: { percent: 70 } }, { almost: true }), ['70%', 'almost']);
  assert.deepEqual(textOf({ level: 'not_yet', latest: { percent: 30 } }), ['30%', 'notYet']);
  assert.deepEqual(textOf({ level: 'met', latest: { percent: 75, scale4: 3, sourceType: 'teacher_check' } }), ['3/4', 'met']);
  assert.deepEqual(textOf({ level: 'no_evidence' }), ['–', '']);
  assert.deepEqual(textOf(null), ['–', '']);
  const view = (state, status, percent) => ({ level: 'met', teachingStatus: { view: { state, status, percent } } });
  assert.deepEqual(textOf(view('scored', 'approaching', 62.5)), ['63%', 'almost']);
  assert.deepEqual(textOf(view('scored', 'exceeds', 95)), ['95%', 'met']);
  assert.deepEqual(textOf(view('early_read', null, 50)), ['~50%', 'early']);
  assert.deepEqual(textOf(view('not_counted')), ['–', '']);
});

test('a report level has a whole percent only when a percent made it', () => {
  assert.equal(reportedCellPercent(reportedCell(2, 66.66)), '67%');
  assert.equal(reportedCellPercent(reportedCell(3, 60, { overridden: true })), '');
  assert.equal(reportedCellPercent(reportedCell(3, 80, {}, { teacherScoreOnly: true })), '');
  assert.equal(reportedCellPercent({ level: null }), '');
  assert.equal(reportedCellPercent(null), '');
});
