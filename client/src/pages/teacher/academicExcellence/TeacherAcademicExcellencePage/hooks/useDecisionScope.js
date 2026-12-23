import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import api from '../../../../../config/api';
import teacherService from '../../../../../services/teacherService';
import { recallRecent, rememberRecent } from '../../../../../services/recentCurriculumResults';
import { selectUser } from '../../../../../store/slices/authSlice';
import { selectCurrentAcademicYear } from '../../../../../store/slices/uiSlice';
import { buildClassOptions, filterClassPairsByYear } from '../utils/classOptions';

const RECENT_CLASSES = 'classes';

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
  const currentAcademicYear = useSelector(selectCurrentAcademicYear);
  // Coming back to the page starts from the classes it had; the list is still read again.
  const [pairs, setPairs] = useState(() => recallRecent(user, RECENT_CLASSES));
  const [error, setError] = useState(false);
  // A teacher account without a teacher profile gets 404 from my-classes;
  // that is a setup gap to explain, not a failure to retry.
  const [profileMissing, setProfileMissing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pickedClassId, setPickedClassId] = useState(initialClassId);
  const [pickedSubjectId, setPickedSubjectId] = useState(initialSubjectId);

  // Editing the profile must not reload the class list.
  const signedIn = useRef(user);
  useEffect(() => {
    signedIn.current = user;
  }, [user]);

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
            academicYear: row?.class?.academicYear || '',
            subjectId: idOf(row?.subject),
            subjectName: row?.subject?.name || ''
          }));
        } else {
          const response = await api.get('/classes', { params: { limit: 'all' } });
          const rows = response?.data?.data?.classes || [];
          nextPairs = rows.flatMap((cls) => (
            Array.isArray(cls?.subjects)
              ? cls.subjects.map((entry) => ({
                classId: idOf(cls),
                className: cls?.name || '',
                academicYear: cls?.academicYear || '',
                subjectId: idOf(entry?.subject),
                subjectName: entry?.subject?.name || ''
              }))
              : []
          ));
        }
        if (cancelled) return;
        const loadedPairs = dedupePairs(nextPairs);
        setPairs(loadedPairs);
        rememberRecent(signedIn.current, RECENT_CLASSES, loadedPairs);
        setError(false);
        setProfileMissing(false);
      } catch (loadError) {
        if (cancelled) return;
        const missingProfile = user?.role === 'teacher' && loadError?.response?.status === 404;
        setPairs([]);
        setProfileMissing(missingProfile);
        setError(!missingProfile);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [user?.role, reloadKey]);

  // Show the loading state again while the retry runs.
  const retry = useCallback(() => {
    setPairs(null);
    setReloadKey((key) => key + 1);
  }, []);

  const visiblePairs = useMemo(
    () => filterClassPairsByYear(pairs || [], currentAcademicYear),
    [pairs, currentAcademicYear]
  );

  const classOptions = useMemo(() => buildClassOptions(visiblePairs), [visiblePairs]);

  // A pick stays only while the pair still exists; otherwise the first class
  // and its first subject are used, without extra state writes.
  const selectedClassId = useMemo(() => {
    if (!pairs) return pickedClassId;
    if (visiblePairs.some((pair) => pair.classId === pickedClassId)) return pickedClassId;
    return visiblePairs[0]?.classId || '';
  }, [pairs, visiblePairs, pickedClassId]);

  const subjectOptions = useMemo(() => {
    const byId = new Map();
    for (const pair of visiblePairs) {
      if (pair.classId !== selectedClassId) continue;
      if (!byId.has(pair.subjectId)) {
        byId.set(pair.subjectId, { id: pair.subjectId, name: pair.subjectName || pair.subjectId });
      }
    }
    return [...byId.values()];
  }, [visiblePairs, selectedClassId]);

  const selectedSubjectId = useMemo(() => {
    if (!pairs) return pickedSubjectId;
    if (visiblePairs.some((pair) => pair.classId === selectedClassId && pair.subjectId === pickedSubjectId)) {
      return pickedSubjectId;
    }
    return visiblePairs.find((pair) => pair.classId === selectedClassId)?.subjectId || '';
  }, [pairs, visiblePairs, selectedClassId, pickedSubjectId]);

  const selectClass = useCallback((classId) => {
    setPickedClassId(classId);
    const first = visiblePairs.find((pair) => pair.classId === classId);
    setPickedSubjectId(first?.subjectId || '');
  }, [visiblePairs]);

  const setSelectedSubjectId = useCallback((subjectId) => setPickedSubjectId(subjectId), []);

  const classLabel = classOptions.find((option) => option.id === selectedClassId)?.label || '';
  const subjectLabel = subjectOptions.find((option) => option.id === selectedSubjectId)?.name || '';

  return {
    loading: pairs === null,
    error,
    profileMissing,
    retry,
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
