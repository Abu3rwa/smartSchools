/** Pages that moved, so a shortcut saved under the old address keeps working. */
const MOVED_PATHS = {
    '/portal/practice/sb-results': '/portal/my-results',
    '/portal/behavior': '/portal/student-growth',
    '/portal/plp/logger': '/portal/student-growth',
    '/portal/plp/records': '/portal/student-growth',
    // Students still have this page, so it moves only for people who lost it.
    '/portal/plp': '/portal/student-growth'
};

export const getShortcutsStorageKey = (user) => (
    `gb:headerShortcuts:${user?.id || user?._id || user?.email || 'anonymous'}`
);

export const normalizeShortcutPaths = ({
    rawPaths,
    availablePaths,
    maxShortcuts,
    fallbackPaths = []
}) => {
    if (!Array.isArray(rawPaths)) {
        return fallbackPaths.slice(0, maxShortcuts);
    }

    const normalized = [];
    const seen = new Set();
    for (const value of rawPaths) {
        const savedPath = String(value || '').trim();
        const path = availablePaths.has(savedPath) ? savedPath : MOVED_PATHS[savedPath] || savedPath;
        if (!path || seen.has(path) || !availablePaths.has(path)) continue;
        seen.add(path);
        normalized.push(path);
        if (normalized.length >= maxShortcuts) break;
    }

    return normalized.length > 0
        ? normalized
        : fallbackPaths.slice(0, maxShortcuts);
};

export const resolveCurrentShortcutPath = (pathname, availableShortcuts) => {
    const matches = availableShortcuts.filter((item) => (
        pathname === item.path || pathname.startsWith(`${item.path}/`)
    ));
    if (matches.length === 0) return null;

    matches.sort((left, right) => right.path.length - left.path.length);
    return matches[0].path;
};
