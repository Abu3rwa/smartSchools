import { useCallback, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { listClassFilters } from '../utils/improvementModel';
import useClassCache from './useClassCache';

/**
 * Academic Excellence results for one of the teacher's classes. `reload` keeps
 * the current cards on screen while fresh numbers load.
 */
const useTeacherSummary = (academicYear, classId) => {
    const [reloadToken, setReloadToken] = useState(0);
    const load = useCallback(
        ({ classId: asked, refresh }) => curriculumLoopService.getTeacherSummary({
            academicYear, classId: asked || 'default', refresh
        }),
        [academicYear]
    );
    const { data, known, error, retry } = useClassCache({
        scope: String(academicYear), classId, version: reloadToken, load
    });

    const reload = useCallback(() => {
        setReloadToken((token) => token + 1);
        retry();
    }, [retry]);

    return {
        classes: data?.classes || null,
        classOptions: known ? known.classOptions || listClassFilters(known.classes) : null,
        // The class the cards show: the one asked for, or the server's choice.
        classId: data?.classId || classId || '',
        error,
        loading: !data && !error,
        version: reloadToken,
        reload
    };
};

export default useTeacherSummary;
