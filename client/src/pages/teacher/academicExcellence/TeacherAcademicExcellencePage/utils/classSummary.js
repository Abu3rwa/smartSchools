import {
  isAlmostThere,
  meetsAnchor,
  reportedLevelPresentation,
  reportedLevelValue
} from './unitResultsPresentation.js';
import { levelOf } from './gridView.js';
import { practiceOf, practiceTally } from './skillpathPractice.js';
import { percentOf } from '../../../../../utils/classLevel.js';

/** The report levels a school uses, highest first. A 3-level scale has no Exceeds. */
export const reportedTones = (levelCount) => [
  ...(levelCount > meetsAnchor(levelCount) ? ['exceeds'] : []),
  'meets', 'developing', 'beginning'
];

const hasReportedLevel = (cell) => reportedLevelValue(cell?.reported?.level) !== null;

/** How many of these cells have a report level, and how many of those are Meets or higher. */
export const reportedTally = (cells, levelCount) => {
  const levels = (cells || []).filter(hasReportedLevel).map((cell) => reportedLevelValue(cell.reported.level));
  const there = levels.filter((level) => level >= meetsAnchor(levelCount)).length;
  return { there, total: levels.length, percent: percentOf(there, levels.length) };
};

/** One tally for each standard, over the whole class. */
export const tallyByStandard = (cells, tallyOf) => {
  const byStandard = new Map();
  for (const cell of cells || []) {
    const key = String(cell.standardId);
    if (!byStandard.has(key)) byStandard.set(key, []);
    byStandard.get(key).push(cell);
  }
  return new Map([...byStandard].map(([key, list]) => [key, tallyOf(list)]));
};

export const reportedByStandard = (cells, levelCount) => (
  tallyByStandard(cells, (list) => reportedTally(list, levelCount))
);

/**
 * The class in one line and one bar, for the view on screen. Report levels
 * count every quiz level; current status counts every student with a score;
 * practice counts every first try.
 */
export const classSummary = ({ cells = [], mode, levelCount, developingPercent }) => {
  if (mode === 'practice') {
    const tally = practiceTally(cells);
    return {
      ...tally,
      standardCount: new Set(cells.filter((cell) => practiceOf(cell).answered > 0).map((cell) => String(cell.standardId))).size,
      parts: [
        { tone: 'meets', labelKey: 'unitResults.practice.right', count: tally.there },
        { tone: 'developing', labelKey: 'unitResults.practice.notRight', count: tally.total - tally.there }
      ]
    };
  }
  if (mode === 'reported') {
    const levelled = cells.filter(hasReportedLevel);
    const { there, total, percent } = reportedTally(levelled, levelCount);
    const toneOf = (cell) => reportedLevelPresentation(cell.reported.level, levelCount).tone;
    return {
      there,
      total,
      percent,
      standardCount: new Set(levelled.map((cell) => String(cell.standardId))).size,
      parts: reportedTones(levelCount).map((tone) => ({
        tone,
        labelKey: `unitResults.reportedLevels.${tone}`,
        count: levelled.filter((cell) => toneOf(cell) === tone).length
      }))
    };
  }
  const statusOf = (cell) => {
    const level = levelOf(cell);
    return level === 'approaching' || (level === 'not_yet' && isAlmostThere(cell, developingPercent)) ? 'almost' : level;
  };
  const scored = cells.map((cell) => ({ status: statusOf(cell), standardId: String(cell.standardId) }))
    .filter(({ status }) => ['met', 'almost', 'not_yet'].includes(status));
  const countOf = (status) => scored.filter((cell) => cell.status === status).length;
  return {
    there: countOf('met'),
    total: scored.length,
    percent: percentOf(countOf('met'), scored.length),
    standardCount: new Set(scored.map((cell) => cell.standardId)).size,
    parts: [
      { tone: 'meets', labelKey: 'unitResults.levels.met', count: countOf('met') },
      { tone: 'developing', labelKey: 'unitResults.levels.almost', count: countOf('almost') },
      { tone: 'beginning', labelKey: 'unitResults.levels.notYet', count: countOf('not_yet') }
    ]
  };
};
