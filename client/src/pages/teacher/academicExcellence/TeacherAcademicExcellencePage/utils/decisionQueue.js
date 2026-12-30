// The teacher queue for "Responses per standard". One lane per standard, and
// the lane only moves when the engine's numbers move: this module never invents
// a count, and it never decides anything for the teacher.

import { coveredIds, needHelpAgain, roundStage } from '../../../../../utils/supportSteps.js';

export const QUEUE_LANES = Object.freeze([
  'needs_decision',
  'ready_to_close',
  'support_running',
  'on_track',
  'not_enough'
]);

export const LANE_LABEL_KEYS = Object.freeze({
  needs_decision: 'responses.lanes.needsDecision',
  ready_to_close: 'responses.lanes.readyToClose',
  support_running: 'responses.lanes.supportRunning',
  on_track: 'responses.lanes.onTrack',
  not_enough: 'responses.lanes.notEnough'
});

export const LANE_HINT_KEYS = Object.freeze({
  needs_decision: 'responses.lanes.needsDecisionHint',
  ready_to_close: 'responses.lanes.readyToCloseHint',
  support_running: 'responses.lanes.supportRunningHint',
  on_track: 'responses.lanes.onTrackHint',
  not_enough: 'responses.lanes.notEnoughHint'
});

const count = (value) => Number(value) || 0;

// One tally for the queue card and the detail card, so both always show the
// same students under the same labels.
export const summaryCounts = (summary = {}) => {
  const source = summary || {};
  const met = count(source.met);
  const notYet = count(source.notYet);
  const insufficient = count(source.insufficient);
  const noEvidence = count(source.noEvidence);
  // Only sent with the new scoring: students between Not yet and Meets.
  const approaching = count(source.approaching);
  return {
    met,
    notYet,
    approaching,
    insufficient,
    noEvidence,
    assessed: met + notYet + approaching,
    total: met + notYet + approaching + insufficient + noEvidence
  };
};

export const assessedOf = (summary = {}) => summaryCounts(summary).assessed;

export const notYetPercent = (summary = {}) => {
  const { notYet, assessed } = summaryCounts(summary);
  if (assessed <= 0) return 0;
  return Math.round((notYet / assessed) * 100);
};

export const notYetSeverity = (summary = {}) => {
  const percent = notYetPercent(summary);
  if (percent >= 50) return 'high';
  if (percent >= 25) return 'medium';
  return 'low';
};

export const DEFAULT_QUEUE_SORT = 'not_yet';

const standardLabel = (standard) => String(standard?.name || standard?.code || '');

// The one "most urgent" order, shared by this queue and the dashboard: most
// students not yet there, then the highest share of the class, then the name.
export const compareByNeed = (a, b) => (
  count(b?.summary?.notYet) - count(a?.summary?.notYet)
  || notYetPercent(b?.summary) - notYetPercent(a?.summary)
  || standardLabel(a?.standard).localeCompare(standardLabel(b?.standard))
);

export const sortQueueCards = (cards = [], sort = DEFAULT_QUEUE_SORT) => {
  const entries = Array.isArray(cards) ? cards : [];
  return sort === 'not_yet' ? [...entries].sort(compareByNeed) : entries;
};

// With the new scoring the server sends how much of the class has a score.
// "On track" waits until that share is reached; a Not yet student still gets
// a decision straight away.
export const coverageShort = (summary = {}) => (
  summary?.coverage && summary.coverage.enough === false ? count(summary.coverage.needed) : 0
);

const actionTypesOf = (cycle) => (
  cycle?.actionTypes || (cycle?.actions || []).map((action) => action.type)
);

// A round counts only once help was really given: a practice, a re-check or a
// lesson. A saved plan with nothing sent changes no status and hides nobody.
export const hasStarted = (cycle) => actionTypesOf(cycle).length > 0;

const isRunning = (cycle) => cycle?.status === 'open' && hasStarted(cycle);

export const savedPlanFor = (cycle) => (
  cycle?.status === 'open' && !hasStarted(cycle) ? cycle.decision : ''
);

/** The stage of the round that is helping students now, or '' when none is. */
export const runningStage = (cycle) => (isRunning(cycle) ? roundStage(cycle) : '');

const cycleRank = (cycle) => {
  if (cycle.status !== 'open') return 1;
  if (!hasStarted(cycle)) return 2;
  return needHelpAgain(cycle).length > 0 ? 4 : 3;
};

const isNewerRecord = (cycle, existing) => (
  cycleRank(cycle) > cycleRank(existing)
  || (cycleRank(cycle) === cycleRank(existing) && String(cycle.createdAt || '') > String(existing.createdAt || ''))
);

// Moving on (or extending) named students is a record for those students only;
// it never stands for the whole standard's decision.
const isForNamedStudentsOnly = (cycle) => (
  (cycle.decision === 'move_on' || cycle.decision === 'extend') && cycle.studentIds?.length > 0
);

// The one round that speaks for each standard: an open one first, then the newest.
export const indexCyclesByStandard = (cycles) => {
  const byStandard = new Map();
  for (const cycle of Array.isArray(cycles) ? cycles : []) {
    if (!cycle || cycle.status === 'undone' || isForNamedStudentsOnly(cycle)) continue;
    const key = String(cycle.standardId);
    const existing = byStandard.get(key);
    if (!existing || isNewerRecord(cycle, existing)) byStandard.set(key, cycle);
  }
  return byStandard;
};

const runningFor = (cycles, standardId) => (cycles || []).filter((cycle) => (
  isRunning(cycle) && String(cycle.standardId) === String(standardId)
));

/**
 * Who a standard's next response is for: students whose help was not enough, and
 * not-yet students no running round is helping.
 */
export const studentsNeedingHelp = ({ summary, cycles = [], standardId } = {}) => {
  const running = runningFor(cycles, standardId);
  const covered = new Set(running.flatMap(coveredIds));
  const again = [...new Set(running.flatMap(needHelpAgain).map((student) => String(student.studentId)))];
  const notYet = (summary?.notYetStudentIds || []).map(String);
  return {
    again,
    uncovered: notYet.filter((id) => !covered.has(id) && !again.includes(id)),
    supported: running.length > 0
  };
};

/** Students whose help was not enough, across every round running for the standard. */
const needMoreHelpCount = ({ summary, cycle, cycles = [] }) => (isRunning(cycle)
  ? studentsNeedingHelp({ summary, cycles: cycles.length > 0 ? cycles : [cycle], standardId: cycle.standardId }).again.length
  : 0);

// Helping one student at a time never hides the others: the standard keeps its
// place in the queue until a round is for the group.
const othersStillWait = ({ summary, cycles, standardId }) => {
  const running = runningFor(cycles, standardId);
  return running.length > 0
    && running.every((cycle) => cycle.decision === 'individual')
    && studentsNeedingHelp({ summary, cycles, standardId }).uncovered.length > 0;
};

// One student with a score is enough to suggest a response.
export const laneForStandard = ({ summary, cycle, cycles = [] } = {}) => {
  const assessed = assessedOf(summary);
  if (assessed === 0) return 'not_enough';
  if (isRunning(cycle)) {
    if (cycle.outcomes?.readyToClose) return 'ready_to_close';
    if (needHelpAgain(cycle).length > 0) return 'needs_decision';
    return othersStillWait({ summary, cycles, standardId: cycle.standardId }) ? 'needs_decision' : 'support_running';
  }
  if (cycle?.decision === 'move_on' || cycle?.decision === 'extend') return 'on_track';
  if (count(summary.notYet) === 0) return coverageShort(summary) > 0 ? 'not_enough' : 'on_track';
  return 'needs_decision';
};

// The one main button a card offers. It follows the engine's suggestion so the
// card face never argues with its own numbers. When help was not enough, more
// of the same is the weakest answer, so teaching comes first.
export const primaryActionFor = ({ lane, decision, againCount = 0 } = {}) => {
  if (lane === 'ready_to_close') return 'close_cycle';
  if (againCount > 0) return 'teach';
  if (lane !== 'needs_decision') return null;
  if (decision === 'move_on') return 'move_on';
  if (decision === 'whole_class') return 'teach';
  if (decision === 'individual' || decision === 'small_group') return 'practice';
  return null;
};

export const SUGGESTED_RESPONSE_DECISIONS = Object.freeze(['individual', 'small_group', 'whole_class']);

export const RESPONSE_ACTION_LABEL_KEYS = Object.freeze({
  whole_class: 'responses.actionLabels.wholeClass',
  small_group: 'responses.actionLabels.smallGroup',
  individual: 'responses.actionLabels.individual',
  move_on: 'responses.actionLabels.moveOn',
  extend: 'responses.actionLabels.extend'
});

export const suggestionDecisionFor = (summary = {}) => (
  SUGGESTED_RESPONSE_DECISIONS.includes(summary?.decision) ? summary.decision : ''
);

// The response bar under the suggestion: Accept the engine's suggestion, plus
// every other recordable response except the current one.
export const responseActionsFor = ({ summary, cycle } = {}) => {
  const current = cycle && cycle.status !== 'undone' ? cycle.decision : '';
  const suggested = suggestionDecisionFor(summary);
  const accept = suggested && suggested !== current ? suggested : '';
  const alternatives = ['whole_class', 'small_group', 'move_on', 'extend']
    .filter((decision) => decision !== suggested && decision !== current);
  return { accept, alternatives };
};

// The "Why this suggestion" line: a descriptor of the real numbers behind the
// lane, rendered by the caller in the teacher's language. `rule` restates the
// engine's own thresholds (sent with the results) and is left out when the
// results do not carry them, rather than guessing numbers.
const finiteOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export const suggestionRuleFor = ({ decision, reteach, masteryThreshold } = {}) => {
  const wholeClassPercent = finiteOrNull(reteach?.wholeClassPercent);
  const individualMax = finiteOrNull(reteach?.individualMaxStudents);
  const mastery = finiteOrNull(masteryThreshold);
  if (wholeClassPercent === null || individualMax === null || mastery === null) return null;
  const key = {
    whole_class: 'responses.why.rule.wholeClass',
    small_group: 'responses.why.rule.smallGroup',
    individual: 'responses.why.rule.individual'
  }[decision];
  if (!key) return null;
  return { key, values: { wholeClassPercent, individualMax, masteryThreshold: mastery } };
};

export const whyForStandard = ({ summary, cycle, cycles = [], reteach, masteryThreshold } = {}) => {
  const lane = laneForStandard({ summary, cycle, cycles });
  const assessed = assessedOf(summary);
  const notYet = count(summary.notYet);
  const met = count(summary.met);
  if (lane === 'not_enough') {
    const needed = coverageShort(summary);
    if (assessed > 0 && needed > 0) {
      return {
        key: 'responses.why.assessMore',
        values: {
          needed,
          scored: count(summary.coverage.scored),
          total: count(summary.coverage.total),
          minPercent: count(summary.coverage.minPercent)
        }
      };
    }
    return { key: 'responses.why.notEnough', values: {} };
  }
  if (lane === 'ready_to_close') {
    return {
      key: 'responses.why.readyToClose',
      values: {
        supported: count(cycle?.outcomes?.counts?.supported),
        done: count(cycle?.outcomes?.counts?.done)
      }
    };
  }
  if (lane === 'support_running') {
    return {
      key: 'responses.why.supportRunning',
      values: { count: count(cycle?.outcomes?.counts?.supported) || (cycle?.studentIds?.length ?? 0) }
    };
  }
  if (lane === 'on_track') {
    const approaching = count(summary.approaching);
    if (approaching > 0) {
      return { key: 'responses.why.onTrackPractice', values: { met, assessed, approaching } };
    }
    return { key: 'responses.why.onTrack', values: { met, assessed } };
  }
  const stillNotYet = needMoreHelpCount({ summary, cycle, cycles });
  if (stillNotYet > 0) {
    return { key: 'responses.why.stillAfterPractice', values: { count: stillNotYet } };
  }
  if (summary?.assessOthersFirst) {
    return { key: 'responses.why.assessOthers', values: summary.assessOthersFirst };
  }
  const rule = suggestionRuleFor({ decision: summary?.decision, reteach, masteryThreshold });
  const values = { notYet, assessed };
  const keys = {
    whole_class: 'responses.why.wholeClass',
    small_group: 'responses.why.smallGroup'
  };
  const why = { key: keys[summary?.decision] || 'responses.why.individual', values };
  return rule ? { ...why, rule } : why;
};

// A standard may be moved on in bulk only when at least one student has a
// score, the engine sees no student not yet secure, and no support round is
// still open.
export const isBulkMoveOnEligible = ({ summary, cycle } = {}) => {
  const assessed = assessedOf(summary);
  if (assessed === 0 || count(summary?.notYet) > 0) return false;
  if (coverageShort(summary) > 0) return false;
  if (isRunning(cycle)) return false;
  if (cycle?.decision === 'move_on' || cycle?.decision === 'extend') return false;
  return true;
};

export const selectBulkMoveOnCandidates = ({ standards = [], summaries = [], cyclesByStandard } = {}) => {
  const summaryById = new Map(
    (Array.isArray(summaries) ? summaries : []).map((summary) => [String(summary.standardId), summary])
  );
  const candidates = [];
  for (const standard of Array.isArray(standards) ? standards : []) {
    const summary = summaryById.get(String(standard.id));
    if (!summary) continue;
    const cycle = cyclesByStandard?.get(String(standard.id)) || null;
    if (isBulkMoveOnEligible({ summary, cycle })) {
      candidates.push({ standard, summary, cycle });
    }
  }
  return candidates;
};

// Cards grouped by lane, in the order the queue shows them.
export const groupByLane = (cards = [], sort = DEFAULT_QUEUE_SORT) => {
  const groups = new Map(QUEUE_LANES.map((lane) => [lane, []]));
  for (const card of Array.isArray(cards) ? cards : []) {
    if (!card?.lane || !groups.has(card.lane)) continue;
    groups.get(card.lane).push(card);
  }
  return QUEUE_LANES.map((lane) => ({
    lane,
    cards: lane === 'needs_decision' ? sortQueueCards(groups.get(lane), sort) : groups.get(lane)
  }));
};

export const laneCounts = (cards = []) => {
  const counts = {};
  for (const lane of QUEUE_LANES) counts[lane] = 0;
  for (const card of Array.isArray(cards) ? cards : []) {
    if (card?.lane && counts[card.lane] !== undefined) counts[card.lane] += 1;
  }
  return counts;
};

// The report quizzes each student already had on a skill, as the server counted
// them. The server owns the real limit; this only keeps the card from offering a
// quiz it already rules out. One student at the limit never blocks the others.
export const buildRecheckUsage = ({ usage = [], cap = 0 } = {}) => {
  const max = Number(cap) > 0 ? Number(cap) : 0;
  const byStandard = new Map();
  for (const { standardId, studentId, used } of usage || []) {
    const key = String(standardId);
    if (!byStandard.has(key)) byStandard.set(key, new Map());
    byStandard.get(key).set(String(studentId), used);
  }
  return { cap: max, byStandard };
};

/** The use of the students this is about: `exhausted` only when none of them may get another quiz. */
export const recheckUsageFor = (usage, standardId, studentIds = []) => {
  const cap = usage?.cap || 0;
  const used = usage?.byStandard?.get(String(standardId)) || new Map();
  const counts = studentIds.map((studentId) => used.get(String(studentId)) || 0);
  const atLimit = cap > 0 ? counts.filter((value) => value >= cap).length : 0;
  return { cap, atLimit, exhausted: atLimit > 0 && atLimit === counts.length };
};

export const buildQueueCards = ({
  standards = [],
  summaries = [],
  cyclesByStandard,
  cycles = [],
  reteach,
  recheckUsageByStandard
} = {}) => {
  const summaryById = new Map(
    (Array.isArray(summaries) ? summaries : []).map((summary) => [String(summary.standardId), summary])
  );
  const cards = [];
  for (const standard of Array.isArray(standards) ? standards : []) {
    const summary = summaryById.get(String(standard.id)) || null;
    if (!summary) continue;
    const cycle = cyclesByStandard?.get(String(standard.id)) || null;
    const lane = laneForStandard({ summary, cycle, cycles });
    const running = runningFor(cycles, standard.id);
    const needMoreHelp = needMoreHelpCount({ summary, cycle, cycles });
    cards.push({
      standard,
      summary,
      cycle,
      lane,
      primary: primaryActionFor({ lane, decision: summary.decision, againCount: needMoreHelp }),
      why: whyForStandard({ summary, cycle, cycles, reteach, masteryThreshold: standard.masteryThreshold }),
      // Every round helping students with this standard now, for the steps on the card.
      running,
      needMoreHelp,
      recheck: recheckUsageFor(recheckUsageByStandard, standard.id, running.flatMap((round) => round.studentIds))
    });
  }
  return cards;
};

// "Start here" shows the same standards, in the same order, as the dashboard's
// "Do next".
export const selectStartHere = (cards = [], { max = 3 } = {}) => cards
  .filter((card) => card.lane === 'needs_decision')
  .sort(compareByNeed)
  .slice(0, max)
  .map((card) => ({ ...card, assessed: assessedOf(card.summary) }));
