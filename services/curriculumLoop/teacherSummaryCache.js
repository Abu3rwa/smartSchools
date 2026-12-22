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

/** After a teacher changes anything in Academic Excellence, their next summary is a fresh one. */
export const clearTeacherSummaryAfterWrite = (req, res, next) => {
    if (req.method !== 'GET') {
        res.on('finish', () => {
            if (res.statusCode < 400) teacherSummaryCache.clear(req);
        });
    }
    next();
};
