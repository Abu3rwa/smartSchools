import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { selectCurrentAcademicYear } from "../../../../../store/slices/uiSlice";
import { curriculumLoopService } from "../../../../../services/curriculumLoopService";

const useAdminStandardsSummary = () => {
  const academicYear = useSelector(selectCurrentAcademicYear);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [summary, setSummary] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await curriculumLoopService.getAdminSummary(academicYear);
      setSummary(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [academicYear]);

  useEffect(() => {
    load();
  }, [load]);

  return { loading, error, summary, refresh: load };
};

export default useAdminStandardsSummary;
