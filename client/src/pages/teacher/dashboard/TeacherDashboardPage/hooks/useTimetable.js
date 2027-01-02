import { useCallback, useEffect, useMemo, useState } from 'react';
import timetableService from '../../../../../services/timetableService';
import { buildTodaySchedule, buildWeekSchedule } from '../utils/teacherDashboardPresentation';

const EMPTY_TIMETABLE = { periods: [], assignments: [] };

// The weekly timetable changes rarely, so the last one is shown at once while
// the new one loads. This is what lets the dashboard pick the next class early.
const storageKey = (userId) => `dashboard.timetable:${userId}`;

const readSaved = (userId) => {
    try {
        const saved = JSON.parse(window.localStorage.getItem(storageKey(userId)));
        return Array.isArray(saved?.periods) && Array.isArray(saved?.assignments) ? saved : null;
    } catch {
        return null;
    }
};

const useTimetable = (userId) => {
    const [saved] = useState(() => (userId ? readSaved(userId) : null));
    const [timetable, setTimetable] = useState(saved || EMPTY_TIMETABLE);
    const [loading, setLoading] = useState(!saved);
    const [error, setError] = useState(null);
    const [reloadToken, setReloadToken] = useState(0);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            // A saved timetable stays on screen; only an empty card shows loading.
            if (!saved || reloadToken > 0) setLoading(true);
            setError(null);
            try {
                const response = await timetableService.getMyTimetable();
                const body = response?.data || response;
                const payload = body?.data || body;
                if (cancelled) return;
                const fresh = { periods: payload.periods || [], assignments: payload.assignments || [] };
                setTimetable(fresh);
                if (userId) {
                    try {
                        window.localStorage.setItem(storageKey(userId), JSON.stringify(fresh));
                    } catch {
                        // Storage can be full or blocked; the next visit just loads again.
                    }
                }
            } catch (loadError) {
                if (cancelled) return;
                if (!saved) setError(loadError?.message || 'Failed to load timetable');
            }
            setLoading(false);
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [reloadToken, userId, saved]);

    const reload = useCallback(() => setReloadToken((token) => token + 1), []);
    const todaySchedule = useMemo(() => buildTodaySchedule(timetable), [timetable]);
    const weekSchedule = useMemo(() => buildWeekSchedule(timetable), [timetable]);

    return { loading, error, todaySchedule, weekSchedule, reload };
};

export default useTimetable;
