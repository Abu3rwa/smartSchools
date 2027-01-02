import { useCallback, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import useClassCache from './useClassCache';

/**
 * Report levels on all standards of one class, for the "Class level" card only.
 * An empty `period` asks for the school's default. The last numbers stay on
 * screen while others load; a new `version` reads them again after a change.
 */
const useClassLevels = ({ academicYear, classId, period, version }) => {
    const load = useCallback(
        ({ classId: asked, refresh }) => curriculumLoopService.getTeacherClassLevels({
            academicYear, period, classId: asked || 'default', refresh
        }),
        [academicYear, period]
    );
    const { data, error, loading, retry } = useClassCache({
        scope: [academicYear, period].join('|'), classId, version, load
    });
    // Another period of the same year keeps the old rings until its own arrive.
    const [last, setLast] = useState({ academicYear, classId, data: null });
    if (data && last.data !== data) setLast({ academicYear, classId, data });
    const kept = last.academicYear === academicYear && last.classId === classId ? last.data : null;
    const shown = data || (error ? null : kept);

    return {
        classes: shown?.classes || null,
        period: shown?.period || period,
        loading,
        error,
        retry
    };
};

export default useClassLevels;
