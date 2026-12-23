import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../../../config/api';
import {
  STUDENT_SEARCH_DELAY_MS,
  appendStudents,
  hasMoreStudents,
  studentListParams
} from '../utils/studentPages';

/**
 * The student picker's own state. It lives next to the search box, not in the
 * page, so typing never redraws the rest of the generator.
 *
 * `error` is null, or the server's message ('' when it sent none).
 */
const useStudentSearch = ({ classId }) => {
  const [term, setTerm] = useState('');
  const [students, setStudents] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestRef = useRef(null);
  const timerRef = useRef(null);
  const termRef = useRef('');

  const stop = useCallback(() => {
    window.clearTimeout(timerRef.current);
    requestRef.current?.abort();
    requestRef.current = null;
  }, []);

  const load = useCallback(async (page = 1) => {
    stop();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response = await api.get('/students', {
        params: studentListParams({ term: termRef.current, classId, page }),
        signal: controller.signal,
        skipErrorToast: true
      });
      if (requestRef.current !== controller) return;
      if (!response.data?.success) throw new Error(response.data?.message || '');
      const found = response.data.data?.students || [];
      setStudents((current) => (page > 1 ? appendStudents(current, found) : found));
      setPagination(response.data.data?.pagination || null);
    } catch (err) {
      // A newer search replaced this one, or the picker closed.
      if (requestRef.current !== controller) return;
      // A refused request is not "no students".
      if (page === 1) setStudents([]);
      setError(err.response?.data?.message || err.message || '');
    } finally {
      if (requestRef.current === controller) setLoading(false);
    }
  }, [classId, stop]);

  const search = useCallback((value) => {
    setTerm(value);
    termRef.current = value;
    stop();
    setLoading(true);
    timerRef.current = window.setTimeout(() => load(1), STUDENT_SEARCH_DELAY_MS);
  }, [load, stop]);

  // The first page, and again whenever the class filter changes.
  useEffect(() => {
    load(1);
    return stop;
  }, [load, stop]);

  return {
    term,
    search,
    students,
    loading,
    error,
    total: pagination?.total ?? students.length,
    hasMore: hasMoreStudents(pagination || {}),
    loadMore: () => load(Number(pagination?.page || 1) + 1),
    retry: () => load(1)
  };
};

export default useStudentSearch;
