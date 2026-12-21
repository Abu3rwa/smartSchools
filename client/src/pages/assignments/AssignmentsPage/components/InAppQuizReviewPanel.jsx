import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import QuizResponsesPanel from './quizResponses/QuizResponsesPanel';
import { normalizeInAppReview } from '../utils/quizResponsesModel';

/**
 * In-app quizzes in the shared "Quiz responses" panel. This adapter keeps what
 * is specific to in-app quizzes: Release results (manual release only) and the
 * objective-answer override.
 */
const InAppQuizReviewPanel = ({ data, loading, actions, onClose }) => {
  const { t } = useTranslation(['assignments']);
  const model = useMemo(() => normalizeInAppReview(data || {}), [data]);
  const hasReleaseNote = actions?.release;

  return (
    <QuizResponsesPanel
      model={data ? model : { ...model, students: [] }}
      loading={loading}
      hint={hasReleaseNote ? t('quizResponses.hintManualRelease') : t('quizResponses.hintInApp')}
      actions={actions}
      onClose={onClose}
    />
  );
};

export default InAppQuizReviewPanel;
