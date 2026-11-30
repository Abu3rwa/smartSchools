import { useEffect, useState } from 'react';
import classService from '../../../../../services/classService.js';
import tutorService from '../../../../../services/tutorService.js';

const unwrap = (response) => response?.data?.data;
const listClasses = (payload) => {
  const raw = payload?.data ?? payload;
  if (Array.isArray(raw)) return raw;
  return raw?.classes || [];
};

/**
 * Teacher-side read of tutor conversations and homework sessions. The server
 * already limits every response to the classes the teacher teaches; this hook
 * only keeps the filters, the active tab and the open read in one place.
 * Loading flags are derived from the key of the finished request, so no render
 * sets state to start loading.
 */
export const useTutorConversations = () => {
  const [classes, setClasses] = useState([]);
  const [tab, setTabState] = useState('conversations');
  const [classId, setClassIdState] = useState('');
  const [studentId, setStudentIdState] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [listResult, setListResult] = useState({ key: '', rows: [], students: [], failed: false });
  const [activeId, setActiveId] = useState('');
  const [threadRetryKey, setThreadRetryKey] = useState(0);
  const [threadResult, setThreadResult] = useState({ key: '', data: null, failed: false });
  const [homeworkRetryKey, setHomeworkRetryKey] = useState(0);
  const [homeworkResult, setHomeworkResult] = useState({ key: '', rows: [], students: [], failed: false });
  const [homeworkActiveId, setHomeworkActiveId] = useState('');
  const [homeworkSessionRetryKey, setHomeworkSessionRetryKey] = useState(0);
  const [homeworkSessionResult, setHomeworkSessionResult] = useState({ key: '', data: null, failed: false });

  useEffect(() => {
    let active = true;
    classService.getClasses({ limit: 'all' })
      .then((response) => { if (active) setClasses(listClasses(response)); })
      .catch(() => { if (active) setClasses([]); });
    return () => { active = false; };
  }, []);

  const listKey = `${classId}|${studentId}|${retryKey}`;

  useEffect(() => {
    let active = true;
    tutorService.conversations({
      classId: classId || undefined,
      studentId: studentId || undefined
    })
      .then((response) => {
        if (!active) return;
        const data = unwrap(response) || {};
        setListResult({
          key: `${classId}|${studentId}|${retryKey}`,
          rows: data.conversations || [],
          students: data.students || [],
          failed: false
        });
      })
      .catch(() => {
        if (!active) return;
        setListResult({ key: `${classId}|${studentId}|${retryKey}`, rows: [], students: [], failed: true });
      });
    return () => { active = false; };
  }, [classId, studentId, retryKey]);

  const threadKey = activeId ? `${activeId}|${threadRetryKey}` : '';

  useEffect(() => {
    if (!activeId) return undefined;
    let active = true;
    tutorService.conversation(activeId)
      .then((response) => {
        if (active) setThreadResult({ key: `${activeId}|${threadRetryKey}`, data: unwrap(response) || null, failed: false });
      })
      .catch(() => {
        if (active) setThreadResult({ key: `${activeId}|${threadRetryKey}`, data: null, failed: true });
      });
    return () => { active = false; };
  }, [activeId, threadRetryKey]);

  const homeworkListKey = `${classId}|${studentId}|${homeworkRetryKey}`;

  useEffect(() => {
    if (tab !== 'homework') return undefined;
    let active = true;
    tutorService.homeworkStaff({
      classId: classId || undefined,
      studentId: studentId || undefined
    })
      .then((response) => {
        if (!active) return;
        const data = unwrap(response) || {};
        setHomeworkResult({
          key: `${classId}|${studentId}|${homeworkRetryKey}`,
          rows: data.sessions || [],
          students: data.students || [],
          failed: false
        });
      })
      .catch(() => {
        if (!active) return;
        setHomeworkResult({ key: `${classId}|${studentId}|${homeworkRetryKey}`, rows: [], students: [], failed: true });
      });
    return () => { active = false; };
  }, [tab, classId, studentId, homeworkRetryKey]);

  const homeworkSessionKey = homeworkActiveId ? `${homeworkActiveId}|${homeworkSessionRetryKey}` : '';

  useEffect(() => {
    if (!homeworkActiveId) return undefined;
    let active = true;
    tutorService.homeworkStaffSession(homeworkActiveId)
      .then((response) => {
        if (active) {
          setHomeworkSessionResult({
            key: `${homeworkActiveId}|${homeworkSessionRetryKey}`,
            data: unwrap(response) || null,
            failed: false
          });
        }
      })
      .catch(() => {
        if (active) {
          setHomeworkSessionResult({ key: `${homeworkActiveId}|${homeworkSessionRetryKey}`, data: null, failed: true });
        }
      });
    return () => { active = false; };
  }, [homeworkActiveId, homeworkSessionRetryKey]);

  const settled = listResult.key === listKey;
  const homeworkSettled = homeworkResult.key === homeworkListKey;

  return {
    classes,
    tab,
    setTab: (value) => { setTabState(value); setActiveId(''); setHomeworkActiveId(''); },
    classId,
    setClassId: (value) => {
      setClassIdState(value);
      setStudentIdState('');
      setActiveId('');
      setHomeworkActiveId('');
    },
    studentId,
    setStudentId: (value) => {
      setStudentIdState(value);
      setActiveId('');
      setHomeworkActiveId('');
    },
    rows: listResult.rows,
    students: tab === 'homework' ? homeworkResult.students : listResult.students,
    loading: !settled,
    failed: settled && listResult.failed,
    retry: () => setRetryKey((current) => current + 1),
    activeId,
    setActiveId,
    thread: threadResult.key === threadKey ? threadResult.data : null,
    threadLoading: Boolean(activeId) && threadResult.key !== threadKey,
    threadFailed: threadResult.key === threadKey && threadResult.failed,
    retryThread: () => setThreadRetryKey((current) => current + 1),
    homeworkRows: homeworkResult.rows,
    homeworkLoading: tab === 'homework' && !homeworkSettled,
    homeworkFailed: tab === 'homework' && homeworkSettled && homeworkResult.failed,
    retryHomework: () => setHomeworkRetryKey((current) => current + 1),
    homeworkActiveId,
    setHomeworkActiveId,
    homeworkSession: homeworkSessionResult.key === homeworkSessionKey ? homeworkSessionResult.data : null,
    homeworkSessionLoading: Boolean(homeworkActiveId) && homeworkSessionResult.key !== homeworkSessionKey,
    homeworkSessionFailed: homeworkSessionResult.key === homeworkSessionKey && homeworkSessionResult.failed,
    retryHomeworkSession: () => setHomeworkSessionRetryKey((current) => current + 1)
  };
};