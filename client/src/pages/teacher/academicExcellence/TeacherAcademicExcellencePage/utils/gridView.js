import { percentOf } from '../../../../../utils/classLevel.js';
import { cellKey, indexCells, reportedLevelValue, teachingLevelOf } from './unitResultsPresentation.js';

import { practiceOf } from './skillpathPractice.js';

export { teachingLevelOf };

export const OTHER_STRAND = 'Other';

// The strand is the short letter code inside a standard code ("RL.5.1" -> RL,
// "ELA.5.L.1.A" -> L). Codes without one fall into a single "Other" group.
export const strandOf = (standard = {}) => {
  const code = String(standard.code || '').trim();
  if (!code) return OTHER_STRAND;
  const tokens = code.split(/[.\s/_-]+/).filter(Boolean);
  const token = tokens.find((part) => /^[A-Za-z]{1,3}$/.test(part) && part.toUpperCase() !== 'ELA');
  return token ? token.toUpperCase() : OTHER_STRAND;
};

export const buildStrands = (standards = []) => {
  const byKey = new Map();
  for (const standard of Array.isArray(standards) ? standards : []) {
    if (!standard) continue;
    const key = strandOf(standard);
    if (!byKey.has(key)) byKey.set(key, { key, standards: [] });
    byKey.get(key).standards.push(standard);
  }
  return [...byKey.values()];
};

const LEVEL_ORDER = { not_yet: 0, approaching: 1, insufficient: 2, no_evidence: 3, met: 4 };

export const levelOrder = (level) => (
  Number.isFinite(LEVEL_ORDER[level]) ? LEVEL_ORDER[level] : LEVEL_ORDER.no_evidence
);

// With the new scoring switch on, a cell carries its 0-4 status and the row
// counts, filters and sorting follow it instead of the old met/not met.
export const levelOf = (cell) => teachingLevelOf(cell) || cell?.level || 'no_evidence';

const compare = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
const byName = (a, b) => String(a.student.name || '').localeCompare(String(b.student.name || ''));

const summaryTotal = (summary = {}) => (
  (Number(summary.met) || 0)
  + (Number(summary.notYet) || 0)
  + (Number(summary.approaching) || 0)
  + (Number(summary.insufficient) || 0)
  + (Number(summary.noEvidence) || 0)
);

// A level a teacher set by hand is not a result: without work behind it the
// server sends no basis.
const hasReportResult = ({ reported } = {}) => (
  reportedLevelValue(reported?.level) !== null && !(reported.overridden && !reported.basis)
);

/**
 * The standards a view shows: those at least one student has a result on, in
 * the period the cells were loaded for. Reported level needs work that counts
 * for the report card; current status needs evidence that counts for it;
 * practice needs only an answered question.
 */
const SHOWN_BY = {
  current: (cell) => levelOf(cell) !== 'no_evidence',
  reported: hasReportResult,
  practice: (cell) => practiceOf(cell).answered > 0
};

export const shownStandardIds = (cells = [], mode = 'current') => new Set(
  (Array.isArray(cells) ? cells : [])
    .filter((cell) => cell && SHOWN_BY[mode](cell))
    .map((cell) => String(cell.standardId))
);

/** How many of these cells are met, of those with a status. A dash is not counted. */
export const statusTally = (cells = []) => {
  const levels = cells.map(levelOf);
  const there = levels.filter((level) => level === 'met').length;
  const total = levels.filter((level) => ['met', 'not_yet', 'approaching'].includes(level)).length;
  return { there, total, percent: percentOf(there, total) };
};

/** The date of the newest result per standard, so an old test is easy to spot. */
export const latestResultDates = (cells = []) => {
  const dates = new Map();
  for (const cell of Array.isArray(cells) ? cells : []) {
    const time = new Date(cell?.latest?.date || NaN).getTime();
    if (!Number.isFinite(time)) continue;
    const key = String(cell.standardId);
    if (time > (dates.get(key) || 0)) dates.set(key, time);
  }
  return dates;
};

/**
 * Everything the grid renders, computed once per relevant state change:
 * visible strands/standards, filtered and sorted student rows, and the
 * per-standard counts. `standards` are the ones the view shows; `tallyOf` counts
 * a row's reached standards in the view on screen.
 */
export const buildGridRows = ({
  students = [],
  standards = [],
  cells = [],
  summaryMap = new Map(),
  hiddenStrands = new Set(),
  strandFilter = 'all',
  supportByCell = new Map(),
  query = '',
  sortKey = 'name',
  mode = 'current',
  tallyOf = statusTally
}) => {
  const allStrands = buildStrands(standards);
  const visibleStrands = allStrands
    .filter((strand) => !hiddenStrands.has(strand.key))
    .filter((strand) => strandFilter === 'all' || strand.key === strandFilter);
  const visibleStandards = visibleStrands.flatMap((strand) => strand.standards);
  const cellMap = indexCells(cells);
  const queryText = String(query || '').trim().toLowerCase();

  const orderOf = (cell) => {
    if (mode === 'reported') return reportedLevelValue(cell?.reported?.level) ?? Infinity;
    if (mode === 'practice') {
      const { answered, right } = practiceOf(cell);
      return answered > 0 ? right / answered : Infinity;
    }
    return levelOrder(levelOf(cell));
  };

  let rows = (Array.isArray(students) ? students : []).map((student) => {
    const rowCells = visibleStandards.map((standard) => (
      cellMap.get(cellKey(student.id, standard.id)) || null
    ));
    const rowSupport = visibleStandards.map((standard) => (
      supportByCell.get(cellKey(student.id, standard.id)) || null
    ));
    return {
      student,
      cells: rowCells,
      support: rowSupport,
      tally: tallyOf(rowCells),
      mastered: rowCells.filter((cell) => levelOf(cell) === 'met').length,
      notYet: rowCells.filter((cell) => levelOf(cell) === 'not_yet').length,
      assessed: rowCells.filter((cell) => ['met', 'not_yet', 'approaching'].includes(levelOf(cell))).length
    };
  });

  if (queryText) {
    rows = rows.filter((row) => String(row.student.name || '').toLowerCase().includes(queryText));
  }
  if (sortKey.startsWith('standard:')) {
    const standardId = sortKey.slice('standard:'.length);
    const index = visibleStandards.findIndex((standard) => String(standard.id) === standardId);
    rows = [...rows];
    if (index >= 0) {
      rows.sort((a, b) => compare(orderOf(a.cells[index]), orderOf(b.cells[index])) || byName(a, b));
    } else {
      rows.sort(byName);
    }
  } else if (sortKey === 'mastered' || sortKey === 'support') {
    // Students without any result have nothing to compare, so they come last.
    const share = ({ tally }) => tally.there / tally.total;
    const direction = sortKey === 'mastered' ? -1 : 1;
    rows = [...rows].sort((a, b) => (
      (a.tally.total === 0) - (b.tally.total === 0)
      || (a.tally.total === 0 ? 0 : direction * (share(a) - share(b)))
      || byName(a, b)
    ));
  } else {
    rows = [...rows].sort(byName);
  }

  const standardsWithStats = visibleStandards.map((standard) => {
    const summary = summaryMap.get(standard.id) || {};
    const met = Number(summary.met) || 0;
    const total = summaryTotal(summary);
    const assessed = met + (Number(summary.notYet) || 0) + (Number(summary.approaching) || 0);
    return { standard, met, assessed, total, percent: total ? Math.round((met / total) * 100) : 0 };
  });

  return { allStrands, visibleStrands, visibleStandards, rows, standardsWithStats };
};

const csvCell = (value) => {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const buildCsv = ({ standards = [], rows = [], levelLabels = {} }) => {
  const header = ['Student', ...standards.map((standard) => standard.code || standard.name), 'Met'];
  const lines = [header.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push([
      row.student.name || row.student.id,
      ...row.cells.map((cell) => levelLabels[levelOf(cell)] || ''),
      `${row.mastered}/${row.assessed ?? standards.length}`
    ].map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
};
