import { PERIOD_KEYS } from '../../utils/schoolPeriods.js';
import { createTtlCache } from '../../utils/ttlCache.js';

const ownerKey = (req) => `${req.schoolId}:${req.user._id}`;

/** One recent dashboard summary per teacher, for the academic year they last opened. */
export const createTeacherSummaryCache = ({
    store = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 500 })
} = {}) => ({
    read: (req, academicYear) => {
        const summary = store.get(ownerKey(req));
        return summary?.academicYear === academicYear ? summary : null;
    },
    write: (req, summary) => store.set(ownerKey(req), summary),
    clear: (req) => store.remove(ownerKey(req))
});

export const teacherSummaryCache = createTeacherSummaryCache();

const levelsKey = (req, period) => `${ownerKey(req)}:${period || ''}`;

/** The same for the "Class level" card, one entry for each period the teacher looks at. */
export const createClassLevelsCache = ({
    store = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 500 })
} = {}) => ({
    read: (req, academicYear, period) => {
        const summary = store.get(levelsKey(req, period));
        return summary?.academicYear === academicYear ? summary : null;
    },
    write: (req, summary, period) => store.set(levelsKey(req, period), summary),
    clear: (req) => ['', ...PERIOD_KEYS].forEach((period) => store.remove(levelsKey(req, period)))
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
