const EDGE_TOLERANCE = 4;

/**
 * Finds the standards that are fully in view. Positions are distances from the edge
 * where reading starts, so left-to-right and right-to-left tables share one calculation.
 */
export const getStandardsColumnRange = (columns, viewStart, viewEnd) => {
  const isVisible = (column) => (
    column.start >= viewStart - EDGE_TOLERANCE && column.end <= viewEnd + EDGE_TOLERANCE
  );
  const first = columns.findIndex(isVisible);
  const last = columns.findLastIndex(isVisible);
  return {
    first: first + 1,
    last: last + 1,
    hasPrevious: columns.some((column) => column.start < viewStart - EDGE_TOLERANCE),
    hasNext: columns.some((column) => column.end > viewEnd + EDGE_TOLERANCE),
  };
};

/** Distance to scroll, in reading direction, to show the next or previous group of standards. */
export const getStandardsScrollDistance = (columns, viewStart, viewEnd, direction) => {
  if (direction > 0) {
    const next = columns.find((column) => column.end > viewEnd + EDGE_TOLERANCE);
    if (!next) return 0;
    const distance = next.start - viewStart;
    return distance > EDGE_TOLERANCE ? distance : viewEnd - viewStart;
  }
  const pageStart = viewStart - (viewEnd - viewStart);
  const previous = columns.find((column) => column.start >= pageStart - EDGE_TOLERANCE);
  return previous ? Math.min(previous.start - viewStart, 0) : 0;
};
