import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

/**
 * Answer history for one student × standard. Loading and empty are derived by
 * comparing the request key with the resolved key, so a fetch that fails is
 * reported as an error and never shown as "no answers yet".
 */
const useStandardHistory = ({
  classId,
  subjectId,
  academicYear,
  unitKey,
  studentId,
  standardId,
  period = ''
}) => {
  const ready = Boolean(classId && subjectId && studentId && standardId);
  const requestKey = ready
    ? [classId, subjectId, academicYear || '', unitKey || '', studentId, standardId, period].join(':')
    : '';

  const [state, setState] = useState({ key: '', entries: [], error: '' });
  const [refreshToken, setRefreshToken] = useState(0);
  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;

    curriculumLoopService
      .getStandardHistory({ classId, subjectId, academicYear, studentId, standardId, unitKey, period })
      .then((data) => {
        if (cancelled) return;
        setState({
          key: requestKey,
          entries: Array.isArray(data?.entries) ? data.entries : [],
          error: ''
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setState({
          key: requestKey,
          entries: [],
          error: err?.response?.data?.message || 'loadFailed'
        });
      });

    return () => {
      cancelled = true;
    };
  }, [ready, refreshToken, requestKey, classId, subjectId, academicYear, studentId, standardId, unitKey, period]);

  const resolved = ready && state.key === requestKey;
  return {
    entries: resolved ? state.entries : [],
    loading: ready && !resolved,
    error: resolved ? state.error : '',
    reload
  };
};

export default useStandardHistory;
