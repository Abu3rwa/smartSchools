import { useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const NOT_LOADED = { academicYear: null, classes: null, period: '', error: false };

/**
 * Report levels on all standards, for the "Class level" card only. An empty
 * `period` asks for the school's default. The last numbers stay on screen
 * while others load; a new `version` reads them again after a change.
 */
const useClassLevels = ({ academicYear, period, version }) => {
    const [state, setState] = useState(NOT_LOADED);
    const [retries, setRetries] = useState(0);
    const requestKey = [academicYear, period, version, retries].join('|');

    useEffect(() => {
        let cancelled = false;
        curriculumLoopService
            .getTeacherClassLevels({ academicYear, period, refresh: version + retries > 0 })
            .then((data) => {
                if (!cancelled) setState({ academicYear, requestKey, classes: data.classes, period: data.period, error: false });
            })
            .catch(() => {
                if (!cancelled) setState({ academicYear, requestKey, classes: null, period, error: true });
            });
        return () => {
            cancelled = true;
        };
    }, [academicYear, period, version, retries, requestKey]);

    const isCurrentYear = state.academicYear === academicYear;
    return {
        classes: isCurrentYear ? state.classes : null,
        period: isCurrentYear ? state.period : '',
        loading: state.requestKey !== requestKey,
        error: state.requestKey === requestKey && state.error,
        retry: () => setRetries((count) => count + 1)
    };
};

export default useClassLevels;
