import { useCallback, useEffect, useState } from 'react';
import assignmentService from '../../../../services/assignmentService';
import practiceService from '../../../../services/practiceService';

const START = { status: 'loading', result: null };

/**
 * One student's marked questions, for an in-app quiz (`quizId`) or a Google
 * Form. Use it only once results are out, so nothing is requested before then.
 * status: loading | ready | waiting | failed.
 */
const useQuizResult = ({ assignmentId, quizId = null, studentId, isParent = false }) => {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(START);

  useEffect(() => {
    let cancelled = false;
    const request = quizId
      ? practiceService.getAssessmentResult(quizId, isParent ? { childId: studentId } : {})
      : assignmentService.getMyFormResult(assignmentId, isParent ? { studentId } : {});
    request
      .then((response) => {
        if (!cancelled) setState({ status: 'ready', result: response?.data || null });
      })
      .catch((error) => {
        if (cancelled) return;
        const waiting = error?.response?.data?.code === 'RESULTS_NOT_RELEASED';
        setState({ status: waiting ? 'waiting' : 'failed', result: null });
      });
    return () => {
      cancelled = true;
    };
  }, [assignmentId, attempt, isParent, quizId, studentId]);

  const retry = useCallback(() => {
    setState(START);
    setAttempt((count) => count + 1);
  }, []);

  return { ...state, retry };
};

export default useQuizResult;
