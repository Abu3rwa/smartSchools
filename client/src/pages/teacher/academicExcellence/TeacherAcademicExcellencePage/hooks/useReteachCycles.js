import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const sortIdsKey = (ids = []) => [...ids].map(String).sort().join(',');

/**
 * Reteach cycles for the unit on screen. Starting an action reuses an open
 * cycle for the same standard and student set, and opens a new one otherwise,
 * so repeat clicks and multiple actions share one before/after record.
 */
const useReteachCycles = ({ classId, subjectId, academicYear, unitKey }) => {
  const scopeReady = Boolean(classId && subjectId && unitKey);
  const scopeKey = scopeReady ? [classId, subjectId, academicYear || '', unitKey].join(':') : '';

  const [cycles, setCycles] = useState([]);
  const [cyclesError, setCyclesError] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);
  const [creatingStandardId, setCreatingStandardId] = useState('');

  useEffect(() => {
    if (!scopeReady) {
      setCycles([]);
      setCyclesError('');
      return undefined;
    }
    let cancelled = false;

    curriculumLoopService
      .listReteachCycles({ classId, subjectId, academicYear, unitKey })
      .then((data) => {
        if (cancelled) return;
        setCycles(Array.isArray(data?.cycles) ? data.cycles : []);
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
  }, [scopeKey, refreshToken, scopeReady, classId, subjectId, academicYear, unitKey]);

  const refresh = useCallback(() => setRefreshToken((token) => token + 1), []);

  const ensureCycle = useCallback(async ({ standard, summary, decision, studentIds, note }) => {
    const targetIds = Array.isArray(studentIds)
      ? studentIds
      : (summary?.notYetStudentIds || []);
    const targetKey = sortIdsKey(targetIds);
    const targetDecision = decision
      || (summary?.decision && summary.decision !== 'none' ? summary.decision : null);
    const trimmedNote = String(note || '').trim();

    const existing = (Array.isArray(cycles) ? cycles : []).find((cycle) => (
      String(cycle.standardId) === String(standard.id)
      && cycle.status === 'open'
      && String(cycle.decision) === String(targetDecision)
      && sortIdsKey(cycle.studentIds) === targetKey
    ));
    if (existing) {
      // A note typed on an existing round is saved onto that round instead of
      // silently dropping out of the decision record.
      if (trimmedNote && trimmedNote !== String(existing.decisionNote || '')) {
        // A failure here must surface to the caller, never report the round as
        // saved with the note silently dropped.
        const updated = await curriculumLoopService.updateReteachCycleNote({
          cycleId: existing.id,
          note: trimmedNote
        });
        const merged = { ...existing, decisionNote: updated?.decisionNote || trimmedNote };
        setCycles((previous) => (Array.isArray(previous)
          ? previous.map((cycle) => (cycle.id === existing.id ? merged : cycle))
          : previous));
        return merged;
      }
      return existing;
    }

    setCreatingStandardId(String(standard.id));
    try {
      const created = await curriculumLoopService.createReteachCycle({
        classId,
        subjectId,
        academicYear,
        payload: {
          unitKey,
          standardId: standard.id,
          decision: targetDecision || undefined,
          note: trimmedNote || undefined,
          studentIds: targetIds
        }
      });
      setCycles((previous) => [created, ...(Array.isArray(previous) ? previous : [])]);
      return created;
    } finally {
      setCreatingStandardId('');
    }
  }, [classId, subjectId, academicYear, unitKey, cycles]);

  return {
    cycles,
    cyclesError,
    creatingStandardId,
    ensureCycle,
    refresh
  };
};

export default useReteachCycles;
