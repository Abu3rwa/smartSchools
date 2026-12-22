import { useMemo } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import GoogleConnectionNotice from './GoogleConnectionNotice';
import QuizResponsesPanel from './quizResponses/QuizResponsesPanel';
import { approvePayload, normalizeGoogleForm } from '../utils/quizResponsesModel';

/**
 * Google Form quizzes in the shared results window. This adapter keeps what is
 * specific to Google: Sync, and the per-response grading calls.
 */
const GoogleFormResultsPanel = ({ results, overview, responses, canReview, onClose, onSync, onGrade, onGradeAll, onApprove }) => {
  const { t } = useTranslation(['assignments']);
  const model = useMemo(() => (results ? normalizeGoogleForm(results) : null), [results]);
  if (!model) return null;

  const assignment = results.assignment || {};
  const rawItem = (student) => (results.items || []).find((item) => item.id === student.id);

  const actions = canReview ? {
    onSync: () => onSync(assignment),
    onGradeAll: () => onGradeAll(assignment),
    onGradeStudent: (student) => onGrade(assignment, rawItem(student)),
    onApprove: (student, questions) => onApprove(assignment, rawItem(student), questions),
    // Google has no bulk endpoint, so each ready response goes through the same
    // approval call, one after another; one failure never hides the rest.
    onApproveSuggested: async (students) => {
      let approved = 0;
      let failed = 0;
      for (let index = 0; index < students.length; index += 1) {
        const student = students[index];
        const ok = await onApprove(
          assignment,
          rawItem(student),
          approvePayload(model, student, new Map()),
          { quiet: true, refresh: index === students.length - 1 }
        );
        if (ok === false) failed += 1;
        else approved += 1;
      }
      toast.success(t('quizResponses.approveAllDone', { approved }));
      if (failed > 0) toast.error(t('quizResponses.approveAllSkipped', { n: failed }));
    }
  } : {};

  return (
    <QuizResponsesPanel
      model={model}
      overview={overview}
      responses={responses}
      canReview={canReview}
      hint={t('assignments:googleForms.syncHint')}
      notice={results.connectionNotice && <GoogleConnectionNotice notice={results.connectionNotice} />}
      actions={actions}
      onClose={onClose}
    />
  );
};

export default GoogleFormResultsPanel;
