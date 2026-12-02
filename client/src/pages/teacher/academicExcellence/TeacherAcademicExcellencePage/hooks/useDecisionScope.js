import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import api from '../../../../../config/api';
import teacherService from '../../../../../services/teacherService';
import { selectUser } from '../../../../../store/slices/authSlice';

const pairKey = (classId, subjectId) => `${classId}:${subjectId}`;

const idOf = (value) => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return String(value._id || value.id || '');
};

const dedupePairs = (pairs = []) => {
  const seen = new Set();
  return pairs.filter((pair) => {
    const key = pairKey(pair.classId, pair.subjectId);
    if (!pair.classId || !pair.subjectId || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * Class + subject pairs the signed-in staff member can open Academic
 * Excellence for: a teacher's own assignments, or a wide view for admins.
 * The backend still authorizes every results request.
 */
const useDecisionScope = ({ initialClassId = '', initialSubjectId = '' } = {}) => {
  const user = useSelector(selectUser);
  const [pairs, setPairs] = useState(null);
  const [error, setError] = useState(false);
  const [pickedClassId, setPickedClassId] = useState(initialClassId);
  const [pickedSubjectId, setPickedSubjectId] = useState(initialSubjectId);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        let nextPairs = [];
        if (user?.role === 'teacher') {
          const response = await teacherService.getMyClasses();
          const rows = response?.data?.classes || response?.classes || [];
          nextPairs = rows.map((row) => ({
            classId: idOf(row?.class),
            className: row?.class?.name || '',
            subjectId: idOf(row?.subject),
            subjectName: row?.subject?.name || ''
          }));
        } else {
          const response = await api.get('/classes', { params: { limit: 100 } });
          const rows = response?.data?.data?.classes || [];
          nextPairs = rows.flatMap((cls) => (
            Array.isArray(cls?.subjects)
              ? cls.subjects.map((entry) => ({
                classId: idOf(cls),
                className: cls?.name || '',
                subjectId: idOf(entry?.subject),
                subjectName: entry?.subject?.name || ''
              }))
              : []
          ));
        }
        if (cancelled) return;
        setPairs(dedupePairs(nextPairs));
        setError(false);
      } catch {
        if (cancelled) return;
        setPairs([]);
        setError(true);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [user?.role]);

  const classOptions = useMemo(() => {
    const byId = new Map();
    for (const pair of pairs || []) {
      if (!byId.has(pair.classId)) {
        byId.set(pair.classId, { id: pair.classId, name: pair.className || pair.classId });
      }
    }
    return [...byId.values()];
  }, [pairs]);

  // A pick stays only while the pair still exists; otherwise the first class
  // and its first subject are used, without extra state writes.
  const selectedClassId = useMemo(() => {
    if (!pairs) return pickedClassId;
    if (pairs.some((pair) => pair.classId === pickedClassId)) return pickedClassId;
    return pairs[0]?.classId || '';
  }, [pairs, pickedClassId]);

  const subjectOptions = useMemo(() => {
    const byId = new Map();
    for (const pair of pairs || []) {
      if (pair.classId !== selectedClassId) continue;
      if (!byId.has(pair.subjectId)) {
        byId.set(pair.subjectId, { id: pair.subjectId, name: pair.subjectName || pair.subjectId });
      }
    }
    return [...byId.values()];
  }, [pairs, selectedClassId]);

  const selectedSubjectId = useMemo(() => {
    if (!pairs) return pickedSubjectId;
    if (pairs.some((pair) => pair.classId === selectedClassId && pair.subjectId === pickedSubjectId)) {
      return pickedSubjectId;
    }
    return pairs.find((pair) => pair.classId === selectedClassId)?.subjectId || '';
  }, [pairs, selectedClassId, pickedSubjectId]);

  const selectClass = useCallback((classId) => {
    setPickedClassId(classId);
    const first = (pairs || []).find((pair) => pair.classId === classId);
    setPickedSubjectId(first?.subjectId || '');
  }, [pairs]);

  const setSelectedSubjectId = useCallback((subjectId) => setPickedSubjectId(subjectId), []);

  const classLabel = classOptions.find((option) => option.id === selectedClassId)?.name || '';
  const subjectLabel = subjectOptions.find((option) => option.id === selectedSubjectId)?.name || '';

  return {
    loading: pairs === null,
    error,
    classOptions,
    subjectOptions,
    selectedClassId,
    selectedSubjectId,
    selectClass,
    setSelectedSubjectId,
    classLabel,
    subjectLabel
  };
};

export default useDecisionScope;
