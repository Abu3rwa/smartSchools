import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../../config/api';

/** Past years: lock them, keep summaries, reopen, or clear their detailed marks. */
const useYearClosing = ({ currentYear, t }) => {
  const [years, setYears] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busyYear, setBusyYear] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await api.get('/schools/me/academic-years/overview');
      setYears(response.data.data.years);
    } catch {
      setFailed(true);
    }
  }, []);

  // Switching the school's year turns the old one into a past year.
  useEffect(() => { load(); }, [load, currentYear]);

  const act = useCallback(async ({ academicYear, action, body, successText }) => {
    setBusyYear(academicYear);
    try {
      const response = await api.post(`/schools/me/academic-years/${academicYear}/${action}`, body || {});
      const { year } = response.data.data;
      setYears((rows) => rows.map((row) => (row.academicYear === academicYear ? year : row)));
      toast.success(successText);
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || t('schoolSettings:toast.yearActionFailed'));
      load();
      return false;
    } finally {
      setBusyYear('');
    }
  }, [load, t]);

  return { years, failed, busyYear, load, act };
};

export default useYearClosing;
