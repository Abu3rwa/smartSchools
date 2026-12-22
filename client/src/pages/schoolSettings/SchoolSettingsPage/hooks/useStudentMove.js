import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../../config/api';

const ALL_SCOPE = 'all';
const errorText = (error, fallback) => error.response?.data?.message || fallback;

/**
 * Moving students into the new year: choose who, preview, run, undo. Any change
 * to the years or the choice drops the preview, so only what was just previewed
 * can be run.
 */
const useStudentMove = ({ fromYear, toYear, t }) => {
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [scope, setScope] = useState(ALL_SCOPE);
  const [grade, setGrade] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [latestRun, setLatestRun] = useState(null);
  const [undoResult, setUndoResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    setPreview(null);
  }, [fromYear, toYear, scope, grade, selectedIds]);

  useEffect(() => {
    if (!fromYear) {
      setStudents([]);
      return undefined;
    }
    let cancelled = false;
    setStudentsLoading(true);
    api.get('/students', { params: { academicYear: fromYear, status: 'active', limit: ALL_SCOPE } })
      .then((response) => {
        if (cancelled) return;
        // A past year also lists students who already moved on; only those still in it can move.
        setStudents((response.data?.data?.students || []).filter((student) => student.academicYear === fromYear));
        setSelectedIds([]);
      })
      .catch((error) => {
        if (cancelled) return;
        setStudents([]);
        toast.error(errorText(error, t('schoolSettings:toast.loadStudentsToMoveFailed')));
      })
      .finally(() => {
        if (!cancelled) setStudentsLoading(false);
      });
    return () => { cancelled = true; };
  }, [fromYear, t, version]);

  useEffect(() => {
    let cancelled = false;
    api.get('/schools/me/rollover/latest-run')
      .then((response) => { if (!cancelled) setLatestRun(response.data?.data || null); })
      .catch((error) => { if (!cancelled) toast.error(errorText(error, t('schoolSettings:toast.loadLastMoveFailed'))); });
    return () => { cancelled = true; };
  }, [t, version]);

  const payload = useMemo(() => ({
    fromAcademicYear: fromYear,
    toAcademicYear: toYear,
    options: {
      scope,
      ...(scope === 'grade' ? { sourceGrade: Number(grade) } : {}),
      ...(scope === 'selected' ? { studentIds: selectedIds } : {})
    }
  }), [fromYear, grade, scope, selectedIds, toYear]);
  const ready = Boolean(fromYear && toYear)
    && (scope !== 'grade' || Boolean(grade))
    && (scope !== 'selected' || selectedIds.length > 0);

  const attempt = useCallback(async (name, request, failedText) => {
    setBusy(name);
    try {
      return (await request()).data.data;
    } catch (error) {
      toast.error(errorText(error, failedText));
      return null;
    } finally {
      setBusy('');
    }
  }, []);

  const loadPreview = useCallback(async () => {
    setResult(null);
    setUndoResult(null);
    setPreview(await attempt(
      'preview',
      () => api.post('/schools/me/rollover/promote-students', payload, { params: { dryRun: 'true' } }),
      t('schoolSettings:toast.previewFailed')
    ));
  }, [attempt, payload, t]);

  const move = useCallback(async () => {
    const data = await attempt(
      'move',
      () => api.post('/schools/me/rollover/promote-students', payload),
      t('schoolSettings:toast.promoteFailed')
    );
    // A move that failed partway still changed some students, so always reload.
    setPreview(null);
    setResult(data);
    setVersion((value) => value + 1);
  }, [attempt, payload, t]);

  const undo = useCallback(async () => {
    const data = await attempt(
      'undo',
      () => api.post(`/schools/me/rollover/runs/${latestRun.id}/undo`),
      t('schoolSettings:toast.undoFailed')
    );
    setResult(null);
    setUndoResult(data);
    setVersion((value) => value + 1);
  }, [attempt, latestRun, t]);

  return {
    students, studentsLoading, scope, setScope, grade, setGrade, selectedIds, setSelectedIds,
    preview, result, latestRun, undoResult, busy, ready, loadPreview, move, undo
  };
};

export default useStudentMove;
