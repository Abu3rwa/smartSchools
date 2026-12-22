import { useCallback, useEffect, useState } from 'react';
import teacherService from '../../../../../services/teacherService';

/** Workload and grade averages. Loads on its own, so nothing else on the page waits for it. */
const useTeachingAnalytics = () => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [reloadToken, setReloadToken] = useState(0);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            setLoading(true);
            setError(null);
            try {
                const response = await teacherService.getMyDashboardAnalytics();
                const body = response?.data || response;
                if (cancelled) return;
                setData(body?.data || body || null);
            } catch (loadError) {
                if (cancelled) return;
                setError(loadError?.message || 'Failed to load analytics');
            }
            setLoading(false);
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [reloadToken]);

    const reload = useCallback(() => setReloadToken((token) => token + 1), []);

    return { data, loading, error, reload };
};

export default useTeachingAnalytics;
