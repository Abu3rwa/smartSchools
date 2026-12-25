import { cellKey, indexCells, teachingLevelOf } from './unitResultsPresentation.js';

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

const byName = (a, b) => String(a.student.name || '').localeCompare(String(b.student.name || ''));

const summaryTotal = (summary = {}) => (
  (Number(summary.met) || 0)
  + (Number(summary.notYet) || 0)
  + (Number(summary.approaching) || 0)
  + (Number(summary.insufficient) || 0)
  + (Number(summary.noEvidence) || 0)
);

const hasResult = (cell) => Boolean(cell) && (
  levelOf(cell) !== 'no_evidence' || cell.reported?.level !== null && cell.reported?.level !== undefined
);

/** Standards at least one student has a result for. */
export const standardIdsWithResults = (cells = []) => new Set(
  (Array.isArray(cells) ? cells : []).filter(hasResult).map((cell) => String(cell.standardId))
);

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
 * per-standard mastered share used by the pinned footer.
 */
export const buildGridRows = ({
  students = [],
  standards = [],
  cells = [],
  summaryMap = new Map(),
  hiddenStrands = new Set(),
  strandFilter = 'all',
  statusFilter = 'all',
  needsSupportOnly = false,
  inSupportOnly = false,
  supportByCell = new Map(),
  query = '',
  sortKey = 'name',
  hideEmpty = false,
  hiddenStandardIds = new Set()
}) => {
  const allStrands = buildStrands(standards);
  const withResults = hideEmpty ? standardIdsWithResults(cells) : null;
  const visibleStrands = allStrands
    .filter((strand) => !hiddenStrands.has(strand.key))
    .filter((strand) => strandFilter === 'all' || strand.key === strandFilter)
    .map((strand) => ({
      ...strand,
      standards: strand.standards.filter(({ id }) => (
        (!withResults || withResults.has(String(id))) && !hiddenStandardIds.has(String(id))
      ))
    }))
    .filter((strand) => strand.standards.length > 0);
  const visibleStandards = visibleStrands.flatMap((strand) => strand.standards);
  const cellMap = indexCells(cells);
  const queryText = String(query || '').trim().toLowerCase();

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
      mastered: rowCells.filter((cell) => levelOf(cell) === 'met').length,
      notYet: rowCells.filter((cell) => levelOf(cell) === 'not_yet').length,
      assessed: rowCells.filter((cell) => ['met', 'not_yet', 'approaching'].includes(levelOf(cell))).length
    };
  });

  if (queryText) {
    rows = rows.filter((row) => String(row.student.name || '').toLowerCase().includes(queryText));
  }
  if (needsSupportOnly) {
    rows = rows.filter((row) => row.notYet > 0);
  }
  if (inSupportOnly) {
    rows = rows.filter((row) => row.support.some(Boolean));
  }
  if (statusFilter !== 'all') {
    rows = rows.filter((row) => row.cells.some((cell) => levelOf(cell) === statusFilter));
  }

  if (sortKey.startsWith('standard:')) {
    const standardId = sortKey.slice('standard:'.length);
    const index = visibleStandards.findIndex((standard) => String(standard.id) === standardId);
    rows = [...rows];
    if (index >= 0) {
      rows.sort((a, b) => levelOrder(levelOf(a.cells[index])) - levelOrder(levelOf(b.cells[index])) || byName(a, b));
    } else {
      rows.sort(byName);
    }
  } else if (sortKey === 'mastered') {
    rows = [...rows].sort((a, b) => b.mastered - a.mastered || byName(a, b));
  } else if (sortKey === 'support') {
    rows = [...rows].sort((a, b) => b.notYet - a.notYet || byName(a, b));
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
      `${row.mastered}/${standards.length}`
    ].map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
};
