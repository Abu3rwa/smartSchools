import { useCallback, useEffect, useState } from 'react';
import curriculumLoopService from '../../../../../services/curriculumLoopService';

const sortIdsKey = (ids = []) => [...ids].map(String).sort().join(',');

const dateOnly = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

/**
 * Reteach cycles for the unit on screen. Starting an action reuses an open
 * cycle for the same standard and student set, and opens a new one otherwise,
 * so repeat clicks and multiple actions share one before/after record.
 *
 * The first list arrives with the unit's results (`loaded`). It is asked for
 * here when it did not, and after every change.
 */
const useReteachCycles = ({ classId, subjectId, academicYear, unitKey, loaded = null, loading = false }) => {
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
    if (refreshToken === 0 && loading) return undefined;
    if (refreshToken === 0 && loaded) {
      setCycles(loaded);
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
  }, [scopeKey, refreshToken, scopeReady, classId, subjectId, academicYear, unitKey, loaded, loading]);

  const refresh = useCallback(() => setRefreshToken((token) => token + 1), []);

  const ensureCycle = useCallback(async ({ standard, summary, decision, studentIds, note, followUpDate }) => {
    const targetIds = Array.isArray(studentIds)
      ? studentIds
      : (summary?.notYetStudentIds || []);
    const targetKey = sortIdsKey(targetIds);
    const targetDecision = decision
      || (summary?.decision && summary.decision !== 'none' ? summary.decision : null);
    const trimmedNote = String(note || '').trim();
    const targetFollowUp = dateOnly(followUpDate);

    const existing = (Array.isArray(cycles) ? cycles : []).find((cycle) => (
      String(cycle.standardId) === String(standard.id)
      && cycle.status === 'open'
      && String(cycle.decision) === String(targetDecision)
      && sortIdsKey(cycle.studentIds) === targetKey
    ));
    if (existing) {
      // A note or follow-up date typed on an existing round is saved onto that
      // round instead of silently dropping out of the decision record.
      const noteChanged = trimmedNote !== String(existing.decisionNote || '');
      const dateChanged = targetFollowUp !== dateOnly(existing.followUpDate);
      if (noteChanged || dateChanged) {
        // A failure here must surface to the caller, never report the round as
        // saved with the note silently dropped.
        const updated = await curriculumLoopService.updateReteachCycle({
          cycleId: existing.id,
          note: trimmedNote,
          followUpDate: targetFollowUp || null
        });
        const merged = {
          ...existing,
          ...(updated || {}),
          decisionNote: updated?.decisionNote ?? trimmedNote,
          followUpDate: updated?.followUpDate ?? (targetFollowUp || null)
        };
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
          followUpDate: targetFollowUp || undefined,
          studentIds: targetIds
        }
      });
      setCycles((previous) => {
        const list = Array.isArray(previous) ? previous : [];
        const superseded = list.map((cycle) => (
          cycle.status === 'open'
          && String(cycle.standardId) === String(standard.id)
          && cycle.id !== created.id
            ? { ...cycle, status: 'closed' }
            : cycle
        ));
        return [created, ...superseded];
      });
      return created;
    } finally {
      setCreatingStandardId('');
    }
  }, [classId, subjectId, academicYear, unitKey, cycles]);

  const undoCycle = useCallback(async ({ cycleId }) => {
    const updated = await curriculumLoopService.undoReteachCycle({ cycleId });
    setCycles((previous) => (Array.isArray(previous)
      ? previous.map((cycle) => (cycle.id === cycleId ? { ...cycle, ...(updated || {}) } : cycle))
      : previous));
    return updated;
  }, []);

  return {
    cycles,
    cyclesError,
    creatingStandardId,
    ensureCycle,
    undoCycle,
    refresh
  };
};

export default useReteachCycles;
