import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_QUEUE_SORT,
  QUEUE_LANES,
  assessedOf,
  buildQueueCards,
  buildRecheckUsage,
  groupByLane,
  indexCyclesByStandard,
  isBulkMoveOnEligible,
  laneCounts,
  laneForStandard,
  notYetPercent,
  notYetSeverity,
  primaryActionFor,
  recheckUsageFor,
  RESPONSE_ACTION_LABEL_KEYS,
  responseActionsFor,
  runningStage,
  selectBulkMoveOnCandidates,
  selectStartHere,
  sortQueueCards,
  stillNotYetAfterRecheck,
  suggestionDecisionFor,
  summaryCounts,
  whyForStandard,
  hasStarted,
  savedPlanFor,
  studentsNeedingHelp
} from './decisionQueue.js';

const summary = (overrides = {}) => ({
  standardId: 'std1',
  met: 0,
  notYet: 0,
  decision: 'none',
  ...overrides
});

const openCycle = (overrides = {}) => ({
  id: 'cycle1',
  standardId: 'std1',
  status: 'open',
  decision: 'small_group',
  studentIds: ['s1', 's2'],
  actions: [{ type: 'practice' }],
  outcomes: null,
  ...overrides
});

test('not enough answers only when no student has a score', () => {
  assert.equal(laneForStandard({ summary: summary({ met: 0, notYet: 0 }) }), 'not_enough');
  assert.equal(laneForStandard({ summary: summary({ met: 1, notYet: 0, decision: 'move_on' }) }), 'on_track');
  assert.equal(laneForStandard({ summary: summary({ met: 0, notYet: 1, decision: 'individual' }) }), 'needs_decision');
  assert.equal(assessedOf(summary({ met: 2, notYet: 1 })), 3);
});

test('enough answers with no not-yet students is on track', () => {
  assert.equal(
    laneForStandard({ summary: summary({ met: 4, notYet: 0, decision: 'move_on' }) }),
    'on_track'
  );
});

test('enough answers with not-yet students needs a decision', () => {
  assert.equal(
    laneForStandard({ summary: summary({ met: 2, notYet: 2, decision: 'small_group' }) }),
    'needs_decision'
  );
});

test('an open cycle runs, and a ready-to-close cycle is its own lane', () => {
  assert.equal(
    laneForStandard({ summary: summary({ met: 2, notYet: 2 }), cycle: openCycle() }),
    'support_running'
  );
  assert.equal(
    laneForStandard({
      summary: summary({ met: 2, notYet: 2 }),
      cycle: openCycle({ outcomes: { readyToClose: true, counts: { supported: 2, metAfterSupport: 2 } } })
    }),
    'ready_to_close'
  );
});

test('a closed move-on cycle stays on track even if old numbers would say otherwise', () => {
  assert.equal(
    laneForStandard({
      summary: summary({ met: 2, notYet: 2 }),
      cycle: { status: 'closed', decision: 'move_on', studentIds: [] }
    }),
    'on_track'
  );
});

test('the main button follows the engine suggestion, never invents one', () => {
  assert.equal(primaryActionFor({ lane: 'needs_decision', decision: 'whole_class' }), 'teach');
  assert.equal(primaryActionFor({ lane: 'needs_decision', decision: 'small_group' }), 'practice');
  assert.equal(primaryActionFor({ lane: 'needs_decision', decision: 'individual' }), 'practice');
  assert.equal(primaryActionFor({ lane: 'needs_decision', decision: 'move_on' }), 'move_on');
  assert.equal(primaryActionFor({ lane: 'needs_decision', decision: 'none' }), null);
  assert.equal(primaryActionFor({ lane: 'support_running' }), null);
  assert.equal(primaryActionFor({ lane: 'needs_decision', decision: 'small_group', againCount: 2 }), 'teach');
  assert.equal(primaryActionFor({ lane: 'ready_to_close' }), 'close_cycle');
  assert.equal(primaryActionFor({ lane: 'on_track', decision: 'move_on' }), null);
  assert.equal(primaryActionFor({ lane: 'not_enough' }), null);
});

test('the why line carries the real numbers behind each lane', () => {
  assert.deepEqual(
    whyForStandard({ summary: summary({ met: 0, notYet: 0 }) }),
    { key: 'responses.why.notEnough', values: {} }
  );
  assert.deepEqual(
    whyForStandard({ summary: summary({ met: 3, notYet: 1, decision: 'individual' }) }),
    { key: 'responses.why.individual', values: { notYet: 1, assessed: 4 } }
  );
  assert.deepEqual(
    whyForStandard({ summary: summary({ met: 2, notYet: 3, decision: 'whole_class' }) }),
    { key: 'responses.why.wholeClass', values: { notYet: 3, assessed: 5 } }
  );
  assert.deepEqual(
    whyForStandard({
      summary: summary({ met: 3, notYet: 0 }),
      cycle: { status: 'closed', decision: 'move_on' }
    }),
    { key: 'responses.why.onTrack', values: { met: 3, assessed: 3 } }
  );
  assert.deepEqual(
    whyForStandard({
      summary: summary({ met: 2, notYet: 2 }),
      cycle: openCycle({ outcomes: { readyToClose: true, counts: { supported: 2, metAfterSupport: 2 } } })
    }),
    { key: 'responses.why.readyToClose', values: { supported: 2, metAfterSupport: 2 } }
  );
});

test('the why line states the school thresholds only when the results carry them', () => {
  const reteach = { wholeClassPercent: 50, individualMaxStudents: 3 };
  assert.deepEqual(
    whyForStandard({
      summary: summary({ met: 2, notYet: 3, decision: 'whole_class' }),
      reteach,
      masteryThreshold: 80
    }),
    {
      key: 'responses.why.wholeClass',
      values: { notYet: 3, assessed: 5 },
      rule: {
        key: 'responses.why.rule.wholeClass',
        values: { wholeClassPercent: 50, individualMax: 3, masteryThreshold: 80 }
      }
    }
  );
  assert.equal(
    whyForStandard({
      summary: summary({ met: 8, notYet: 6, decision: 'small_group' }),
      reteach,
      masteryThreshold: 70
    }).rule.key,
    'responses.why.rule.smallGroup'
  );
  assert.equal(
    whyForStandard({
      summary: summary({ met: 3, notYet: 1, decision: 'individual' }),
      reteach,
      masteryThreshold: 70
    }).rule.key,
    'responses.why.rule.individual'
  );
  assert.equal(
    whyForStandard({ summary: summary({ met: 8, notYet: 6, decision: 'small_group' }), reteach }).rule,
    undefined
  );
  assert.equal(
    whyForStandard({ summary: summary({ met: 8, notYet: 6, decision: 'small_group' }), masteryThreshold: 70 }).rule,
    undefined
  );
});

test('queue cards pass the school thresholds and the standard\'s own bar into the why line', () => {
  const cards = buildQueueCards({
    standards: [{ id: 's1', code: 'X', masteryThreshold: 75 }],
    summaries: [summary({ standardId: 's1', met: 8, notYet: 6, decision: 'small_group' })],
    reteach: { wholeClassPercent: 50, individualMaxStudents: 3 }
  });
  assert.deepEqual(cards[0].why.rule.values, {
    wholeClassPercent: 50,
    individualMax: 3,
    masteryThreshold: 75
  });
});

test('bulk move-on only takes standards the engine already sees as secure', () => {
  assert.equal(
    isBulkMoveOnEligible({ summary: summary({ met: 3, notYet: 0, decision: 'move_on' }) }),
    true
  );
  assert.equal(
    isBulkMoveOnEligible({ summary: summary({ met: 3, notYet: 1, decision: 'individual' }) }),
    false
  );
  assert.equal(
    isBulkMoveOnEligible({ summary: summary({ met: 1, notYet: 0 }) }),
    true
  );
  assert.equal(
    isBulkMoveOnEligible({ summary: summary({ met: 0, notYet: 0 }) }),
    false
  );
  assert.equal(
    isBulkMoveOnEligible({
      summary: summary({ met: 3, notYet: 0 }),
      cycle: openCycle()
    }),
    false
  );
  assert.equal(
    isBulkMoveOnEligible({
      summary: summary({ met: 3, notYet: 0 }),
      cycle: { status: 'closed', decision: 'move_on' }
    }),
    false
  );
});

test('candidates are collected in the standards order, skipping ineligible ones', () => {
  const standards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const summaries = [
    { standardId: 'a', met: 3, notYet: 0, decision: 'move_on' },
    { standardId: 'b', met: 3, notYet: 1, decision: 'individual' },
    { standardId: 'c', met: 4, notYet: 0, decision: 'move_on' }
  ];
  const candidates = selectBulkMoveOnCandidates({ standards, summaries });
  assert.deepEqual(candidates.map((item) => item.standard.id), ['a', 'c']);
});

test('queue cards group into the five lanes in order and count correctly', () => {
  const cards = [
    { standard: { id: '1' }, lane: 'on_track' },
    { standard: { id: '2' }, lane: 'needs_decision' },
    { standard: { id: '3' }, lane: 'needs_decision' },
    { standard: { id: '4' }, lane: 'not_enough' }
  ];
  const groups = groupByLane(cards);
  assert.deepEqual(groups.map((group) => group.lane), QUEUE_LANES);
  assert.deepEqual(laneCounts(cards), {
    needs_decision: 2,
    ready_to_close: 0,
    support_running: 0,
    on_track: 1,
    not_enough: 1
  });
});

test('cards are built only from standards that have a summary', () => {
  const standards = [{ id: 'std1' }, { id: 'std2' }];
  const summaries = [summary({ standardId: 'std1', met: 3, notYet: 0, decision: 'move_on' })];
  const cards = buildQueueCards({ standards, summaries });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].standard.id, 'std1');
  assert.equal(cards[0].lane, 'on_track');
});

test('one shared count breakdown separates assessed from no-evidence students', () => {
  assert.deepEqual(summaryCounts({ met: 8, notYet: 6, insufficient: 0, noEvidence: 1 }), {
    met: 8,
    notYet: 6,
    approaching: 0,
    insufficient: 0,
    noEvidence: 1,
    assessed: 14,
    total: 15
  });
  assert.deepEqual(summaryCounts(null), {
    met: 0,
    notYet: 0,
    approaching: 0,
    insufficient: 0,
    noEvidence: 0,
    assessed: 0,
    total: 0
  });
  assert.equal(assessedOf({ met: 8, notYet: 6, noEvidence: 1 }), 14);
});

test('not-yet share drives the percent text and severity band', () => {
  assert.equal(notYetPercent(summary({ met: 8, notYet: 6 })), 43);
  assert.equal(notYetPercent(summary({ met: 0, notYet: 0 })), 0);
  assert.equal(notYetSeverity(summary({ met: 5, notYet: 5 })), 'high');
  assert.equal(notYetSeverity(summary({ met: 6, notYet: 4 })), 'medium');
  assert.equal(notYetSeverity(summary({ met: 3, notYet: 1 })), 'medium');
  assert.equal(notYetSeverity(summary({ met: 4, notYet: 1 })), 'low');
  assert.equal(notYetSeverity(summary({ met: 0, notYet: 0 })), 'low');
});

test('needs-a-decision cards put the most students first, then the highest share, then the name', () => {
  const cards = [
    { standard: { id: 'low' }, lane: 'needs_decision', summary: summary({ met: 9, notYet: 1 }) },
    { standard: { id: 'high' }, lane: 'needs_decision', summary: summary({ met: 2, notYet: 8 }) },
    { standard: { id: 'mid' }, lane: 'needs_decision', summary: summary({ met: 6, notYet: 4 }) },
    { standard: { id: 'tieSecond', name: 'Verbs' }, lane: 'needs_decision', summary: summary({ met: 3, notYet: 3 }) },
    { standard: { id: 'tieFirst', name: 'Nouns' }, lane: 'needs_decision', summary: summary({ met: 3, notYet: 3 }) },
    { standard: { id: 'smallShare' }, lane: 'needs_decision', summary: summary({ met: 6, notYet: 3 }) }
  ];
  assert.deepEqual(
    sortQueueCards(cards).map((card) => card.standard.id),
    ['high', 'mid', 'tieFirst', 'tieSecond', 'smallShare', 'low']
  );
  assert.deepEqual(
    sortQueueCards(cards, 'standard').map((card) => card.standard.id),
    ['low', 'high', 'mid', 'tieSecond', 'tieFirst', 'smallShare']
  );
  const needs = groupByLane(cards).find((group) => group.lane === 'needs_decision');
  assert.deepEqual(
    needs.cards.map((card) => card.standard.id),
    ['high', 'mid', 'tieFirst', 'tieSecond', 'smallShare', 'low']
  );
  assert.equal(DEFAULT_QUEUE_SORT, 'not_yet');
});

test('sorting needs-a-decision leaves the other lanes in standards order', () => {
  const cards = [
    { standard: { id: 'a' }, lane: 'on_track', summary: summary({ met: 3, notYet: 0 }) },
    { standard: { id: 'b' }, lane: 'on_track', summary: summary({ met: 3, notYet: 0 }) }
  ];
  const onTrack = groupByLane(cards).find((group) => group.lane === 'on_track');
  assert.deepEqual(onTrack.cards.map((card) => card.standard.id), ['a', 'b']);
});

test('Start here lists the same standards, in the same order, as Do next', () => {
  const standards = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id }));
  const summaries = [
    summary({ standardId: 'a', decision: 'individual', met: 4, notYet: 1 }),
    summary({ standardId: 'b', decision: 'move_on', met: 5, notYet: 0 }),
    summary({ standardId: 'c', decision: 'none', met: 0, notYet: 0 }),
    summary({ standardId: 'd', decision: 'whole_class', met: 1, notYet: 6 }),
    summary({ standardId: 'e', decision: 'small_group', met: 3, notYet: 3 })
  ];
  const cards = buildQueueCards({ standards, summaries, cyclesByStandard: new Map() });
  const items = selectStartHere(cards);
  assert.deepEqual(items.map((item) => item.standard.id), ['d', 'e', 'a']);
  assert.equal(items[0].assessed, 7);
  assert.deepEqual(selectStartHere(cards, { max: 1 }).map((item) => item.standard.id), ['d']);
  assert.deepEqual(selectStartHere(), []);
});

test('re-check use counts every scheduled re-check for the standard across loaded cycles', () => {
  const usage = buildRecheckUsage({
    cap: 2,
    cycles: [
      { standardId: 'std1', actions: [{ type: 'recheck' }, { type: 'practice' }] },
      { standardId: 'std1', actions: [{ type: 'recheck' }] },
      { standardId: 'std2', actions: [] }
    ]
  });
  assert.deepEqual(usage.get('std1'), { used: 2, cap: 2, exhausted: true });
  assert.equal(usage.has('std2'), false);
  assert.deepEqual(recheckUsageFor(usage, 'std2'), { used: 0, cap: 0, exhausted: false });
});

test('a zero cap means unlimited and never reads as exhausted', () => {
  const usage = buildRecheckUsage({
    cap: 0,
    cycles: [{ standardId: 'std1', actions: [{ type: 'recheck' }, { type: 'recheck' }] }]
  });
  assert.deepEqual(usage.get('std1'), { used: 2, cap: 0, exhausted: false });
});

test('queue cards carry the re-check use the card needs to stay inside the cap', () => {
  const usage = buildRecheckUsage({
    cap: 1,
    cycles: [{
      standardId: 'std1',
      status: 'open',
      actions: [{ type: 'recheck' }],
      studentIds: ['s1']
    }]
  });
  const cards = buildQueueCards({
    standards: [{ id: 'std1' }],
    summaries: [summary({ standardId: 'std1', met: 2, notYet: 2 })],
    cyclesByStandard: new Map([['std1', {
      standardId: 'std1',
      status: 'open',
      decision: 'small_group',
      studentIds: ['s1'],
      actions: [{ type: 'recheck' }],
      outcomes: null
    }]]),
    recheckUsageByStandard: usage
  });
  assert.equal(cards[0].lane, 'support_running');
  assert.deepEqual(cards[0].recheck, { used: 1, cap: 1, exhausted: true });
});

test('only submitted re-checks that are still not yet count for the different-help suggestion', () => {
  const cycle = {
    outcomes: {
      students: [
        { studentId: 's1', outcome: 'still_not_yet', recheckSubmitted: true },
        { studentId: 's2', outcome: 'still_not_yet', recheckSubmitted: false },
        { studentId: 's3', outcome: 'met_after_support', recheckSubmitted: true },
        { studentId: 's4', outcome: 'no_new_evidence', recheckSubmitted: true }
      ]
    }
  };
  assert.deepEqual(stillNotYetAfterRecheck(cycle).map((student) => student.studentId), ['s1']);
  assert.deepEqual(stillNotYetAfterRecheck({ outcomes: null }), []);
});

test('a closed extend cycle is on track and not bulk move-on eligible', () => {
  assert.equal(
    laneForStandard({
      summary: summary({ met: 2, notYet: 2, decision: 'extend' }),
      cycle: { status: 'closed', decision: 'extend', studentIds: [] }
    }),
    'on_track'
  );
  assert.equal(
    isBulkMoveOnEligible({ cycle: { status: 'closed', decision: 'extend' } }),
    false
  );
});

test('the action bar accepts the suggestion and offers the other responses', () => {
  assert.equal(suggestionDecisionFor(summary({ decision: 'small_group' })), 'small_group');
  assert.equal(suggestionDecisionFor(summary({ decision: 'move_on' })), '');
  assert.equal(suggestionDecisionFor(summary({ decision: 'none' })), '');

  assert.deepEqual(
    responseActionsFor({ summary: summary({ decision: 'small_group' }) }),
    {
      accept: 'small_group',
      alternatives: ['whole_class', 'move_on', 'extend']
    }
  );
  assert.deepEqual(
    responseActionsFor({
      summary: summary({ decision: 'small_group' }),
      cycle: { status: 'open', decision: 'whole_class' }
    }),
    {
      accept: 'small_group',
      alternatives: ['move_on', 'extend']
    }
  );
  assert.deepEqual(
    responseActionsFor({
      summary: summary({ decision: 'small_group' }),
      cycle: { status: 'open', decision: 'small_group' }
    }),
    {
      accept: '',
      alternatives: ['whole_class', 'move_on', 'extend']
    }
  );
  assert.equal(RESPONSE_ACTION_LABEL_KEYS.extend, 'responses.actionLabels.extend');
});

// ---- New scoring (Phase 5) ----

test('approaching students count as assessed', () => {
  assert.equal(assessedOf({ met: 3, notYet: 1, approaching: 2 }), 6);
  assert.equal(notYetPercent({ met: 3, notYet: 1, approaching: 0 }), 25);
  assert.equal(notYetPercent({ met: 1, notYet: 1, approaching: 2 }), 25);
});

test('no On track while too little of the class has a score', () => {
  const short = { met: 4, notYet: 0, approaching: 0, coverage: { enough: false, needed: 5, scored: 4, total: 15, minPercent: 60 } };
  assert.equal(laneForStandard({ summary: short }), 'not_enough');
  assert.deepEqual(whyForStandard({ summary: short }), {
    key: 'responses.why.assessMore',
    values: { needed: 5, scored: 4, total: 15, minPercent: 60 }
  });
  assert.equal(isBulkMoveOnEligible({ summary: short }), false);

  const enough = { ...short, coverage: { enough: true, needed: 0, scored: 10, total: 15, minPercent: 60 } };
  assert.equal(laneForStandard({ summary: enough }), 'on_track');
  assert.equal(isBulkMoveOnEligible({ summary: enough }), true);
});

test('support that is only planned has no running stage', () => {
  assert.equal(runningStage({ status: 'open', actions: [] }), '');
  assert.equal(runningStage(null), '');
  assert.equal(runningStage({
    status: 'open',
    actions: [{ type: 'practice' }, { type: 'recheck' }],
    outcomes: { counts: { practiceNotDone: 1 }, students: [{ outcome: 'practice_not_done' }] }
  }), 'practice_sent');
});

test('with too few students assessed the reason says to check the others first', () => {
  const summary = { met: 0, notYet: 1, noEvidence: 1, decision: 'individual', assessOthersFirst: { assessed: 1, total: 2 } };
  assert.deepEqual(whyForStandard({ summary, reteach: { wholeClassPercent: 50, individualMaxStudents: 3 }, masteryThreshold: 80 }), {
    key: 'responses.why.assessOthers',
    values: { assessed: 1, total: 2 }
  });
});

test('a Not yet student still gets a decision before the class is covered', () => {
  const summary = { met: 1, notYet: 1, coverage: { enough: false, needed: 8, scored: 2, total: 15, minPercent: 60 } };
  assert.equal(laneForStandard({ summary }), 'needs_decision');
});

test('On track with approaching students suggests extra practice', () => {
  const summary = { met: 8, notYet: 0, approaching: 3, coverage: { enough: true, needed: 0, scored: 11, total: 12, minPercent: 60 } };
  assert.deepEqual(whyForStandard({ summary }), {
    key: 'responses.why.onTrackPractice',
    values: { met: 8, assessed: 11, approaching: 3 }
  });
});

test('summaries without coverage behave as before', () => {
  assert.equal(laneForStandard({ summary: { met: 4, notYet: 0 } }), 'on_track');
});

test('an open round speaks for its standard, then the newest record', () => {
  const cycle = (id, overrides) => ({ id, standardId: 'a', decision: 'small_group', status: 'closed', createdAt: '2026-01-01', ...overrides });
  const pick = (...cycles) => indexCyclesByStandard(cycles).get('a')?.id;

  assert.equal(pick(cycle('old-open', { status: 'open' }), cycle('new-closed', { createdAt: '2026-02-01' })), 'old-open');
  assert.equal(pick(cycle('older'), cycle('newer', { createdAt: '2026-02-01' })), 'newer');
  assert.equal(pick(cycle('undone', { status: 'undone' })), undefined);
  assert.equal(pick(cycle('named', { decision: 'move_on', studentIds: ['s1'] })), undefined);
  assert.equal(pick(cycle('whole', { decision: 'move_on', studentIds: [] })), 'whole');
  assert.equal(indexCyclesByStandard(null).size, 0);
});

// ---- A round counts only once help was really given ----

test('a saved plan with nothing sent still needs a response', () => {
  const plan = openCycle({ actions: [] });
  assert.equal(hasStarted(plan), false);
  assert.equal(hasStarted({ actionTypes: ['practice'] }), true);
  assert.equal(laneForStandard({ summary: summary({ met: 2, notYet: 2 }), cycle: plan }), 'needs_decision');
  assert.equal(savedPlanFor(plan), 'small_group');
  assert.equal(savedPlanFor(openCycle()), '');
});

test('a round with real help speaks for the standard before a newer empty plan', () => {
  const byStandard = indexCyclesByStandard([
    openCycle({ id: 'plan', actions: [], createdAt: '2026-12-22' }),
    openCycle({ id: 'running', createdAt: '2026-12-01' })
  ]);
  assert.equal(byStandard.get('std1').id, 'running');
});

test('a failed re-check brings the standard back for those students only', () => {
  const running = openCycle({
    outcomes: {
      readyToClose: false,
      students: [
        { studentId: 's1', outcome: 'still_not_yet', recheckSubmitted: true },
        { studentId: 's2', outcome: 'practice_not_done', recheckSubmitted: false }
      ]
    }
  });
  const numbers = summary({ met: 2, notYet: 3, notYetStudentIds: ['s1', 's2', 's4'] });
  assert.equal(laneForStandard({ summary: numbers, cycle: running }), 'needs_decision');
  const need = studentsNeedingHelp({ summary: numbers, cycles: [running], standardId: 'std1' });
  assert.deepEqual(need, { again: ['s1'], uncovered: ['s4'], supported: true });
  assert.deepEqual(
    studentsNeedingHelp({ summary: numbers, cycles: [], standardId: 'std1' }),
    { again: [], uncovered: ['s1', 's2', 's4'], supported: false }
  );
});
