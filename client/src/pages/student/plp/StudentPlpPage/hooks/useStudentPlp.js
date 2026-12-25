import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  fetchMyPlpRecordById,
  fetchMyPlpRecordHistory,
  fetchMyPlpStudentTasks,
  selectMyPlpRecordHistory,
  selectMyPlpRecordHistoryPagination,
  selectMyPlpStudentTasks,
  submitMyPlpTask,
} from '../../../../../store/slices/plpSlice';

/** The student's portfolios, the open one, and all their tasks. */
const useStudentPlp = () => {
  const dispatch = useDispatch();
  const history = useSelector(selectMyPlpRecordHistory);
  const pagination = useSelector(selectMyPlpRecordHistoryPagination);
  const tasks = useSelector(selectMyPlpStudentTasks);
  const [page, setPage] = useState(1);
  const [pickedId, setPickedId] = useState('');
  const [historyState, setHistoryState] = useState('loading');
  const [tasksState, setTasksState] = useState('loading');
  // By id, so a slow answer for one portfolio never shows under another.
  const [records, setRecords] = useState({});
  const recordId = history.some((item) => item._id === pickedId) ? pickedId : (history[0]?._id || '');
  const entry = historyState === 'ready' ? records[recordId] : null;

  const loadHistory = useCallback(() => (
    dispatch(fetchMyPlpRecordHistory({ page, limit: 50 }))
      .then((result) => setHistoryState(result.error ? 'error' : 'ready'))
  ), [dispatch, page]);

  const loadRecord = useCallback(() => (
    dispatch(fetchMyPlpRecordById(recordId)).then((result) => setRecords((all) => ({
      ...all,
      [recordId]: result.error ? { ...all[recordId], failed: true } : { data: result.payload },
    })))
  ), [dispatch, recordId]);

  const loadTasks = useCallback(() => (
    dispatch(fetchMyPlpStudentTasks()).then((result) => setTasksState(result.error ? 'error' : 'ready'))
  ), [dispatch]);

  useEffect(() => { loadHistory(); }, [loadHistory]);
  useEffect(() => { if (historyState === 'ready' && recordId) loadRecord(); }, [historyState, recordId, loadRecord]);
  useEffect(() => { loadTasks(); }, [loadTasks]);

  const recordState = () => {
    if (historyState !== 'ready') return historyState;
    if (!recordId) return 'empty';
    if (entry?.data) return 'ready';
    return entry?.failed ? 'error' : 'loading';
  };

  const retryRecord = () => {
    if (historyState === 'error') {
      setHistoryState('loading');
      loadHistory();
      return;
    }
    setRecords((all) => ({ ...all, [recordId]: undefined }));
    loadRecord();
  };

  const submitTask = async (taskId, data) => {
    const result = await dispatch(submitMyPlpTask({ taskId, data }));
    if (result.error) return { ok: false, message: typeof result.payload === 'string' ? result.payload : '' };
    loadTasks();
    if (recordId) loadRecord();
    return { ok: true };
  };

  return {
    history,
    pagination,
    setPage,
    recordId,
    setRecordId: setPickedId,
    recordState: recordState(),
    data: entry?.data || null,
    retryRecord,
    tasks,
    tasksState,
    retryTasks: () => { setTasksState('loading'); loadTasks(); },
    submitTask,
  };
};

export default useStudentPlp;
