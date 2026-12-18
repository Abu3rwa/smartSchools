// Pure helpers for the student drawer when the new scoring (teaching status)
// is on: the hero's state, the band bar, the actions per state, the prompt
// group, the evidence list grouped into counted and not counted, and the
// points of the score-over-time chart. Display only: nothing here changes a
// score.

export const DEFAULT_BANDS = Object.freeze({ notYetPercent: 50, meetsPercent: 75, exceedsPercent: 90 });

const finite = (value) => (value === null || value === undefined || value === '' ? null
  : (Number.isFinite(Number(value)) ? Number(value) : null));

// The school's band cut-offs, or the defaults when they are missing or out of order.
export const bandsOf = (teachingStatus) => {
  const bands = teachingStatus?.bands || {};
  const notYetPercent = finite(bands.notYetPercent);
  const meetsPercent = finite(bands.meetsPercent);
  const exceedsPercent = finite(bands.exceedsPercent);
  if (notYetPercent === null || meetsPercent === null || exceedsPercent === null) return { ...DEFAULT_BANDS };
  if (!(notYetPercent > 0 && notYetPercent < meetsPercent && meetsPercent < exceedsPercent && exceedsPercent <= 100)) {
    return { ...DEFAULT_BANDS };
  }
  return { notYetPercent, meetsPercent, exceedsPercent };
};

// Same mapping as the server's percentToScale4: 50% → 2.00, 75% → 3.00,
// 90% or more → 4.00, linear between, floored to two decimals.
export const percentToScale4 = (percent, bands = DEFAULT_BANDS) => {
  const { notYetPercent, meetsPercent, exceedsPercent } = { ...DEFAULT_BANDS, ...bands };
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  let value;
  if (p >= exceedsPercent) value = 4;
  else if (p >= meetsPercent) value = 3 + (p - meetsPercent) / (exceedsPercent - meetsPercent);
  else if (p >= notYetPercent) value = 2 + (p - notYetPercent) / (meetsPercent - notYetPercent);
  else value = 2 * (p / notYetPercent);
  return Math.floor(value * 100 + 1e-9) / 100;
};

// Widths of the four band segments on the percent bar, in percent of the bar.
export const bandSegments = (bands = DEFAULT_BANDS) => {
  const { notYetPercent, meetsPercent, exceedsPercent } = { ...DEFAULT_BANDS, ...bands };
  return [
    { key: 'not_yet', from: 0, width: notYetPercent },
    { key: 'approaching', from: notYetPercent, width: meetsPercent - notYetPercent },
    { key: 'meets', from: meetsPercent, width: exceedsPercent - meetsPercent },
    { key: 'exceeds', from: exceedsPercent, width: 100 - exceedsPercent }
  ];
};

export const TEACHING_STATUS_KEYS = Object.freeze({
  not_yet: 'notYet',
  approaching: 'approaching',
  meets: 'meets',
  exceeds: 'exceeds'
});

// The status symbol always goes with a word, never alone.
export const STATE_SYMBOLS = Object.freeze({
  not_yet: '✗',
  approaching: '◐',
  meets: '✓',
  exceeds: '★',
  early: '~',
  none: '–'
});

/**
 * The hero's state: 'none' (no evidence), 'early' (early read) or the status.
 */
export const heroStateOf = (view) => {
  if (!view || view.state === 'not_counted') return 'none';
  if (view.state === 'early_read') return 'early';
  if (TEACHING_STATUS_KEYS[view.status]) return view.status;
  return 'none';
};

/**
 * Which set of next-step buttons a state gets:
 * 'support' (Not yet), 'group' (Approaching), 'practice' (Meets, Exceeds,
 * Old work), 'early' (early read) or 'empty' (no evidence).
 */
export const actionSetFor = (state) => {
  if (state === 'not_yet') return 'support';
  if (state === 'approaching') return 'group';
  if (state === 'meets' || state === 'exceeds') return 'practice';
  if (state === 'early') return 'early';
  return 'empty';
};

const groupCount = (summary, key) => (Array.isArray(summary?.[key]) ? summary[key].length : 0);

/**
 * The group a copied AI prompt is built for: the student's own group when
 * they are Not yet or Approaching, otherwise the standard's first group that
 * has students (Not yet first). Null when neither group has anyone, because
 * the server then has nothing to build a prompt from.
 */
export const promptGroupFor = (state, summary) => {
  const notYet = groupCount(summary, 'notYetStudentIds');
  const approaching = groupCount(summary, 'approachingStudentIds');
  if (state === 'not_yet' && notYet > 0) return 'not_yet';
  if (state === 'approaching' && approaching > 0) return 'approaching';
  if (state === 'not_yet' || state === 'approaching') return null;
  if (notYet > 0) return 'not_yet';
  if (approaching > 0) return 'approaching';
  return null;
};

const timeOf = (value) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

const sameDay = (a, b) => a !== null && b !== null
  && new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);

// History rows grouped the way the scoring groups them: one assessment per
// source type and source id, dated by its newest row.
const historyAssessments = (history) => {
  const groups = new Map();
  for (const entry of Array.isArray(history) ? history : []) {
    if (!entry || entry.setAside) continue;
    const key = `${entry.sourceType || ''}:${entry.sourceId || ''}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        sourceType: entry.sourceType || '',
        sourceTitle: entry.sourceTitle || '',
        time: timeOf(entry.date),
        entries: []
      });
    }
    const group = groups.get(key);
    group.entries.push(entry);
    const time = timeOf(entry.date);
    if (time !== null && (group.time === null || time > group.time)) group.time = time;
    if (!group.sourceTitle && entry.sourceTitle) group.sourceTitle = entry.sourceTitle;
  }
  return [...groups.values()];
};

const pickMatch = (item, candidates) => {
  const itemTime = timeOf(item.date);
  const type = item.sourceType || '';
  const title = item.sourceTitle || '';
  const sameType = candidates.filter((group) => group.sourceType === type);
  const titled = sameType.filter((group) => !title || !group.sourceTitle || group.sourceTitle === title);
  return titled.find((group) => group.time === itemTime)
    || titled.find((group) => sameDay(group.time, itemTime))
    || sameType.find((group) => group.time !== null && group.time === itemTime)
    || null;
};

const mergeQuestions = (entries, field) => entries.flatMap((entry) => (
  Array.isArray(entry[field]) ? entry[field] : []
));

/**
 * One row per assessment, newest first, from the scoring's evidence list
 * (counted or not, with its reason) joined to the answer history (the
 * missed/correct questions and the entry used to set it aside). History the
 * scoring did not list (set aside, or not on this score) is added as not
 * counted; set-aside rows keep their record for Undo.
 */
export const buildEvidenceRows = (evidence, history, { stale = false } = {}) => {
  const assessments = historyAssessments(history);
  const unused = new Set(assessments);
  const asides = (Array.isArray(history) ? history : []).filter((entry) => entry?.setAside);
  const usedAsides = new Set();
  const rows = [];

  (Array.isArray(evidence) ? evidence : []).forEach((item, index) => {
    if (!item) return;
    // A set-aside answer the scoring still lists is shown once, with its
    // record (who, when, why and Undo) from the history.
    if (item.counted !== true && item.reason === 'set_aside') {
      const itemTime = timeOf(item.date);
      const aside = asides.find((entry) => !usedAsides.has(entry)
        && (entry.sourceType || '') === (item.sourceType || '')
        && (!item.sourceTitle || !entry.sourceTitle || entry.sourceTitle === item.sourceTitle)
        && (timeOf(entry.date) === itemTime || sameDay(timeOf(entry.date), itemTime)));
      if (aside) {
        usedAsides.add(aside);
        const possible = finite(item.possible);
        rows.push({
          key: `aside:${aside.id}`,
          date: item.date || aside.date || null,
          sourceType: item.sourceType || aside.sourceType || '',
          sourceTitle: item.sourceTitle || aside.sourceTitle || '',
          correct: finite(item.correct),
          possible,
          percent: possible > 0 ? finite(item.percent) : finite(aside.percent),
          counted: false,
          reason: 'set_aside',
          stale: false,
          setAside: aside.setAside,
          entry: aside,
          missedQuestions: [],
          correctQuestions: []
        });
        return;
      }
    }
    const match = pickMatch(item, [...unused]);
    if (match) unused.delete(match);
    const entries = match ? match.entries : [];
    const possible = finite(item.possible);
    rows.push({
      key: `ev:${item.sourceType || ''}:${match ? match.key : index}:${item.date || ''}`,
      date: item.date || null,
      sourceType: item.sourceType || '',
      sourceTitle: item.sourceTitle || match?.sourceTitle || '',
      correct: finite(item.correct),
      possible,
      percent: possible > 0 ? finite(item.percent) : null,
      counted: item.counted === true,
      reason: item.counted === true ? null : (item.reason || null),
      stale: item.counted === true && stale === true,
      setAside: null,
      entry: entries[0] || null,
      missedQuestions: mergeQuestions(entries, 'missedQuestions'),
      correctQuestions: mergeQuestions(entries, 'correctQuestions')
    });
  });

  for (const group of unused) {
    const entries = group.entries;
    const percents = entries.map((entry) => finite(entry.percent)).filter((value) => value !== null);
    rows.push({
      key: `hist:${group.key}`,
      date: group.time !== null ? new Date(group.time).toISOString() : null,
      sourceType: group.sourceType,
      sourceTitle: group.sourceTitle,
      correct: null,
      possible: null,
      percent: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : null,
      counted: false,
      reason: null,
      stale: false,
      setAside: null,
      entry: entries[0] || null,
      missedQuestions: mergeQuestions(entries, 'missedQuestions'),
      correctQuestions: mergeQuestions(entries, 'correctQuestions')
    });
  }

  for (const entry of asides) {
    if (usedAsides.has(entry)) continue;
    rows.push({
      key: `aside:${entry.id}`,
      date: entry.date || null,
      sourceType: entry.sourceType || '',
      sourceTitle: entry.sourceTitle || '',
      correct: null,
      possible: null,
      percent: finite(entry.percent),
      counted: false,
      reason: 'set_aside',
      stale: false,
      setAside: entry.setAside,
      entry,
      missedQuestions: [],
      correctQuestions: []
    });
  }

  return rows.sort((a, b) => (timeOf(b.date) ?? -Infinity) - (timeOf(a.date) ?? -Infinity));
};

// Counted first, then not counted; each newest first.
export const groupEvidenceRows = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  return {
    counted: list.filter((row) => row.counted),
    notCounted: list.filter((row) => !row.counted)
  };
};

// A row opens only when it has something to show: questions, a set-aside
// record, or (for the teacher) the set-aside form.
export const rowHasDetail = (row, { canSetAside = false } = {}) => {
  if (!row) return false;
  if (row.setAside) return true;
  if (row.missedQuestions.length > 0 || row.correctQuestions.length > 0) return true;
  return row.counted && canSetAside && Boolean(row.entry?.sourceId);
};

/**
 * The points of the score-over-time chart, oldest first: one per assessment
 * with a date and a percent, at its 0-4 score on the real band cut-offs.
 * kind is 'counted' or 'not_counted'; counted points of an early read are
 * 'early' and of old work are 'stale'.
 */
export const trendSeries = (rows, { bands = DEFAULT_BANDS, state = '', stale = false } = {}) => (
  (Array.isArray(rows) ? rows : [])
    .filter((row) => timeOf(row.date) !== null && finite(row.percent) !== null)
    .map((row) => {
      let kind = 'not_counted';
      if (row.counted) {
        if (state === 'early') kind = 'early';
        else if (stale) kind = 'stale';
        else kind = 'counted';
      }
      return {
        key: row.key,
        date: row.date,
        time: timeOf(row.date),
        percent: finite(row.percent),
        score: percentToScale4(row.percent, bands),
        kind
      };
    })
    .sort((a, b) => a.time - b.time)
);

/**
 * Chart geometry in a 360 × 140 box: x per point (oldest at the reading
 * start: left in LTR, right in RTL) and y for a 0-4 score. The score ticks sit
 * on the reading-start side.
 */
export const chartLayout = ({ count, rtl = false, width = 360, height = 140 } = {}) => {
  const padT = 10;
  const padB = 22;
  const axis = 30;
  const edge = 10;
  const left = rtl ? edge : axis;
  const right = rtl ? axis : edge;
  const plotW = width - left - right;
  const plotH = height - padT - padB;
  const n = Math.max(0, Number(count) || 0);
  const xOf = (index) => {
    const frac = n <= 1 ? 0.5 : index / (n - 1);
    return rtl ? width - right - frac * plotW : left + frac * plotW;
  };
  const yOf = (score) => padT + (1 - Math.max(0, Math.min(4, Number(score) || 0)) / 4) * plotH;
  return {
    width,
    height,
    left,
    right,
    plotW,
    plotH,
    padT,
    xOf,
    yOf,
    tickX: rtl ? width - 2 : 2,
    tickAnchor: rtl ? 'end' : 'start',
    labelY: height - 6
  };
};

// Splits text into plain parts and number runs ("50–74%", "83%", "15") so a
// right-to-left page can keep each run left-to-right with Western digits.
const NUMBER_RUN = /(\d[\d.,]*(?:\s*[–-]\s*\d[\d.,]*)?%?)/;

export const numberRuns = (text) => String(text ?? '')
  .split(NUMBER_RUN)
  .filter((part) => part !== '')
  .map((part) => ({ text: part, number: NUMBER_RUN.test(part) && /^\d/.test(part) }));
