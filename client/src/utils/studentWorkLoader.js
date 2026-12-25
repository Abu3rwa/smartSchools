// The server is small, so a list is asked for once and kept for a short time.
const FRESH_MS = 2 * 60 * 1000;
const PAGE_LIMIT = 50;
const MAX_PAGES = 20;

const toList = (data) => ({
  items: Array.isArray(data?.items) ? data.items : [],
  categories: Array.isArray(data?.facets?.categories) ? data.facets.categories : [],
  sourceErrors: Array.isArray(data?.sourceErrors) ? data.sourceErrors : [],
});

/**
 * Loads every row of the student's work. A server that does not know
 * `view=all` yet answers with one page and no `view`, so the pages are read
 * one after the other instead.
 */
export const fetchAllWork = async (get, academicYear) => {
  const base = academicYear ? { academicYear } : {};
  const first = await get({ ...base, view: 'all', limit: PAGE_LIMIT });
  if (first?.view === 'all' || !first?.pagination?.hasMore) return toList(first);

  const list = toList(first);
  const seen = new Set(list.items.map((item) => item.id));
  for (let page = 2; page <= MAX_PAGES; page += 1) {
    const next = await get({ ...base, page, limit: PAGE_LIMIT });
    for (const item of toList(next).items) {
      if (!seen.has(item.id)) list.items.push(item);
      seen.add(item.id);
    }
    if (!next?.pagination?.hasMore) break;
  }
  return list;
};

/** Keeps the answer of `fetch(key)` for a short time, for one signed-in person. */
export const createKeptLoader = ({ fetch, scope = () => '', changedSince = () => false, now = Date.now }) => {
  const kept = new Map();
  const running = new Map();
  const keyOf = (key) => `${scope()}|${key || ''}`;

  /** What is in memory, even when it is old; the page shows it while it reloads. */
  const peek = (key) => kept.get(keyOf(key)) || null;

  const isFresh = (entry) => Boolean(entry)
    && now() - entry.loadedAt < FRESH_MS
    && !changedSince(entry.loadedAt);

  const load = (key, { force = false } = {}) => {
    const id = keyOf(key);
    if (!force && isFresh(kept.get(id))) return Promise.resolve(kept.get(id));
    if (!force && running.has(id)) return running.get(id);

    // Counted from before the request: a save during it makes the answer old.
    const loadedAt = now();
    const request = Promise.resolve(fetch(key))
      .then((data) => {
        const entry = { data, loadedAt };
        // Another person signing in must never see this list.
        for (const other of kept.keys()) if (!other.startsWith(`${scope()}|`)) kept.delete(other);
        if (id === keyOf(key)) kept.set(id, entry);
        return entry;
      })
      .finally(() => {
        if (running.get(id) === request) running.delete(id);
      });
    running.set(id, request);
    return request;
  };

  return { peek, load };
};
