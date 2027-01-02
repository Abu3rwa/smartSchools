/** Small in-memory cache: entries expire after `ttlMs`, and the oldest goes first when full. */
export const createTtlCache = ({ ttlMs, maxEntries, now = Date.now }) => {
    const entries = new Map();

    const get = (key) => {
        const entry = entries.get(key);
        if (!entry) return null;
        if (entry.expiresAt <= now()) {
            entries.delete(key);
            return null;
        }
        return entry.value;
    };

    const set = (key, value) => {
        entries.delete(key);
        if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
        entries.set(key, { value, expiresAt: now() + ttlMs });
    };

    const removeByPrefix = (prefix) => {
        for (const key of [...entries.keys()]) {
            if (String(key).startsWith(prefix)) entries.delete(key);
        }
    };

    return { get, set, remove: (key) => entries.delete(key), removeByPrefix };
};
