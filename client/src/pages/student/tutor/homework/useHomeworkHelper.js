import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import tutorService from '../../../../services/tutorService.js';
import { cropImage } from './cropImage.js';
import {
  initialHomeworkState,
  homeworkReducer,
  homeworkErrorKey,
  allowedModesOf
} from './homeworkState.js';

const unwrap = (response) => response?.data?.data;

const errorInfo = (error) => {
  const data = error?.response?.data || {};
  return {
    key: homeworkErrorKey(data),
    code: data.code || '',
    reason: data.reason || '',
    message: data.message || '',
    until: data.data?.until || ''
  };
};

const newRequestId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = (Math.random() * 16) | 0;
    const digit = char === 'x' ? value : (value & 0x3) | 0x8;
    return digit.toString(16);
  });
};

/**
 * The homework flow's data layer: the home payload, the crop → read call, and
 * one problem's turns. The reducer owns the step, this hook owns the network.
 * The chat mounts it with a chosen photo and the already-loaded home payload.
 */
export const useHomeworkHelper = ({
  initialFile = null,
  initialLesson = null,
  initialHome = null,
  onBalance = null,
  onRead = null
} = {}) => {
  const [state, dispatch] = useReducer(
    homeworkReducer,
    { file: initialFile, lesson: initialLesson },
    (initial) => {
      if (initial.file) return { ...initialHomeworkState, step: 'crop', file: initial.file };
      if (initial.lesson) return { ...initialHomeworkState, step: 'lesson', lesson: initial.lesson };
      return initialHomeworkState;
    }
  );
  const [home, setHome] = useState(initialHome);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(!initialHome);
  const [loadError, setLoadError] = useState('');
  const [language, setLanguage] = useState(initialHome?.language || '');
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  const abortRef = useRef(null);

  const load = useCallback(async () => {
    if (initialHome) return;
    setLoading(true);
    setLoadError('');
    try {
      const [homeData, tutorData] = await Promise.all([
        tutorService.homeworkHome().then(unwrap),
        tutorService.me().then(unwrap).catch(() => null)
      ]);
      setHome(homeData || null);
      setSubjects(Array.isArray(tutorData?.subjects) ? tutorData.subjects : []);
      setLanguage((current) => current || homeData?.language || 'en');
    } catch (error) {
      const data = error?.response?.data || {};
      if (data.code === 'HOMEWORK_DISABLED_PLATFORM' || data.code === 'HOMEWORK_OFF' || data.code === 'TUTOR_SCHOOL_OFF') {
        setHome({ enabled: false, allowedModes: ['guide'], balance: null });
      } else {
        setLoadError(data.message || '');
      }
    } finally {
      setLoading(false);
    }
  }, [initialHome]);

  useEffect(() => {
    load();
  }, [load]);

  // A chosen lesson review opens on its own once: the start call reads safe
  // lesson text on the server, so there is no crop step to wait for.
  const lessonStartedRef = useRef(false);
  useEffect(() => {
    if (!initialLesson?.id || lessonStartedRef.current) return;
    lessonStartedRef.current = true;
    (async () => {
      setReading(true);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const data = unwrap(await tutorService.startLessonHomework(initialLesson.id, { signal: controller.signal }));
        dispatch({ type: 'LESSON_READY', data });
        applyBalance(data?.balance);
      } catch (error) {
        if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') return;
        dispatch({ type: 'LESSON_FAILED', error: errorInfo(error) });
      } finally {
        setReading(false);
        abortRef.current = null;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyBalance = (balance) => {
    if (!balance) return;
    setHome((current) => (current ? { ...current, balance } : current));
    onBalance?.(balance);
  };

  const pickImage = (file) => {
    if (!file) return;
    dispatch({ type: 'PICK_IMAGE', file });
  };

  const backToStart = () => dispatch({ type: 'CROP_BACK' });

  const cancelReading = () => {
    abortRef.current?.abort();
  };

  const cancelLessonStart = () => {
    abortRef.current?.abort();
    dispatch({ type: 'CROP_BACK' });
  };

  const readCrop = async (rect, { subjectId = '', type = 'image/jpeg' } = {}) => {
    if (!state.file || reading) return null;
    dispatch({ type: 'START_READING' });
    setReading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const blob = await cropImage(state.file, rect, { maxEdge: 1600, type, quality: 0.85 });
      const form = new FormData();
      form.append('image', blob, 'homework.jpg');
      if (subjectId) form.append('subjectId', subjectId);
      if (language) form.append('language', language);
      form.append('uploadRequestId', newRequestId());
      const data = unwrap(await tutorService.startHomework(form, { signal: controller.signal }));
      dispatch({ type: 'READ_OK', data });
      applyBalance(data?.balance);
      onRead?.(data);
      setHome((current) => (current ? {
        ...current,
        uploadsLeftToday: Math.max(0, Number(current.uploadsLeftToday || 0) - 1)
      } : current));
      return data;
    } catch (error) {
      if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') {
        dispatch({ type: 'CANCEL_READING' });
        return null;
      }
      dispatch({ type: 'READ_FAILED', error: errorInfo(error) });
      return null;
    } finally {
      setReading(false);
      abortRef.current = null;
    }
  };

  const openProblem = (problemIndex) => dispatch({ type: 'OPEN_PROBLEM', problemIndex });
  const backToProblems = () => dispatch({ type: 'BACK_TO_PROBLEMS' });
  const setMode = (mode) => dispatch({ type: 'SET_MODE', mode });
  const clearError = () => dispatch({ type: 'CLEAR_ERROR' });

  const sendTurn = async (message = '') => {
    const sessionId = state.data?.session?.id;
    if (!sessionId || state.problemIndex === null || sending) return null;
    const requestId = newRequestId();
    const text = String(message || '').trim();
    setSending(true);
    if (text) {
      dispatch({
        type: 'ADD_MESSAGE',
        message: {
          id: `local-${requestId}`,
          role: 'student',
          problemIndex: state.problemIndex,
          mode: state.mode,
          text
        }
      });
    }
    try {
      const turn = unwrap(await tutorService.homeworkTurn(sessionId, {
        problemIndex: state.problemIndex,
        mode: state.mode,
        message: text,
        requestId
      }));
      dispatch({ type: 'TURN_OK', turn: { ...turn, requestId } });
      if (turn.problem) dispatch({ type: 'TURN_PROBLEM_STATUS', problem: turn.problem });
      applyBalance(turn.balance);
      if (turn.allowedModes) {
        setHome((current) => (current ? { ...current, allowedModes: allowedModesOf(turn) } : current));
      }
      return turn;
    } catch (error) {
      dispatch({ type: 'TURN_FAILED', error: errorInfo(error) });
      return null;
    } finally {
      setSending(false);
    }
  };

  return {
    state,
    home,
    subjects,
    loading,
    loadError,
    language,
    setLanguage,
    reading,
    sending,
    pickImage,
    backToStart,
    cancelReading,
    cancelLessonStart,
    readCrop,
    openProblem,
    backToProblems,
    setMode,
    sendTurn,
    clearError,
    reload: load
  };
};