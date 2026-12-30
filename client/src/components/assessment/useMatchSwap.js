import { useEffect, useRef, useState } from 'react';
import { movedRows, pickMatch, rowUsing } from '../../utils/matchSwap.js';

const HIGHLIGHT_MS = 2000;
const NOTHING = { rows: [], message: '' };
const STEP_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'];

/** Keys that change a closed dropdown at once: the arrows, or typing the first letters. */
const stepsThrough = (event) => !event.altKey && !event.ctrlKey && !event.metaKey
  && (STEP_KEYS.includes(event.key) || (event.key.length === 1 && event.key !== ' '));

/**
 * Matching rows whose dropdowns swap instead of locking each other.
 * `selections` is a Map of row -> choice, `onChange` gets the whole next Map in one call, and
 * `describe(row, choice)` gives the words read out for the other row that changed ('' = now empty).
 */
const useMatchSwap = ({ selections, onChange, describe, canRepeat = false }) => {
  const [notice, setNotice] = useState(NOTHING);
  // With the arrow keys a student passes over matches on the way to the one they want. Each step
  // starts again from the answer before the first one, so passing over a match never takes it.
  const run = useRef(null);

  useEffect(() => {
    if (!notice.message) return undefined;
    const timer = setTimeout(() => setNotice(NOTHING), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const endRun = () => { run.current = null; };

  const pick = (row, choice) => {
    const from = run.current?.row === row ? run.current.from : selections;
    const next = pickMatch(from, row, choice, { canRepeat });
    const moved = movedRows(selections, next, row);
    setNotice(moved.length
      ? { rows: moved.map((entry) => entry.row), message: moved.map((entry) => describe(entry.row, entry.choice)).join(' ') }
      : NOTHING);
    onChange(next);
  };

  return {
    message: notice.message,
    isMoved: (row) => notice.rows.includes(row),
    /** The other row that has this choice, to say so in the list. */
    usedBy: (choice, row) => (canRepeat ? undefined : rowUsing(selections, choice, row)),
    selectProps: (row) => ({
      onChange: (event) => pick(row, event.target.value),
      onKeyDown: (event) => {
        if (!stepsThrough(event)) endRun();
        else if (run.current?.row !== row) run.current = { row, from: selections };
      },
      onPointerDown: endRun,
      onBlur: endRun
    })
  };
};

export default useMatchSwap;
