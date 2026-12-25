import { HiOutlineCalendar, HiOutlineEye, HiOutlinePlay, HiOutlineRefresh } from "react-icons/hi";
import { useTranslation } from "react-i18next";
import { PRACTICE_TABLE_HEADERS } from "../constants";
import { getMasteryColor, getQuestionProgress, getScheduleView, getStatusBadge, isFinished } from "../utils/practiceDashboardPresentation";
import { formatSkillUnderTitle, formatStudentTitle } from "../../../../../utils/standardLabel";
import AssessmentKindBadge from "../../../../../components/shared/AssessmentKindBadge";
import SupportLockNotice, { SupportLockAction } from "../../../../../components/shared/SupportLockNotice";
import { getSupportLockView } from "../../../../../utils/supportLock";
import { isHiddenStandardKind } from "../../../../../utils/assessmentKind";
import { buildAssessmentExpectation } from "../../../../../utils/assessmentExpectation";

const getAssignmentViewModel = (assignment, onOpenPractice, onOpenHistory, now, t, locale) => {
  const badge = getStatusBadge(assignment);
  const finished = isFinished(assignment);
  const assessmentComplete = Boolean(assignment.assessmentProgress?.isComplete);
  const practice = assignment.practiceProgress;
  const isReview = !finished &&
    (assignment.mastery?.masteryStatus === "needs_review" || assignment.mastery?.needsReview);
  const isMastered = assignment.mastery?.isMastered && !assignment.mastery?.needsReview;
  const windowCorrect = assignment.mastery?.rollingWindowStats?.windowCorrect ?? assignment.mastery?.correctCount ?? 0;
  const windowAttempts = assignment.mastery?.rollingWindowStats?.windowAttempts ?? 0;
  const confidence = assignment.mastery?.confidenceScore ?? assignment.mastery?.percentage ?? 0;
  const { total, done, percent } = getQuestionProgress(assignment);

  const progressPercent = Math.min(100, percent ?? confidence);

  const progressText = assessmentComplete
    ? t("dashboard.progress.assessmentSubmitted")
    : total > 0
      ? t("dashboard.progress.questionsDone", { done, total })
      : done > 0
        ? t("dashboard.progress.questionsAnswered", { answered: done })
        : t("dashboard.progress.noQuestions");

  const progressHint = assessmentComplete
    ? t("dashboard.progress.reviewResult")
    : practice?.isComplete
      ? t("dashboard.progress.score", { correct: practice.correct, total: practice.answered })
      : practice?.isUpdating
        ? t("session.errors.updating")
        : windowAttempts > 0
          ? t("dashboard.progress.recentCorrect", { correct: windowCorrect, attempts: windowAttempts })
          : total > 0
            ? t("dashboard.progress.left", { remaining: total - done })
            : t("dashboard.progress.startWhenReady");

  const schedule = assessmentComplete || practice?.isComplete ? null : getScheduleView(assignment, now, locale);
  const supportLock = getSupportLockView(assignment.supportLock);
  const supportLocked = Boolean(supportLock);

  const actionLabel = supportLocked
    ? t("dashboard.actions.supportLocked")
    : isReview
      ? t("dashboard.actions.reviewNow")
      : finished
        ? t("dashboard.actions.viewResult")
        : done > 0
          ? t("dashboard.actions.continue")
          : t("dashboard.actions.start");

  const actionIcon = isReview
    ? HiOutlineRefresh
    : finished
      ? HiOutlineEye
      : HiOutlinePlay;

  const onPrimaryAction = finished ? onOpenHistory : onOpenPractice;

  const title = formatStudentTitle(assignment.title, assignment.standard) || t("dashboard.untitled");

  return {
    title,
    skill: isHiddenStandardKind(assignment.assessmentKind)
      ? ""
      : formatSkillUnderTitle(title, assignment.standard),
    badge: { ...badge, label: t(badge.labelKey) },
    schedule,
    progressPercent,
    progressText,
    progressHint,
    actionLabel,
    actionIcon,
    onPrimaryAction,
    isMastered,
    isReview,
    supportLocked,
    canOpenSupportPractice: Boolean(supportLock?.canOpen),
  };
};

const PracticeAssignmentsTable = ({ assignments, onOpenPractice, onOpenHistory }) => {
  const { t, i18n } = useTranslation(['studentPractice']);
  const now = new Date();
  const locale = i18n.language === "ar" ? "ar-EG" : "en-GB";

  const renderSchedule = (view) => {
    if (!view.schedule) return null;
    return (
      <span className={`practice-schedule practice-schedule--${view.schedule.tone}`}>
        <HiOutlineCalendar size={13} aria-hidden="true" />
        {t(`studentPractice:${view.schedule.key}`, view.schedule.params)}
      </span>
    );
  };

  const renderAction = (view, assignment) => {
    if (view.canOpenSupportPractice) return <SupportLockAction supportLock={assignment.supportLock} />;

    const ActionIcon = view.actionIcon;
    const blocked = Boolean(view.schedule?.blocked) || view.supportLocked;
    const blockedTitle = view.supportLocked
      ? t("studentPractice:supportLock.askTeacher")
      : blocked && view.schedule
        ? t(`studentPractice:${view.schedule.key}`, view.schedule.params)
        : undefined;
    return (
      <button
        className={`btn btn-sm ${view.isReview ? "btn-warning" : "btn-primary"}`}
        onClick={() => view.onPrimaryAction(assignment._id)}
        disabled={blocked}
        title={blockedTitle}
      >
        <ActionIcon size={16} />
        <span>{view.actionLabel}</span>
      </button>
    );
  };

  const renderExpectation = (assignment) => {
    const parts = buildAssessmentExpectation(assignment, t, locale);
    if (parts.length === 0) return null;
    return (
      <p className="assignment-expectation" title={parts.join(" · ")}>
        {parts.join(" · ")}
      </p>
    );
  };

  return (
    <>
    <div className="table-container desktop-assignments">
      <table className="practice-table">
        <thead>
          <tr>
            {PRACTICE_TABLE_HEADERS.map((header) => (
              <th key={header}>{t(header)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {assignments.map((assignment) => {
            const view = getAssignmentViewModel(assignment, onOpenPractice, onOpenHistory, now, t, locale);

            return (
              <tr key={assignment._id} className={view.isMastered ? "mastered-row" : view.isReview ? "needs-review-row" : ""}>
                <td>
                  <div className="standard-cell">
                    <span className="standard-name" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      {view.title}
                    </span>
                    {view.skill ? <span className="standard-code">{view.skill}</span> : null}
                    <AssessmentKindBadge kind={assignment.assessmentKind} />
                    {renderSchedule(view)}
                    <SupportLockNotice supportLock={assignment.supportLock} showAction={false} />
                    {renderExpectation(assignment)}
                  </div>
                </td>
                <td>{assignment.subject?.name || "-"}</td>
                <td>
                  <span className={`status-badge ${view.badge.className}`}>{view.badge.label}</span>
                </td>
                <td>
                  <div className="progress-cell student-first-progress">
                    <div className="progress-bar-wrapper" title={view.progressText}>
                      <div
                        className={`progress-bar-fill ${getMasteryColor(view.progressPercent)}`}
                        style={{ width: `${Math.min(100, view.progressPercent)}%` }}
                      />
                    </div>
                    <div className="progress-meta">
                      <span className="progress-text">{view.progressText}</span>
                      <span className="progress-subtext">{view.progressHint}</span>
                    </div>
                  </div>
                </td>
                <td>
                  <div className="actions-cell">
                    {renderAction(view, assignment)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>

    <div className="mobile-assignment-list" role="list">
      {assignments.map((assignment) => {
        const view = getAssignmentViewModel(assignment, onOpenPractice, onOpenHistory, now, t, locale);

        return (
          <article key={assignment._id} className="assignment-card" role="listitem">
            <div className="assignment-card-top">
              <div className="standard-cell">
                <span className="standard-name" style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                  {view.title}
                </span>
                {view.skill ? <span className="standard-code">{view.skill}</span> : null}
              </div>
              <AssessmentKindBadge kind={assignment.assessmentKind} />
            </div>

            <div className="assignment-card-status-row">
              <span className={`status-badge ${view.badge.className}`}>{view.badge.label}</span>
              <span className="text-muted" style={{ fontSize: "0.78rem" }}>
                {assignment.subject?.name || "-"}
              </span>
            </div>

            {renderSchedule(view)}
            <SupportLockNotice supportLock={assignment.supportLock} showAction={false} />
            {renderExpectation(assignment)}

            <div className="progress-cell student-first-progress">
              <div className="progress-bar-wrapper" title={view.progressText}>
                <div
                  className={`progress-bar-fill ${getMasteryColor(view.progressPercent)}`}
                  style={{ width: `${Math.min(100, view.progressPercent)}%` }}
                />
              </div>
              <div className="progress-meta">
                <span className="progress-text">{view.progressText}</span>
                <span className="progress-subtext">{view.progressHint}</span>
              </div>
            </div>

            {renderAction(view, assignment)}
          </article>
        );
      })}
    </div>
    </>
  );
};

export default PracticeAssignmentsTable;
