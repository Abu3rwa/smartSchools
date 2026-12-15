import { linkSourceFor } from '../../../../curriculum/CurriculumPage/components/unitHub/unitAssessmentsPresentation.js';

const FALLBACK_LEVEL = {
  className: 'not_started',
  symbol: '–',
  labelKey: 'unitResults.levels.noEvidence'
};

export const LEVEL_PRESENTATION = Object.freeze({
  met: { className: 'mastered', symbol: '✓', labelKey: 'unitResults.levels.met' },
  not_yet: { className: 'at_risk', symbol: '✗', labelKey: 'unitResults.levels.notYet' },
  insufficient: { className: 'insufficient', symbol: '?', labelKey: 'unitResults.levels.insufficient' },
  no_evidence: FALLBACK_LEVEL
});

export const levelPresentation = (level) => LEVEL_PRESENTATION[level] || FALLBACK_LEVEL;

// Where "Meets" sits on the configured scale: 3 on a 3- or 4-level scale,
// 4 on a 5-level scale.
export const meetsAnchor = (levelCount) => (levelCount === 5 ? 4 : 3);

// The API sends level: null when there is no summative evidence yet; Number(null)
// is 0, so null/empty must be rejected before coercing.
export const reportedLevelValue = (level) => {
  if (level === null || level === undefined || level === '') return null;
  const value = Number(level);
  return Number.isFinite(value) ? value : null;
};

export const reportedLevelPresentation = (level, levelCount = 4) => {
  const value = reportedLevelValue(level);
  if (value === null) return { tone: 'none', labelKey: 'unitResults.reportedLevels.none' };
  const anchor = meetsAnchor(levelCount);
  if (value <= 1) return { tone: 'beginning', labelKey: 'unitResults.reportedLevels.beginning' };
  if (value < anchor) return { tone: 'developing', labelKey: 'unitResults.reportedLevels.developing' };
  if (value === anchor) return { tone: 'meets', labelKey: 'unitResults.reportedLevels.meets' };
  return { tone: 'exceeds', labelKey: 'unitResults.reportedLevels.exceeds' };
};

// The badges shown beside a reported level: override, provisional, confirm.
export const reportedBadges = (reported = {}) => {
  const badges = [];
  if (reported.overridden) {
    badges.push({
      tone: 'overridden',
      labelKey: 'unitResults.reported.overridden',
      shortKey: 'unitResults.reported.shortOverridden'
    });
  }
  if (reported.provisional) badges.push({ tone: 'provisional', labelKey: 'unitResults.reported.provisional' });
  if (reported.needsConfirmation) {
    badges.push({
      tone: 'confirm',
      labelKey: 'unitResults.reported.confirm',
      shortKey: 'unitResults.reported.shortConfirm'
    });
  }
  return badges;
};

// The one short word a grid cell shows under the level. Overridden stands above
// the rest because it is the teacher's own decision; a jump check is more
// urgent than the low-evidence note when both apply.
const CELL_MARKER_PRIORITY = ['overridden', 'confirm', 'provisional'];

export const reportedCellMarker = (reported = {}) => {
  const badges = reportedBadges(reported);
  for (const tone of CELL_MARKER_PRIORITY) {
    const badge = badges.find((entry) => entry.tone === tone);
    if (badge) return badge;
  }
  return null;
};

const FALLBACK_DECISION = { tone: 'none', labelKey: 'unitResults.decision.none' };

export const DECISION_PRESENTATION = Object.freeze({
  none: FALLBACK_DECISION,
  move_on: { tone: 'move_on', labelKey: 'unitResults.decision.moveOn' },
  extend: { tone: 'extend', labelKey: 'unitResults.decision.extend' },
  individual: { tone: 'individual', labelKey: 'unitResults.decision.individual' },
  small_group: { tone: 'small_group', labelKey: 'unitResults.decision.smallGroup' },
  whole_class: { tone: 'whole_class', labelKey: 'unitResults.decision.wholeClass' }
});

export const decisionPresentation = (decision) => DECISION_PRESENTATION[decision] || FALLBACK_DECISION;

// A standard_section or whole_assessment score is coarser than a single
// question, so the grid flags it instead of implying question-level accuracy.
export const isLowerPrecision = (precision) => Boolean(precision) && precision !== 'question';

// The marker's accessible name repeats the honest outcome, so colour is never
// the only signal. A cycle whose outcomes could not be computed still marks
// the student with the neutral "In support" label.
export const supportOutcomeLabelKey = (outcome) => {
  if (outcome === 'met_after_support') return 'unitResults.cycle.outcome.met';
  if (outcome === 'still_not_yet') return 'unitResults.cycle.outcome.stillNotYet';
  if (outcome === 'practice_not_done') return 'unitResults.cycle.outcome.practiceNotDone';
  if (outcome === 'no_new_evidence') return 'unitResults.cycle.outcome.noNewEvidence';
  return 'unitResults.grid.inSupport';
};

export const sourceTypeLabelKey = (sourceType) => {
  if (sourceType === 'standards_test') return 'hub.assessments.sourceTypes.standard_assignment';
  if (sourceType === 'standards_practice') return 'hub.assessments.sourceTypes.standards_practice';
  if (sourceType === 'google_form') return 'hub.assessments.sourceTypes.google_form';
  if (sourceType === 'in_app_quiz') return 'hub.assessments.sourceTypes.in_app_quiz';
  if (sourceType === 'live_lesson') return 'hub.assessments.sourceTypes.live_lesson';
  if (sourceType === 'teacher_check') return 'hub.assessments.sourceTypes.teacher_check';
  return 'hub.assessments.sourceTypes.gradebook_assessment';
};

export const cellKey = (studentId, standardId) => `${studentId}:${standardId}`;

export const indexCells = (cells = []) => {
  const map = new Map();
  for (const cell of Array.isArray(cells) ? cells : []) {
    if (!cell) continue;
    map.set(cellKey(cell.studentId, cell.standardId), cell);
  }
  return map;
};

export const indexSummaries = (summaries = []) => {
  const map = new Map();
  for (const summary of Array.isArray(summaries) ? summaries : []) {
    if (!summary) continue;
    map.set(summary.standardId, summary);
  }
  return map;
};

// "Start here" shows up to `max` standards whose suggested response is more
// than "keep collecting evidence", in the order the summaries arrive (priority
// first, then most not yet), and only when enough students were assessed.
export const selectStartHere = (standards = [], summaries = [], { minPoints = 3, max = 3 } = {}) => {
  const summaryMap = indexSummaries(summaries);
  const items = [];
  for (const standard of Array.isArray(standards) ? standards : []) {
    const summary = summaryMap.get(standard.id);
    if (!summary || !summary.decision || summary.decision === 'none') continue;
    const assessed = (Number(summary.met) || 0) + (Number(summary.notYet) || 0);
    if (assessed < minPoints) continue;
    items.push({ standard, summary, assessed });
    if (items.length >= max) break;
  }
  return items;
};

export const startHereChipParts = ({ standard = {}, summary = {}, assessed = 0 } = {}) => {
  const notYet = Number(summary.notYet) || 0;
  const total = Number(assessed) || 0;
  return {
    code: standard.code || standard.name || '',
    notYet,
    assessed: total,
    ratio: `${notYet}/${total}`,
    decision: summary.decision || 'none'
  };
};

export const hasAnyEvidence = (cells = []) => (Array.isArray(cells) ? cells : [])
  .some((cell) => cell && cell.level !== 'no_evidence');

export const unitOptionLabel = (unit = {}) => ({
  title: String(unit.title || '').trim(),
  startWeek: unit.startWeek || null,
  endWeek: unit.endWeek || null
});

// The class-level view stands in for a unit in the same select.
export const ALL_STANDARDS_KEY = '__all__';

export const isAllStandards = (unitKey) => unitKey === ALL_STANDARDS_KEY;

// The unit on screen: the teacher's choice when it still exists, then the
// class's current unit, then the first unit.
export const resolveUnitSelection = ({ requestedKey = '', currentUnitKey = '', units = [] } = {}) => {
  const list = Array.isArray(units) ? units : [];
  const requested = isAllStandards(requestedKey) ? '' : requestedKey;
  if (requested && list.some((unit) => unit?.key === requested)) return requested;
  if (currentUnitKey && list.some((unit) => unit?.key === currentUnitKey)) return currentUnitKey;
  return list[0]?.key || '';
};

// "Support some students" is an individual cycle for one student and a small
// group for more; with none selected there is nothing to record.
export const supportDecisionFor = (studentCount) => {
  const count = Number(studentCount) || 0;
  if (count <= 0) return null;
  return count === 1 ? 'individual' : 'small_group';
};

// The card's plain choices map to the stored decisions; a stored decision
// value can also be passed straight through.
export const choiceToDecision = (choice, studentCount) => {
  if (choice === 'move_on') return 'move_on';
  if (choice === 'extend') return 'extend';
  if (choice === 'reteach') return 'whole_class';
  if (choice === 'individual' || choice === 'small_group' || choice === 'whole_class') return choice;
  if (choice === 'support') return supportDecisionFor(studentCount);
  return null;
};

const GENERIC_SOURCE_TITLES = new Set([
  '',
  'manual',
  'manual assessment',
  'untitled',
  'untitled assessment'
]);

const normalizeTitle = (title) => String(title || '').trim().replace(/\s+/g, ' ').toLowerCase();

export const isGenericSourceTitle = (title) => GENERIC_SOURCE_TITLES.has(normalizeTitle(title));

export const formatSourceDate = (value, language = 'en') => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(language || 'en', {
      day: 'numeric',
      month: 'short'
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

export const sourceStandardCodes = (source = {}, standardsById = new Map()) => {
  const ids = Array.isArray(source.standardIds)
    ? source.standardIds
    : (source.standardId ? [source.standardId] : []);
  const codes = [];
  for (const id of ids) {
    const standard = standardsById.get(String(id));
    const label = standard?.code || standard?.name || '';
    if (label && !codes.includes(label)) codes.push(label);
  }
  return codes;
};

export const sourceDisplayTitle = ({ source = {}, t, language = 'en', standardCodes = [] } = {}) => {
  if (!isGenericSourceTitle(source.title)) return String(source.title || '').trim();
  const codes = (Array.isArray(standardCodes) ? standardCodes : []).filter(Boolean);
  const date = formatSourceDate(source.date, language);
  const parts = [codes.join(', '), date].filter(Boolean);
  if (parts.length > 0) return parts.join(' · ');
  return t ? t(sourceTypeLabelKey(source.sourceType)) : '';
};

export const sourceKey = (source = {}) => `${source.sourceType || ''}:${source.sourceId || ''}`;

export const groupSourcesByLink = (sources = []) => {
  const linked = [];
  const unlinked = [];
  for (const source of Array.isArray(sources) ? sources : []) {
    if (!source) continue;
    if (source.linked) linked.push(source);
    else unlinked.push(source);
  }
  return { linked, unlinked };
};

export const sourceLinkPayload = (source = {}, role = '') => {
  const storedType = linkSourceFor(source.sourceType);
  const sourceId = source.sourceId ? String(source.sourceId) : '';
  if (!storedType || !sourceId || !role) return null;
  const payload = { role, sourceType: storedType };
  if (storedType === 'standard_assignment') payload.standardAssignmentId = sourceId;
  else if (storedType === 'gradebook_assessment') payload.assessmentGroupId = sourceId;
  else payload.formAssignmentId = sourceId;
  return payload;
};

export const defaultSourceRole = (source = {}) => {
  if (source.purpose === 'summative') return 'unit_test';
  if (source.purpose === 'formative') return 'quick_check';
  if (source.sourceType === 'standards_test') return 'unit_test';
  return 'quick_check';
};
