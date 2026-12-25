import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePracticeHistoryData } from './hooks/usePracticeHistoryData.js';
import PracticeHistoryHeader from './components/PracticeHistoryHeader.jsx';
import PracticeHistoryList from './components/PracticeHistoryList.jsx';
import PracticeHistoryEmptyState from './components/PracticeHistoryEmptyState.jsx';
import PracticeHistoryLoadingState from './components/PracticeHistoryLoadingState.jsx';
import './PracticeHistoryPage.css';

/**
 * Practice History page. Student role only. Route: /portal/practice/:assignmentId/history.
 */
export default function PracticeHistoryPage() {
    const navigate = useNavigate();
    const { t } = useTranslation(['assignments', 'studentPractice']);
    const { assignmentId, assignment, history, mastery, resultsVisible, loading, error, reload } = usePracticeHistoryData();

    const handleBack = () => navigate('/portal/my-assignments');
    const handleStartPracticing = (id) => navigate(`/portal/practice/${id}`);

    return (
        <div className="practice-history">
            <PracticeHistoryHeader
                assignment={assignment}
                mastery={mastery}
                onBack={handleBack}
            />

            {loading ? (
                <PracticeHistoryLoadingState />
            ) : error ? (
                <div className="history-empty" role="alert">
                    <p>{t('student.error.title')}</p>
                    <button type="button" className="btn btn-primary" onClick={reload}>{t('student.error.retry')}</button>
                </div>
            ) : !resultsVisible ? (
                <div className="history-empty">
                    <p>{t('studentPractice:history.hidden')}</p>
                </div>
            ) : history.length === 0 ? (
                <PracticeHistoryEmptyState
                    assignmentId={assignmentId}
                    onStartPracticing={handleStartPracticing}
                />
            ) : (
                <PracticeHistoryList history={history} />
            )}
        </div>
    );
}
