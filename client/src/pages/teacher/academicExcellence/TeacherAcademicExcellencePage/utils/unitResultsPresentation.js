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

export const reportedLevelPresentation = (level, levelCount = 4) => {
  const anchor = meetsAnchor(levelCount);
  if (!Number.isFinite(Number(level))) return { tone: 'none', labelKey: 'unitResults.reportedLevels.none' };
  if (level <= 1) return { tone: 'beginning', labelKey: 'unitResults.reportedLevels.beginning' };
  if (level < anchor) return { tone: 'developing', labelKey: 'unitResults.reportedLevels.developing' };
  if (level === anchor) return { tone: 'meets', labelKey: 'unitResults.reportedLevels.meets' };
  return { tone: 'exceeds', labelKey: 'unitResults.reportedLevels.exceeds' };
};

// The badges shown beside a reported level: override, provisional, confirm.
export const reportedBadges = (reported = {}) => {
  const badges = [];
  if (reported.overridden) badges.push({ tone: 'overridden', labelKey: 'unitResults.reported.overridden' });
  if (reported.provisional) badges.push({ tone: 'provisional', labelKey: 'unitResults.reported.provisional' });
  if (reported.needsConfirmation) badges.push({ tone: 'confirm', labelKey: 'unitResults.reported.confirm' });
  return badges;
};

const FALLBACK_DECISION = { tone: 'none', labelKey: 'unitResults.decision.none' };

export const DECISION_PRESENTATION = Object.freeze({
  none: FALLBACK_DECISION,
  individual: { tone: 'individual', labelKey: 'unitResults.decision.individual' },
  small_group: { tone: 'small_group', labelKey: 'unitResults.decision.smallGroup' },
  whole_class: { tone: 'whole_class', labelKey: 'unitResults.decision.wholeClass' }
});

export const decisionPresentation = (decision) => DECISION_PRESENTATION[decision] || FALLBACK_DECISION;

// A standard_section or whole_assessment score is coarser than a single
// question, so the grid flags it instead of implying question-level accuracy.
export const isLowerPrecision = (precision) => Boolean(precision) && precision !== 'question';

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

export const hasAnyEvidence = (cells = []) => (Array.isArray(cells) ? cells : [])
  .some((cell) => cell && cell.level !== 'no_evidence');

export const unitOptionLabel = (unit = {}) => ({
  title: String(unit.title || '').trim(),
  startWeek: unit.startWeek || null,
  endWeek: unit.endWeek || null
});
