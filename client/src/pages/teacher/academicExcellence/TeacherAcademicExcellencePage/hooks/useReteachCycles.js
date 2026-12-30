import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import { recordResponse } from '../utils/recordResponse';

/**
 * Reteach cycles of the class and subject, from every unit. Starting an action reuses an open
 * cycle for the same standard and student set, and opens a new one otherwise,
 * so repeat clicks and multiple actions share one before/after record.
 *
 * The first list arrives with the results (`loaded`). It is asked for
 * here when it did not, and after every change.
 */
const useReteachCycles = ({ classId, subjectId, academicYear, loaded = null, loadedUsage, loading = false }) => {
  const scopeReady = Boolean(classId && subjectId);
  const scopeKey = scopeReady ? [classId, subjectId, academicYear || ''].join(':') : '';

  const [cycles, setCycles] = useState([]);
  const [recheckUsage, setRecheckUsage] = useState([]);
  const [cyclesError, setCyclesError] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);
  const [creatingStandardId, setCreatingStandardId] = useState('');

  useEffect(() => {
    if (!scopeReady) {
      setCycles([]);
      setCyclesError('');
      return undefined;
    }
    if (refreshToken === 0 && loading) return undefined;
    if (refreshToken === 0 && loaded) {
      setCycles(loaded);
      setRecheckUsage(loadedUsage || []);
      setCyclesError('');
      return undefined;
    }
    let cancelled = false;

    curriculumLoopService
      .listReteachCycles({ classId, subjectId, academicYear })
      .then((data) => {
        if (cancelled) return;
        setCycles(Array.isArray(data?.cycles) ? data.cycles : []);
        setRecheckUsage(data?.recheckUsage || []);
        setCyclesError('');
      })
      .catch((error) => {
        if (cancelled) return;
        setCycles(null);
        setCyclesError(error?.response?.data?.message || 'loadFailed');
      });

    return () => {
      cancelled = true;
    };
  }, [scopeKey, refreshToken, scopeReady, classId, subjectId, academicYear, loaded, loadedUsage, loading]);

  const refresh = useCallback(() => setRefreshToken((token) => token + 1), []);

  const ensureCycle = useCallback(async ({ standard, ...response }) => {
    setCreatingStandardId(String(standard.id));
    try {
      const { cycle: saved, created } = await recordResponse({
        service: curriculumLoopService, cycles, classId, subjectId, academicYear, standard, ...response
      });
      setCycles((previous) => {
        const list = Array.isArray(previous) ? previous : [];
        if (!created) return list.map((cycle) => (cycle.id === saved.id ? saved : cycle));
        const superseded = list.map((cycle) => (
          cycle.status === 'open'
          && String(cycle.standardId) === String(standard.id)
          && cycle.id !== saved.id
            ? { ...cycle, status: 'closed' }
            : cycle
        ));
        return [saved, ...superseded];
      });
      return saved;
    } finally {
      setCreatingStandardId('');
    }
  }, [classId, subjectId, academicYear, cycles]);

  const undoCycle = useCallback(async ({ cycleId }) => {
    const updated = await curriculumLoopService.undoReteachCycle({ cycleId });
    setCycles((previous) => (Array.isArray(previous)
      ? previous.map((cycle) => (cycle.id === cycleId ? { ...cycle, ...(updated || {}) } : cycle))
      : previous));
    return updated;
  }, []);

  return {
    cycles,
    recheckUsage,
    cyclesError,
    creatingStandardId,
    ensureCycle,
    undoCycle,
    refresh
  };
};

export default useReteachCycles;
