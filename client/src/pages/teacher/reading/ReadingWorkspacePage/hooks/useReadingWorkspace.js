import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  fetchTexts,
  fetchTeacherAssignments,
  removeAssignment as removeAssignmentThunk,
  selectReadingTexts,
  selectReadingAssignments,
  selectReadingAssignmentsStatus,
  selectReadingError,
} from '../../../../../store/slices/readingSlice.js';
import { selectClasses } from '../../../../../store/slices/classSlice.js';
import { selectUser, selectIsAdmin } from '../../../../../store/slices/authSlice.js';
import { selectCurrentAcademicYear } from '../../../../../store/slices/uiSlice.js';
import readingService from '../../../../../services/readingService.js';

const EMPTY = [];
const STALE_MS = 60000;

/** Lists, per-assignment results cache and the query string of the Reading page. */
export function useReadingWorkspace() {
  const dispatch = useDispatch();
  const [params, setParams] = useSearchParams();
  const texts = useSelector(selectReadingTexts) || EMPTY;
  const assignments = useSelector(selectReadingAssignments) || EMPTY;
  const assignmentsStatus = useSelector(selectReadingAssignmentsStatus);
  const classes = useSelector(selectClasses);
  const error = useSelector(selectReadingError);
  const academicYear = useSelector(selectCurrentAcademicYear);
  const user = useSelector(selectUser);
  const isAdmin = useSelector(selectIsAdmin);
  const [initial, setInitial] = useState({ done: false, year: undefined, textsFailed: false });

  const refreshTexts = useCallback(async () => {
    const result = await dispatch(fetchTexts());
    const failed = result.meta.requestStatus === 'rejected';
    setInitial((current) => ({ ...current, textsFailed: failed }));
  }, [dispatch]);

  const refreshAssignments = useCallback(
    () => dispatch(fetchTeacherAssignments({ academicYear })),
    [dispatch, academicYear],
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      dispatch(fetchTexts()),
      dispatch(fetchTeacherAssignments({ academicYear })),
    ]).then(([textsResult]) => {
      if (!active) return;
      setInitial({
        done: true,
        year: academicYear,
        textsFailed: textsResult.meta.requestStatus === 'rejected',
      });
    });
    return () => { active = false; };
  }, [dispatch, academicYear]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const write = useCallback((changes, { replace = false } = {}) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace });
  }, [setParams]);

  // Results are kept by assignment id, so a slow reply can never fill another panel.
  const [results, setResults] = useState({});
  const fetchedAt = useRef(new Map());
  const inFlight = useRef(new Set());

  const loadResults = useCallback((id) => {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    readingService.getAssignmentResults(id)
      .then((response) => {
        fetchedAt.current.set(id, Date.now());
        setResults((current) => ({ ...current, [id]: { data: response.data?.data } }));
      })
      .catch((requestError) => {
        const message = requestError.response?.data?.message || '';
        setResults((current) => ({
          ...current,
          [id]: { data: current[id]?.data, failed: true, message },
        }));
      })
      .finally(() => inFlight.current.delete(id));
  }, []);

  const ensureResults = useCallback((id) => {
    const at = fetchedAt.current.get(id);
    if (!at || Date.now() - at > STALE_MS) loadResults(id);
  }, [loadResults]);

  const removeAssignment = async (id) => {
    const result = await dispatch(removeAssignmentThunk(id));
    if (result.meta.requestStatus !== 'fulfilled') return false;
    fetchedAt.current.delete(id);
    loadResults(id);
    return true;
  };

  const updatePublish = async (id, isPublished) => {
    try {
      await readingService.updateAssignmentPublish(id, { isPublished, publishAt: null });
      await refreshAssignments();
      return { ok: true };
    } catch (requestError) {
      return { ok: false, message: requestError.response?.data?.message || '' };
    }
  };

  const updateEvidenceUse = async (id, evidenceUse) => {
    try {
      await readingService.updateAssignmentEvidenceUse(id, evidenceUse);
      await refreshAssignments();
      return { ok: true };
    } catch (requestError) {
      return { ok: false, message: requestError.response?.data?.message || '' };
    }
  };

  const loading = !initial.done || initial.year !== academicYear;

  return {
    texts,
    assignments,
    classes,
    academicYear,
    user,
    loading,
    textsFailed: !loading && initial.textsFailed,
    assignmentsFailed: assignmentsStatus === 'failed',
    params,
    write,
    results,
    ensureResults,
    loadResults,
    refreshTexts,
    refreshAssignments,
    removeAssignment,
    updatePublish,
    updateEvidenceUse,
    canManage: (text) => user?.role === 'admin'
      || String(text?.createdBy?._id || text?.createdBy || '') === String(user?._id || ''),
    canRemoveAssignment: (assignment) => isAdmin
      || String(assignment?.assignedBy?._id || '') === String(user?._id || ''),
  };
}
