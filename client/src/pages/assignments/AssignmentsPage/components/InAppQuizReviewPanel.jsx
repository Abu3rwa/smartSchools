import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import QuizResponsesPanel from './quizResponses/QuizResponsesPanel';
import { normalizeInAppReview } from '../utils/quizResponsesModel';

/**
 * In-app quizzes in the shared results window. This adapter keeps what is
 * specific to in-app quizzes: Release results (manual release only) and the
 * objective-answer override.
 */
const InAppQuizReviewPanel = ({ assignment, data, overview, responses, canReview, actions, onClose }) => {
  const { t } = useTranslation(['assignments']);
  const model = useMemo(() => normalizeInAppReview(data || {
    assignment: {
      title: assignment.title,
      className: assignment.class?.name,
      subjectName: assignment.subject?.name,
      questionCount: assignment.inAppQuiz?.questionCount
    }
  }), [assignment, data]);

  return (
    <QuizResponsesPanel
      model={model}
      overview={overview}
      responses={responses}
      canReview={canReview}
      hint={actions.release ? t('quizResponses.hintManualRelease') : t('quizResponses.hintInApp')}
      actions={actions}
      onClose={onClose}
    />
  );
};

export default InAppQuizReviewPanel;
