const DEFAULT_DELAY_MS = 1500;
const HOLD_LIMIT_MS = 4000;

/**
 * Answers in progress, kept outside React so leaving a reading never drops them.
 * One entry per student and assignment. The newest answers always win: a slow
 * reply to an older save can only confirm the version it carried.
 */
export const createDraftStore = ({
  save,
  delay = DEFAULT_DELAY_MS,
  holdLimit = HOLD_LIMIT_MS,
  isFinished = () => false,
  now = () => Date.now(),
} = {}) => {
  const entries = new Map();
  const listeners = new Map();

  const announce = (key, status) => {
    listeners.get(key)?.forEach((listener) => listener(status));
  };

  const hasUnsent = (entry) => entry.version > entry.savedVersion;

  const cancelTimer = (entry) => {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
  };

  const drop = (key, entry) => {
    entry.closed = true;
    cancelTimer(entry);
    if (entries.get(key) === entry) entries.delete(key);
  };

  // One request at a time, so an older save can never land after a newer one.
  const sendAll = async (key, entry) => {
    while (hasUnsent(entry) && !entry.held && !entry.closed) {
      const { version, assignmentId, textId, answers } = entry;
      announce(key, 'saving');
      try {
        await save({ assignmentId, textId, answers });
      } catch (error) {
        if (entry.closed) return;
        if (isFinished(error)) {
          drop(key, entry);
          announce(key, 'idle');
        } else {
          announce(key, 'failed');
        }
        return;
      }
      entry.savedVersion = version;
      entry.savedAt = now();
      if (!entry.closed && !hasUnsent(entry)) announce(key, 'saved');
    }
  };

  const flush = (key) => {
    const entry = entries.get(key);
    if (!entry) return Promise.resolve();
    cancelTimer(entry);
    if (!entry.sending) {
      entry.sending = sendAll(key, entry).finally(() => {
        entry.sending = null;
      });
    }
    return entry.sending;
  };

  const queue = (key, { assignmentId, textId, answers }) => {
    if (!key) return;
    const entry = entries.get(key) || {
      version: 0,
      savedVersion: 0,
      savedAt: null,
      timer: null,
      sending: null,
      held: false,
      closed: false,
    };
    Object.assign(entry, { assignmentId, textId, answers, version: entry.version + 1 });
    entries.set(key, entry);
    announce(key, 'saving');
    cancelTimer(entry);
    entry.timer = setTimeout(() => flush(key), delay);
  };

  /** Answers the server may not have had yet when a load began at `since`. */
  const newerThan = (key, since) => {
    const entry = entries.get(key);
    if (!entry) return null;
    return hasUnsent(entry) || entry.savedAt >= since ? entry.answers : null;
  };

  /** Pause saving while the answers are submitted, once any save under way has ended. */
  const hold = (key) => {
    const entry = entries.get(key);
    if (!entry) return Promise.resolve();
    entry.held = true;
    cancelTimer(entry);
    if (!entry.sending) return Promise.resolve();
    let limit;
    return Promise.race([
      entry.sending,
      new Promise((resolve) => { limit = setTimeout(resolve, holdLimit); }),
    ]).finally(() => clearTimeout(limit));
  };

  /** The submit failed: go back to saving. */
  const release = (key) => {
    const entry = entries.get(key);
    if (!entry) return Promise.resolve();
    entry.held = false;
    return Promise.resolve(entry.sending).then(() => flush(key));
  };

  /** The answers were submitted, so nothing may be sent any more. */
  const close = (key) => {
    const entry = entries.get(key);
    if (entry) drop(key, entry);
    announce(key, 'idle');
  };

  const subscribe = (key, listener) => {
    const set = listeners.get(key) || new Set();
    set.add(listener);
    listeners.set(key, set);
    return () => {
      set.delete(listener);
      if (!set.size && listeners.get(key) === set) listeners.delete(key);
    };
  };

  return { queue, flush, newerThan, hold, release, close, subscribe };
};
