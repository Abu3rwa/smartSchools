import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineClipboardCheck } from 'react-icons/hi';
import QuizQuestionResults from '../../../../components/shared/QuizQuestionResults';
import assignmentService from '../../../../services/assignmentService';
import practiceService from '../../../../services/practiceService';

/**
 * One student's marked questions on the assignment page, for an in-app quiz
 * (`quizId`) or a Google Form. Rendered only once results are out, so nothing
 * is requested before then.
 */
const AssignmentQuizResults = ({ assignmentId, quizId = null, studentId, studentName = '', isParent }) => {
  const { t } = useTranslation(['assignments']);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'loading', result: null });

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

  const questions = state.result?.questions || [];
  if (state.status === 'ready' && questions.length === 0) return null;

  return (
    <section className="detail-section">
      <h2>
        <HiOutlineClipboardCheck size={18} aria-hidden="true" />
        {studentName
          ? t('detail.questionResultsFor', { name: studentName })
          : t('detail.questionResults')}
      </h2>
      {state.status === 'loading' ? <p className="muted" role="status">{t('detail.questionResultsLoading')}</p> : null}
      {state.status === 'waiting' ? <p className="muted" role="status">{t('student.results.notReleasedBody')}</p> : null}
      {state.status === 'failed' ? (
        <div role="alert">
          <p className="muted">{t('detail.questionResultsFailed')}</p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setState({ status: 'loading', result: null });
              setAttempt((count) => count + 1);
            }}
          >
            {t('student.results.retry')}
          </button>
        </div>
      ) : null}
      {state.status === 'ready' ? (
        <>
          {state.result.answerKeyHidden ? <p className="muted">{t('detail.answerKeyHidden')}</p> : null}
          <QuizQuestionResults questions={questions} headingLevel="h3" />
        </>
      ) : null}
    </section>
  );
};

export default AssignmentQuizResults;
