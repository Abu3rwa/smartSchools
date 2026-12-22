import { useCallback, useEffect, useMemo, useState } from 'react';
import timetableService from '../../../../../services/timetableService';
import { buildTodaySchedule, buildWeekSchedule } from '../utils/teacherDashboardPresentation';

const EMPTY_TIMETABLE = { periods: [], assignments: [] };

const useTimetable = () => {
    const [timetable, setTimetable] = useState(EMPTY_TIMETABLE);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [reloadToken, setReloadToken] = useState(0);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            setLoading(true);
            setError(null);
            try {
                const response = await timetableService.getMyTimetable();
                const body = response?.data || response;
                const payload = body?.data || body;
                if (cancelled) return;
                setTimetable({ periods: payload.periods || [], assignments: payload.assignments || [] });
            } catch (loadError) {
                if (cancelled) return;
                setError(loadError?.message || 'Failed to load timetable');
            }
            setLoading(false);
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [reloadToken]);

    const reload = useCallback(() => setReloadToken((token) => token + 1), []);
    const todaySchedule = useMemo(() => buildTodaySchedule(timetable), [timetable]);
    const weekSchedule = useMemo(() => buildWeekSchedule(timetable), [timetable]);

    return { loading, error, todaySchedule, weekSchedule, reload };
};

export default useTimetable;
