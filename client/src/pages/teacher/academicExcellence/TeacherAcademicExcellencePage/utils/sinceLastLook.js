// "Since you last looked": what actually changed in the already-loaded unit
// results. Every part comes from the engine's cells and support-cycle outcomes;
// nothing here estimates a number or predicts progress.

export const SINCE_PARTS = Object.freeze({
  NEW_ANSWERS: 'new_answers',
  MET_AFTER_SUPPORT: 'met_after_support',
  READY_TO_CLOSE: 'ready_to_close'
});

const toId = (value) => (value ? String(value) : '');

const dateValue = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

const cellFor = (cells, studentId, standardId) => (Array.isArray(cells) ? cells : [])
  .find((cell) => (
    toId(cell?.studentId) === studentId && toId(cell?.standardId) === standardId
  ));

/**
 * Only answers dated after the previous visit count as new. Without a recorded
 * previous visit there is no honest "since", so the time-scoped parts stay
 * empty while "ready to close" (a current state) can still show.
 */
export const buildSinceLastLook = ({ cells = [], cycles = [], previousAt = null } = {}) => {
  const previous = dateValue(previousAt);
  const isNewSince = (cell) => {
    const at = dateValue(cell?.latest?.date);
    return Boolean(previous && at && at > previous);
  };

  const newAnswerStandardIds = new Set();
  for (const cell of Array.isArray(cells) ? cells : []) {
    if (isNewSince(cell)) newAnswerStandardIds.add(toId(cell?.standardId));
  }

  const metAfterSupportStandardIds = new Set();
  const readyToCloseStandardIds = new Set();

  for (const cycle of Array.isArray(cycles) ? cycles : []) {
    if (!cycle) continue;
    const standardId = toId(cycle.standardId);
    if (cycle.status === 'open' && cycle.outcomes?.readyToClose) {
      readyToCloseStandardIds.add(standardId);
    }
    const outcomes = Array.isArray(cycle?.outcomes?.students) ? cycle.outcomes.students : [];
    for (const outcome of outcomes) {
      if (outcome?.outcome !== 'met_after_support') continue;
      const cell = cellFor(cells, toId(outcome.studentId), standardId);
      if (!isNewSince(cell)) continue;
      metAfterSupportStandardIds.add(standardId);
    }
    // A round closes by itself when everyone passed, so its record says who did.
    const passed = (cycle.completed || []).some((record) => previous && dateValue(record.at) > previous);
    if (cycle.status !== 'undone' && passed) metAfterSupportStandardIds.add(standardId);
  }

  const parts = [];
  if (newAnswerStandardIds.size > 0) {
    parts.push({
      part: SINCE_PARTS.NEW_ANSWERS,
      standardIds: [...newAnswerStandardIds],
      count: newAnswerStandardIds.size
    });
  }
  if (metAfterSupportStandardIds.size > 0) {
    parts.push({
      part: SINCE_PARTS.MET_AFTER_SUPPORT,
      standardIds: [...metAfterSupportStandardIds],
      count: metAfterSupportStandardIds.size
    });
  }
  if (readyToCloseStandardIds.size > 0) {
    parts.push({
      part: SINCE_PARTS.READY_TO_CLOSE,
      standardIds: [...readyToCloseStandardIds],
      count: readyToCloseStandardIds.size
    });
  }

  return { parts };
};
