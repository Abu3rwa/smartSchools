import { useCallback, useEffect, useState } from 'react';
import { extraWork, studentSkills, studentWork } from '../services/studentWorkService';

const EMPTY = [];

/** One kept list. Shows what is in memory at once and reloads it when it is old. */
const useKeptList = (loader, key, enabled = true) => {
  const [state, setState] = useState({ key: null, entry: null, error: false, loading: true });
  const [request, setRequest] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    loader
      .load(key, { force: request > 0 })
      .then((entry) => {
        if (!cancelled) setState({ key, entry, error: false, loading: false });
      })
      .catch(() => {
        if (!cancelled) setState({ key, entry: null, error: true, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [loader, key, enabled, request]);

  const reload = useCallback(() => {
    setState((current) => ({ ...current, loading: true }));
    setRequest((count) => count + 1);
  }, []);

  const current = state.key === key ? state : { entry: null, error: false, loading: true };
  // A failed reload is not an empty list: the last good one stays on screen.
  const data = (current.entry || loader.peek(key))?.data || null;
  return { data, loading: enabled && current.loading, error: enabled && current.error, reload };
};

/** The student's work for one school year. */
const useStudentWork = (academicYear) => {
  const { data, ...rest } = useKeptList(studentWork, academicYear);
  return {
    items: data?.items || EMPTY,
    categories: data?.categories || EMPTY,
    sourceErrors: data?.sourceErrors || EMPTY,
    hasList: Boolean(data),
    ...rest,
  };
};

/** Rows from another part of the portal; nothing is asked for until enabled. */
export const useExtraWork = (kind, enabled) => {
  const { data, ...rest } = useKeptList(extraWork, kind, enabled);
  return { rows: enabled ? data || EMPTY : EMPTY, ...rest };
};

/** Skill levels of the picked subject; the first answer also names the subjects. */
export const useStudentSkills = (pickedId, enabled = true) => {
  const first = useKeptList(studentSkills, '', enabled);
  const isOther = Boolean(pickedId) && pickedId !== first.data?.subjectId;
  const other = useKeptList(studentSkills, pickedId, isOther);
  const { data, loading, error, reload } = isOther ? other : first;
  return {
    subjects: first.data?.subjects || EMPTY,
    subjectId: isOther ? pickedId : first.data?.subjectId,
    skills: data?.skills || EMPTY,
    levelCount: data?.levelCount || 4,
    hasData: Boolean(data),
    loading,
    error,
    reload,
  };
};

export default useStudentWork;
