import { currentCellText, currentLevelOf, isAlmostThere } from './unitResultsPresentation.js';

// Free SkillPath practice beside the status. It is never part of the status
// here: the server says when a school counts it.

// A percent from a handful of answers says nothing, so it waits for five.
export const FEWEST_ANSWERS = 5;

export const practiceOf = (cells) => {
  const totals = (Array.isArray(cells) ? cells : [cells]).reduce((sum, cell) => ({
    answered: sum.answered + (Number(cell?.skillpath?.answered) || 0),
    right: sum.right + (Number(cell?.skillpath?.right) || 0)
  }), { answered: 0, right: 0 });
  return {
    ...totals,
    percent: totals.answered >= FEWEST_ANSWERS ? Math.round((totals.right / totals.answered) * 100) : null
  };
};

/** The same count in the shape the grid's totals use: how many were right first time, of how many. */
export const practiceTally = (cells) => {
  const { answered, right, percent } = practiceOf(cells);
  return { there: right, total: answered, percent };
};

/** The word for a current status that still needs practice, or '' when it does not. */
export const needWordKey = (cell, developingPercent) => (
  ['not_yet', 'approaching'].includes(currentLevelOf(cell))
    ? currentCellText(cell, { almost: isAlmostThere(cell, developingPercent) }).wordKey
    : ''
);

/** The two short lines a teacher reads: how much, and how well. */
export const practiceLines = (practice, t) => {
  if (!practice || practice.answered === 0) return { done: t('unitResults.skillpath.none'), how: '' };
  return {
    done: t('unitResults.skillpath.questions', { count: practice.answered }),
    how: practice.percent === null
      ? t('unitResults.skillpath.few')
      : t('unitResults.skillpath.right', { percent: practice.percent })
  };
};

export const practiceSentence = (practice, t) => {
  const { done, how } = practiceLines(practice, t);
  return how ? t('unitResults.skillpath.joined', { done, how }) : done;
};

/** Whether the school counts it, in the words under the table. */
export const practiceNoteKey = (teachingStatus) => (
  teachingStatus?.countsSkillpath === true ? 'unitResults.skillpath.noteCounts' : 'unitResults.skillpath.note'
);
