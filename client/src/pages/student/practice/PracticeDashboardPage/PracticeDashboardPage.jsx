import { useNavigate } from "react-router-dom";
import PracticeAssignmentsTable from "./components/PracticeAssignmentsTable";
import PracticeDashboardHeader from "./components/PracticeDashboardHeader";
import PracticeEmptyState from "./components/PracticeEmptyState";
import PracticeErrorState from "./components/PracticeErrorState";
import PracticeLoadingState from "./components/PracticeLoadingState";
import PracticeReviewQueueCard from "./components/PracticeReviewQueueCard";
import PracticeStatsGrid from "./components/PracticeStatsGrid";
import { useTranslation } from "react-i18next";
import usePracticeDashboardData from "./hooks/usePracticeDashboardData";
import "./PracticeDashboardPage.css";

const PracticeDashboardPage = () => {
  const navigate = useNavigate();
  const { t } = useTranslation("studentPractice");
  const {
    assignments,
    loading,
    error,
    reviewQueue,
    reviewFeatureEnabled,
    reviewQueueLoading,
    reviewQueueError,
    active,
    completed,
    needsReview,
    inProgress,
    notStarted,
    dueNowCount,
    refreshAssignments,
    refreshReviewQueue,
  } = usePracticeDashboardData();

  const renderAssignments = (items) => (
    <PracticeAssignmentsTable
      assignments={items}
      onOpenPractice={(assignmentId) => navigate(`/portal/practice/${assignmentId}`)}
      onOpenHistory={(assignmentId) => navigate(`/portal/practice/${assignmentId}/history`)}
    />
  );

  return (
    <div className="practice-dashboard">
      <PracticeDashboardHeader loading={loading} onRefresh={refreshAssignments} />

      <PracticeStatsGrid
        assignmentsCount={assignments.length}
        completedCount={completed.length}
        needsReviewCount={needsReview.length}
        inProgressCount={inProgress.length}
        notStartedCount={notStarted.length}
      />

      <PracticeReviewQueueCard
        reviewFeatureEnabled={reviewFeatureEnabled}
        dueNowCount={dueNowCount}
        reviewQueue={reviewQueue}
        reviewQueueLoading={reviewQueueLoading}
        reviewQueueError={reviewQueueError}
        onRefreshQueue={refreshReviewQueue}
        onStartReview={(task) => task.assignment && navigate(`/portal/practice/${task.assignment?._id || task.assignment}`)}
      />

      {loading ? (
        <PracticeLoadingState />
      ) : error && assignments.length === 0 ? (
        <PracticeErrorState error={error} onRetry={refreshAssignments} />
      ) : assignments.length === 0 ? (
        <PracticeEmptyState />
      ) : (
        <>
          {active.length > 0
            ? renderAssignments(active)
            : <p className="practice-all-done">{t("dashboard.completedSection.allDone")}</p>}
          {completed.length > 0 ? (
            <details className="practice-completed">
              <summary>{t("dashboard.completedSection.title", { total: completed.length })}</summary>
              {renderAssignments(completed)}
            </details>
          ) : null}
        </>
      )}
    </div>
  );
};

export default PracticeDashboardPage;
