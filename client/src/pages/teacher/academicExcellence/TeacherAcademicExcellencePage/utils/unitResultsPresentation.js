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
  approaching: { className: 'almost', symbol: '◐', labelKey: 'unitResults.levels.approaching' },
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

// The badges shown beside a reported level: override, confirm.
export const reportedBadges = (reported = {}) => {
  const badges = [];
  if (reported.overridden) {
    badges.push({
      tone: 'overridden',
      labelKey: 'unitResults.reported.overridden',
      shortKey: 'unitResults.reported.shortOverridden'
    });
  }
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
// the jump check because it is the teacher's own decision.
const CELL_MARKER_PRIORITY = ['overridden', 'confirm'];

const PRACTICE_ONLY_MARKER = Object.freeze({
  tone: 'practice',
  labelKey: 'unitResults.reported.practiceOnly',
  shortKey: 'unitResults.reported.shortPractice'
});

// A cell with work but no reported level has only practice evidence: say so
// instead of a bare dash that reads as "never assessed".
export const reportedCellMarker = (reported = {}, { hasEvidence = false } = {}) => {
  const badges = reportedBadges(reported);
  for (const tone of CELL_MARKER_PRIORITY) {
    const badge = badges.find((entry) => entry.tone === tone);
    if (badge) return badge;
  }
  if (hasEvidence && reportedLevelValue(reported?.level) === null) return PRACTICE_ONLY_MARKER;
  return null;
};

// Two decimals at most, cut and never rounded: 79.999 reads 79.99, not 80
// beside a level below Meets.
const cutToHundredths = (value) => Math.floor(value * 100 + 1e-6) / 100;

/** The percent as it was scored, such as 79.6 or 66.66. */
export const exactPercent = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? cutToHundredths(number) : null;
};

// The percents one level covers. The Developing band is split evenly between
// the levels below Meets, as the server does when it sets the level.
const levelRange = (level, policy) => {
  const { levelCount, developing: cut, meets } = levelBands(policy);
  const developing = cut >= meets ? meets - 1 : cut;
  const anchor = meetsAnchor(levelCount);
  if (level <= 1) return [0, developing];
  if (level >= anchor) return [meets, 100];
  const step = (meets - developing) / (anchor - 2);
  return [developing + (level - 2) * step, developing + (level - 1) * step];
};

/**
 * A reported level with two decimals: the whole part is the level, and the
 * decimals say how far the percent has come towards the next one, so 2.34 is
 * Developing and a third of the way to Meets. Display only. A level a teacher
 * chose has no percent behind it and stays whole.
 */
export const exactReportedLevel = (reported, policy) => {
  const level = reportedLevelValue(reported?.level);
  if (level === null) return '–';
  const percent = reported.basis?.percent;
  if (reported.overridden || reported.basis?.teacherScoreOnly || exactPercent(percent) === null) return String(level);
  const { levelCount } = levelBands(policy);
  // The top level has no next one to come close to.
  if (level >= levelCount) return level.toFixed(2);
  const [from, to] = levelRange(level, policy);
  const within = (Number(percent) - from) / (to - from);
  // Never the number of the next level: that one is the server's to give.
  return (level + Math.max(0, Math.min(0.99, cutToHundredths(within)))).toFixed(2);
};

const wholePercentText = (percent) => {
  const exact = exactPercent(percent);
  return exact === null ? '' : `${Math.round(exact)}%`;
};

const STATUS_WORDS = Object.freeze({
  met: 'unitResults.cell.met',
  approaching: 'unitResults.cell.almost',
  not_yet: 'unitResults.cell.notYet',
  insufficient: 'unitResults.cell.early'
});

/**
 * A current status cell: a whole percent and one word. The exact score stays in
 * the tooltip and the student panel. A teacher check has a 0-4 score instead.
 */
export const currentCellText = (cell, { almost = false } = {}) => {
  const level = currentLevelOf(cell);
  const wordKey = level === 'not_yet' && almost ? 'unitResults.cell.almost' : STATUS_WORDS[level];
  if (!wordKey) return { value: '–', wordKey: '' };
  const view = cell.teachingStatus?.view;
  if (view) return { value: `${view.state === 'early_read' ? '~' : ''}${wholePercentText(view.percent)}`, wordKey };
  return { value: cell.latest?.sourceType === 'teacher_check' ? currentCellCaption(cell.latest) : wholePercentText(cell.latest?.percent), wordKey };
};

/** The whole percent beside a report level. A level without its own percent has none. */
export const reportedCellPercent = (reported) => (
  reportedLevelValue(reported?.level) === null || reported.overridden || reported.basis?.teacherScoreOnly
    ? ''
    : wholePercentText(reported.basis?.percent)
);

/**
 * The latest percent of a current status, or the 0-4 score when the latest work
 * is a teacher check.
 */
export const currentCellCaption = (latest) => {
  if (!latest) return '';
  if (latest.sourceType === 'teacher_check') {
    const score = latest.scale4;
    return score === null || score === undefined || !Number.isFinite(Number(score)) ? '' : `${Number(score)}/4`;
  }
  const percent = exactPercent(latest.percent);
  return percent === null ? '' : `${percent}%`;
};

/** The word or percent a reported cell shows under its level. */
export const reportedCellCaption = (reported = {}, { hasEvidence = false } = {}) => {
  const marker = reportedCellMarker(reported, { hasEvidence });
  if (marker) return { tone: marker.tone, labelKey: marker.shortKey || marker.labelKey };
  if (reportedLevelValue(reported?.level) === null) return null;
  if (reported?.basis?.teacherScoreOnly) return { tone: 'teacher', labelKey: 'unitResults.reported.teacherScore' };
  const percent = exactPercent(reported?.basis?.percent);
  return percent === null ? null : { tone: 'percent', percent };
};

const reportMethodOf = (basis = {}) => basis.method || basis.aggregation || 'latest';

/**
 * How the report level was worked out, for tooltips and screen readers. Empty
 * for a teacher override (no percent is shown) and when there is no level.
 */
export const reportedBasisLines = (reported = {}, t, language = 'en') => {
  const basis = reported?.basis;
  const percent = exactPercent(basis?.percent);
  if (!basis || percent === null || reported.overridden || reportedLevelValue(reported.level) === null) return [];
  const source = basis.sources?.[0] || { title: basis.sourceTitle, date: basis.date };
  const method = reportMethodOf(basis);
  const work = [source.title || (source.sourceType ? t(sourceTypeLabelKey(source.sourceType)) : ''), formatSourceDate(source.date, language)]
    .filter(Boolean)
    .join(', ');
  const workLine = work
    ? t(method === 'highest_of_last_two' ? 'unitResults.reported.bestWork' : 'unitResults.reported.latestWork', { work })
    : '';
  if (basis.teacherScoreOnly) return [t('unitResults.reported.teacherScore'), workLine].filter(Boolean);
  return [
    t('unitResults.reported.percentLine', { percent }),
    t(`unitResults.reported.method.${method}`),
    basis.includesTeacherScore ? t('unitResults.reported.includesTeacherScore') : '',
    workLine
  ].filter(Boolean);
};

export const FEW_REPORT_QUESTIONS = 5;

/** The drawer's detail under the report card level, or null when there is nothing to explain. */
export const reportedDrawerDetail = (reported = {}) => {
  const basis = reported?.basis;
  const percent = exactPercent(basis?.percent);
  if (!basis || percent === null || reported.overridden || reportedLevelValue(reported.level) === null) return null;
  const total = Number(basis.total) || 0;
  // A mark without question detail makes the question count incomplete.
  const fewQuestions = !basis.unitemised && total > 0 && total < FEW_REPORT_QUESTIONS ? total : null;
  return {
    teacherScoreOnly: basis.teacherScoreOnly === true,
    percent,
    method: reportMethodOf(basis),
    correct: Number(basis.correct) || 0,
    total,
    unitemised: basis.unitemised === true,
    includesTeacherScore: basis.includesTeacherScore === true,
    fewQuestions,
    sources: Array.isArray(basis.sources) ? basis.sources : []
  };
};

export const DEFAULT_PASS_MARK = 80;

export const passMarkFor = (standard) => {
  const value = Number(standard?.masteryThreshold);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_PASS_MARK;
};

// With the new scoring on, a cell's status comes from its 0-4 view:
// meets/exceeds -> met, approaching, not_yet, an early read -> insufficient,
// nothing counted -> no_evidence. Null when the new scoring is off.
export const teachingLevelOf = (cell) => {
  const view = cell?.teachingStatus?.view;
  if (!view) return null;
  if (view.state === 'not_counted') return 'no_evidence';
  if (view.state === 'early_read') return 'insufficient';
  if (view.status === 'meets' || view.status === 'exceeds') return 'met';
  if (view.status === 'approaching') return 'approaching';
  if (view.status === 'not_yet') return 'not_yet';
  return null;
};

// The status this cell shows now: the new scoring's view when it is on,
// otherwise the saved level.
export const currentLevelOf = (cell) => teachingLevelOf(cell) || cell?.level || 'no_evidence';

// Display only: a "not yet" whose latest score already reaches the school's
// Developing cut is close, not far. The saved status stays not_yet.
export const isAlmostThere = (cell, developingPercent) => {
  // The new scoring has its own Approaching status, so no extra mark.
  if (cell?.teachingStatus?.view) return false;
  if (cell?.level !== 'not_yet') return false;
  const percent = Number(cell?.latest?.percent);
  const cut = Number(developingPercent);
  return Number.isFinite(percent) && Number.isFinite(cut) && percent >= cut;
};

const ALMOST_PRESENTATION = Object.freeze({
  className: 'almost',
  symbol: '◐',
  labelKey: 'unitResults.levels.almost'
});

export const statusPresentation = (level, { almost = false } = {}) => (
  almost && level === 'not_yet' ? ALMOST_PRESENTATION : levelPresentation(level)
);

// The score bands the reported level uses, from the school's own policy.
export const levelBands = (policy = {}) => {
  const levelCount = Number(policy?.levelCount) || 4;
  const developing = Number.isFinite(Number(policy?.developingPercent)) ? Number(policy.developingPercent) : 50;
  const meets = Number.isFinite(Number(policy?.meetsPercent)) ? Number(policy.meetsPercent) : 80;
  return {
    levelCount,
    developing,
    meets,
    developingTop: Math.max(developing, meets - 1),
    hasExceeds: levelCount > meetsAnchor(levelCount)
  };
};

// One next step for this student, from their own status (the class
// suggestion stays separate).
export const studentNextStepKey = (cell, { almost = false } = {}) => {
  // New scoring: Approaching and an early read have their own next steps.
  const view = cell?.teachingStatus?.view;
  if (view?.state === 'early_read') return 'unitResults.drawer.next.early';
  if (view?.state === 'scored' && view.status === 'approaching') return 'unitResults.drawer.next.approaching';
  const level = currentLevelOf(cell);
  if (level === 'met') return 'unitResults.drawer.next.met';
  if (level === 'approaching') return 'unitResults.drawer.next.almost';
  if (level === 'not_yet') return almost ? 'unitResults.drawer.next.almost' : 'unitResults.drawer.next.reteach';
  return 'unitResults.drawer.next.assess';
};

const roundPercent = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value)) : null);

/**
 * Why the reported level and the current status tell different stories for
 * one cell, or null when they agree. Returns an i18n key and its values; the
 * caller fills the source names.
 */
export const levelStatusGap = (cell, levelCount = 4) => {
  const level = currentLevelOf(cell);
  if (!cell || level === 'no_evidence') return null;
  const reported = cell.reported || {};
  const value = reportedLevelValue(reported.level);
  const latest = cell.latest || {};
  const latestValues = {
    latestSource: latest.sourceTitle || '',
    latestDate: latest.date ? String(latest.date).slice(0, 10) : '',
    latestPercent: roundPercent(latest.percent)
  };
  if (value === null) {
    return { key: 'unitResults.drawer.gap.practiceOnly', values: latestValues };
  }
  const meetsOrAbove = value >= meetsAnchor(levelCount);
  const statusMet = level === 'met';
  if (meetsOrAbove === statusMet) return null;
  const basis = reported.basis || {};
  const values = {
    ...latestValues,
    level: value,
    reportSource: basis.sourceTitle || '',
    reportDate: basis.date ? String(basis.date).slice(0, 10) : '',
    reportPercent: exactPercent(basis.percent)
  };
  if (reported.overridden) return { key: 'unitResults.drawer.gap.overridden', values };
  // A teacher score is not a quiz percent, and an average is not one quiz.
  let suffix = '';
  if (basis.teacherScoreOnly) suffix = 'Teacher';
  else if (['median_last_3', 'decaying_average'].includes(reportMethodOf(basis))) suffix = 'Combined';
  return {
    key: `unitResults.drawer.gap.${statusMet ? 'statusAhead' : 'statusBehind'}${suffix}`,
    values
  };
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
// first, then most not yet), and only when at least one student was assessed.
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

// ---- New scoring (Academic Excellence plan, sections 3 to 5) ----
// Shown only when the school switches the new scoring on. The four statuses
// reuse the reported-level colours so the grid keeps one palette.
export const TEACHING_STATUS_PRESENTATION = Object.freeze({
  not_yet: { tone: 'beginning', labelKey: 'unitResults.teaching.status.notYet' },
  approaching: { tone: 'developing', labelKey: 'unitResults.teaching.status.approaching' },
  meets: { tone: 'meets', labelKey: 'unitResults.teaching.status.meets' },
  exceeds: { tone: 'exceeds', labelKey: 'unitResults.teaching.status.exceeds' }
});

export const TEACHING_STATUS_ORDER = Object.freeze(['not_yet', 'approaching', 'meets', 'exceeds']);

export const VIEW_SOURCE_OPTIONS = Object.freeze([1, 2, 3, 4, 5]);

export const isTeachingStatusOn = (results) => results?.teachingStatus?.enabled === true;

// The 0-4 score with two decimals (65% -> "2.60"), or the percentage when the
// school shows percentages.
export const formatScore = (score, scoreDisplay = 'scale_0_4') => {
  if (!score || score.state === 'not_counted') return '–';
  if (scoreDisplay === 'percent') {
    const percent = exactPercent(score.percent);
    return percent === null ? '–' : `${percent}%`;
  }
  const value = Number(score.scale4);
  return Number.isFinite(value) ? value.toFixed(2) : '–';
};

/**
 * How one new-scoring cell looks: its tone, the number, its status label and
 * whether it is faded or only an early read.
 */
export const scoreCellPresentation = (score, { scoreDisplay = 'scale_0_4' } = {}) => {
  if (!score || score.state === 'not_counted') {
    return {
      tone: 'none',
      symbol: '–',
      labelKey: 'unitResults.teaching.notCounted',
      leaningKey: '',
      earlyRead: false,
      stale: false
    };
  }
  const symbol = formatScore(score, scoreDisplay);
  if (score.state === 'early_read') {
    return {
      tone: 'early',
      symbol: `~${symbol}`,
      labelKey: 'unitResults.teaching.earlyRead',
      leaningKey: TEACHING_STATUS_PRESENTATION[score.leaning]?.labelKey || '',
      earlyRead: true,
      stale: score.stale === true
    };
  }
  const status = TEACHING_STATUS_PRESENTATION[score.status] || TEACHING_STATUS_PRESENTATION.not_yet;
  return {
    tone: status.tone,
    symbol,
    labelKey: status.labelKey,
    leaningKey: '',
    earlyRead: false,
    stale: score.stale === true
  };
};

// "6 weeks old" for the title, "6w" under the number. Today's work has no
// short caption so a fresh grid stays quiet.
export const scoreAge = (score) => {
  if (!score || score.state === 'not_counted') return null;
  const weeks = Number(score.ageWeeks);
  const days = Number(score.ageDays);
  if (Number.isFinite(weeks) && weeks >= 1) {
    return { key: 'unitResults.teaching.ageWeeks', shortKey: 'unitResults.teaching.ageWeeksShort', count: weeks };
  }
  if (Number.isFinite(days) && days >= 1) {
    return { key: 'unitResults.teaching.ageDays', shortKey: 'unitResults.teaching.ageDaysShort', count: days };
  }
  return { key: 'unitResults.teaching.ageToday', shortKey: '', count: 0 };
};

// "2 of 3 sources" when the teacher asked for more sources than the student
// has answered; nothing when the number matches.
export const scoreSourcesNote = (score) => {
  if (!score || score.state === 'not_counted') return null;
  const used = Number(score.sourcesUsed);
  const requested = Number(score.sourcesRequested);
  if (!Number.isFinite(used) || !Number.isFinite(requested) || used >= requested) return null;
  return { key: 'unitResults.teaching.sourcesOf', used, requested };
};

// One readable line for a cell's title and screen-reader label.
export const scoreCellDescription = (score, t, { scoreDisplay = 'scale_0_4' } = {}) => {
  const presentation = scoreCellPresentation(score, { scoreDisplay });
  const parts = [];
  if (presentation.earlyRead) {
    parts.push(presentation.leaningKey
      ? t('unitResults.teaching.leaning', { status: t(presentation.leaningKey) })
      : t(presentation.labelKey));
    parts.push(t('unitResults.teaching.questionsSoFar', { count: Number(score.questionsUsed) || 0 }));
    if (Number(score.questionsNeeded) > 0) {
      parts.push(t('unitResults.teaching.questionsNeeded', { count: Number(score.questionsNeeded) }));
    }
  } else {
    parts.push(t(presentation.labelKey));
    if (presentation.symbol !== '–') parts.push(presentation.symbol);
  }
  const age = scoreAge(score);
  if (age) parts.push(t(age.key, { count: age.count }));
  const sources = scoreSourcesNote(score);
  if (sources) parts.push(t(sources.key, { used: sources.used, requested: sources.requested }));
  if (presentation.stale) parts.push(t('unitResults.teaching.stale'));
  return parts.join(' · ');
};

const TALLY_KEYS = {
  current: 'unitResults.grid.metOfAssessed',
  reported: 'unitResults.grid.thereOf',
  practice: 'unitResults.practice.rightOf'
};

/** A total in words: "3 of 5 met", or the same for report levels and practice. */
export const tallySentence = ({ there, total }, mode, t) => (
  t(TALLY_KEYS[mode], mode === 'current' ? { met: there, assessed: total } : { there, total })
);
