import { createTtlCache } from '../../utils/ttlCache.js';

const ownerKey = (req) => `${req.schoolId}:${req.user._id}`;

/**
 * Recent dashboard summaries per teacher, one for each class they opened.
 * `classKey` is the class that was asked for ('' for all of them).
 */
export const createTeacherSummaryCache = ({
    store = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 500 })
} = {}) => ({
    read: (req, academicYear, classKey = '') => {
        const summary = store.get(`${ownerKey(req)}:${classKey}`);
        return summary?.academicYear === academicYear ? summary : null;
    },
    write: (req, summary, classKey = '') => store.set(`${ownerKey(req)}:${classKey}`, summary),
    clear: (req) => store.removeByPrefix(`${ownerKey(req)}:`)
});

export const teacherSummaryCache = createTeacherSummaryCache();

const levelsKey = (req, period, classKey) => `${ownerKey(req)}:${period || ''}:${classKey}`;

/** The same for the "Class level" card, one entry for each period and class the teacher looks at. */
export const createClassLevelsCache = ({
    store = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 500 })
} = {}) => ({
    read: (req, academicYear, period, classKey = '') => {
        const summary = store.get(levelsKey(req, period, classKey));
        return summary?.academicYear === academicYear ? summary : null;
    },
    write: (req, summary, period, classKey = '') => store.set(levelsKey(req, period, classKey), summary),
    clear: (req) => store.removeByPrefix(`${ownerKey(req)}:`)
});

export const classLevelsCache = createClassLevelsCache();

/** After a teacher changes anything in Academic Excellence, their next summary is a fresh one. */
export const clearTeacherSummaryAfterWrite = (req, res, next) => {
    if (req.method !== 'GET') {
        res.on('finish', () => {
            if (res.statusCode >= 400) return;
            teacherSummaryCache.clear(req);
            classLevelsCache.clear(req);
        });
    }
    next();
};
