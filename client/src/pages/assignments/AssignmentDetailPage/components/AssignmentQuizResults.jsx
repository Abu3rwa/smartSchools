import { useTranslation } from 'react-i18next';
import { HiOutlineClipboardCheck } from 'react-icons/hi';
import QuizQuestionResults from '../../../../components/shared/QuizQuestionResults';
import useQuizResult from '../hooks/useQuizResult';

/** One child's marked questions on the parent's assignment page. */
const AssignmentQuizResults = ({ assignmentId, quizId = null, studentId, studentName = '' }) => {
  const { t } = useTranslation(['assignments']);
  const { status, result, retry } = useQuizResult({ assignmentId, quizId, studentId, isParent: true });
  const questions = result?.questions || [];
  if (status === 'ready' && questions.length === 0) return null;

  return (
    <section className="detail-section">
      <h2>
        <HiOutlineClipboardCheck size={18} aria-hidden="true" />
        {studentName
          ? t('detail.questionResultsFor', { name: studentName })
          : t('detail.questionResults')}
      </h2>
      {status === 'loading' ? <p className="muted" role="status">{t('detail.questionResultsLoading')}</p> : null}
      {status === 'waiting' ? <p className="muted" role="status">{t('student.results.notReleasedBody')}</p> : null}
      {status === 'failed' ? (
        <div role="alert">
          <p className="muted">{t('detail.questionResultsFailed')}</p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={retry}
          >
            {t('student.results.retry')}
          </button>
        </div>
      ) : null}
      {status === 'ready' ? (
        <>
          {result.answerKeyHidden ? <p className="muted">{t('detail.answerKeyHidden')}</p> : null}
          <QuizQuestionResults questions={questions} headingLevel="h3" />
        </>
      ) : null}
    </section>
  );
};

export default AssignmentQuizResults;
