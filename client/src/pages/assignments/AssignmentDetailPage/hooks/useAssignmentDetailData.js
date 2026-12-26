import { useCallback, useEffect, useMemo, useState } from 'react';
import assignmentService from '../../../../services/assignmentService';
import { getValidLessonPlans } from '../utils/assignmentDetailPresentation';

const useAssignmentDetailData = (assignmentId) => {
  const [loading, setLoading] = useState(true);
  const [assignment, setAssignment] = useState(null);
  const [isMissing, setIsMissing] = useState(false);
  const [request, setRequest] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const loadAssignment = async () => {
      setLoading(true);
      setIsMissing(false);
      try {
        const response = await assignmentService.getAssignmentById(assignmentId);
        if (!cancelled) setAssignment(response?.data || null);
      } catch (requestError) {
        if (!cancelled) {
          setAssignment(null);
          // Not there, or not for this person. Anything else can be tried again.
          setIsMissing([400, 403, 404].includes(requestError?.response?.status));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadAssignment();

    return () => {
      cancelled = true;
    };
  }, [assignmentId, request]);

  const lessonPlans = useMemo(() => getValidLessonPlans(assignment), [assignment]);

  const reload = useCallback(() => setRequest((count) => count + 1), []);

  return { loading, assignment, lessonPlans, isMissing, reload };
};

export default useAssignmentDetailData;
