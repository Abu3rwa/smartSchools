import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const NOT_LOADED = { year: null, classes: null, error: false };

/**
 * Academic Excellence results for all of the teacher's classes. `reload` keeps
 * the current cards on screen while fresh numbers load.
 */
const useTeacherSummary = (academicYear) => {
    const [state, setState] = useState(NOT_LOADED);
    const [reloadToken, setReloadToken] = useState(0);

    useEffect(() => {
        let cancelled = false;

        curriculumLoopService
            .getTeacherSummary({ academicYear, refresh: reloadToken > 0 })
            .then((summary) => {
                if (!cancelled) setState({ year: academicYear, classes: summary.classes, error: false });
            })
            .catch(() => {
                if (!cancelled) setState({ year: academicYear, classes: null, error: true });
            });

        return () => {
            cancelled = true;
        };
    }, [academicYear, reloadToken]);

    const reload = useCallback(() => {
        setState((current) => (current.error ? NOT_LOADED : current));
        setReloadToken((token) => token + 1);
    }, []);
    const isCurrent = state.year === academicYear;

    return {
        classes: isCurrent ? state.classes : null,
        error: isCurrent && state.error,
        loading: !isCurrent,
        version: reloadToken,
        reload
    };
};

export default useTeacherSummary;
