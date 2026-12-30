// The rule behind every "match the pairs" answer: a match belongs to one row at a time.
// Rows and choices are plain keys, and a selection is a Map of row -> choice.

const same = (left, right) => String(left) === String(right);

/**
 * The student picks `choice` for `row`; an empty choice clears the row.
 * A choice another row already has is swapped with it, or taken from it when this row was empty.
 * Every row that changes is in the one Map that comes back, so no answer is doubled or lost halfway.
 */
export const pickMatch = (selections, row, choice, { canRepeat = false } = {}) => {
  const next = new Map(selections);
  if (choice === '' || choice === null || choice === undefined) {
    next.delete(row);
    return next;
  }
  let own = selections.has(row) ? selections.get(row) : null;
  if (own !== null && same(own, choice)) return next;
  next.set(row, choice);
  if (canRepeat) return next;
  for (const [other, taken] of selections) {
    if (other === row || !same(taken, choice)) continue;
    if (own === null) next.delete(other);
    else next.set(other, own);
    own = null; // An old answer that was already doubled must not be doubled again.
  }
  return next;
};

/** The rows, other than the student's own, that read differently after a pick. */
export const movedRows = (before, after, row) => [...new Set([...before.keys(), ...after.keys()])]
  .filter((other) => other !== row && !same(before.get(other) ?? '', after.get(other) ?? ''))
  .map((other) => ({ row: other, choice: after.get(other) ?? '' }));

/** The row that has this choice, or undefined. The student's own row does not count. */
export const rowUsing = (selections, choice, row) => [...selections.keys()]
  .find((other) => other !== row && same(selections.get(other), choice));
