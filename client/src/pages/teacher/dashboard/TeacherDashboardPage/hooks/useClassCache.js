import { useCallback, useEffect, useState } from 'react';

const NOTHING = { scope: null, entries: {}, failed: null };

/**
 * One request per class, kept so that going back to a class does not read it
 * again. `classId` '' asks the server for the first class, and null waits.
 * Entries older than `version` stay on screen while they are read again.
 */
const useClassCache = ({ scope, classId, version, load }) => {
    const [state, setState] = useState(NOTHING);
    const [retries, setRetries] = useState(0);
    const inScope = state.scope === scope;
    const entry = inScope && classId !== null ? state.entries[classId] : undefined;
    const stamp = version + retries;
    const isFresh = entry?.stamp === stamp;
    const requestKey = [scope, classId, stamp].join('|');

    useEffect(() => {
        if (classId === null || isFresh) return undefined;
        let cancelled = false;

        load({ classId, refresh: stamp > 0 })
            .then((data) => {
                if (cancelled) return;
                const loaded = { data, stamp };
                setState((current) => {
                    const entries = current.scope === scope ? current.entries : {};
                    // The answer for '' also answers for the class it turned out to be.
                    const answered = data.classId ? { [data.classId]: loaded } : {};
                    return { scope, entries: { ...entries, ...answered, [classId]: loaded }, failed: null };
                });
            })
            .catch(() => {
                if (cancelled) return;
                setState((current) => ({
                    scope, entries: current.scope === scope ? current.entries : {}, failed: requestKey
                }));
            });

        return () => {
            cancelled = true;
        };
    }, [scope, classId, stamp, isFresh, requestKey, load]);

    const failed = state.failed === requestKey;
    const retry = useCallback(() => setRetries((count) => count + 1), []);
    // The class names stay while another class loads.
    const known = inScope ? Object.values(state.entries)[0]?.data : undefined;

    return {
        data: failed ? null : entry?.data || null,
        known: known || null,
        error: failed,
        loading: !failed && !isFresh,
        retry
    };
};

export default useClassCache;
