import { useRef } from "react";
import { HiOutlineCheckCircle, HiOutlineDownload } from "react-icons/hi";
import { useTranslation } from "react-i18next";
import useFocusTrap from "../../../../hooks/useFocusTrap";
import {
  getMarkState,
  getRowMaxMarks,
  isMarkError,
  summarizeGradeEntry,
} from "../utils/gradeEntry";
import { canBuildQuizResultCard } from "../utils/quizResultCard";

const MARK_ERROR_KEYS = {
  notNumber: "assignments:gradePanel.markNotNumber",
  negative: "assignments:gradePanel.markNegative",
  aboveMax: "assignments:gradePanel.markAboveMax",
};

const isBlank = (value) =>
  value === "" || value === null || value === undefined;

const GradeDialog = ({
  gradingAssignment,
  gradeStudents,
  shownStudents,
  gradeRows,
  savedGradeRows,
  ungradedOnly,
  onShowOnly,
  isBehaviorOpen,
  onGradeChange,
  onToggleExcuse,
  excuseBusyStudentId,
  onClose,
  onSubmitGrades,
  submitting = false,
  readOnly = false,
  showBehaviorAction = false,
  onOpenBehavior,
  onDownloadResultCard,
  resultCardStudentId = null,
}) => {
  const { t } = useTranslation(["assignments"]);
  const dialogRef = useRef(null);
  // Scoring behavior opens a second dialog; focus comes back to its button.
  const behaviorButtonRef = useRef(null);
  useFocusTrap({
    active: !isBehaviorOpen,
    containerRef: dialogRef,
    initialFocusRef: behaviorButtonRef,
    onEscape: onClose,
  });

  const summary = summarizeGradeEntry(
    gradeStudents,
    gradeRows,
    gradingAssignment,
  );
  const isLoaded = savedGradeRows !== null;
  const invalidCount = readOnly ? 0 : summary.invalidIds.length;

  const markInputs = () =>
    Array.from(
      dialogRef.current.querySelectorAll("input[data-mark-for]:not(:disabled)"),
    );

  const onMarkKeyDown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = markInputs();
    const next = inputs[inputs.indexOf(event.currentTarget) + 1];
    next?.focus();
    next?.select();
  };

  const onSave = () => {
    if (invalidCount > 0) {
      markInputs()
        .find((input) => input.dataset.markFor === summary.invalidIds[0])
        ?.focus();
      return;
    }
    onSubmitGrades();
  };

  // A quiz's marks come from the quiz; only its remarks can be written here.
  const canEditRemarks = (row) =>
    row.excused !== true && (!readOnly || row.canAddRemarks === true);
  const hasEditableQuizRemarks =
    readOnly &&
    gradeStudents.some((student) =>
      canEditRemarks(gradeRows[student.id] || {}),
    );

  // Quiz remarks never send notifications.
  const willNotify = !readOnly && gradingAssignment.notifyOnGrade !== false;
  const savingLabel = willNotify
    ? t("assignments:gradePanel.savingProgress")
    : t("assignments:gradePanel.saving");

  const linkedLessons = Array.isArray(gradingAssignment.lessonPlans)
    ? gradingAssignment.lessonPlans
    : [];

  return (
    <>
      <div
        className="grade-panel-overlay"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        className="grade-panel card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="assignment-grade-title"
      >
        <div className="card-header">
          <h3 className="card-title" id="assignment-grade-title">
            {t("assignments:gradePanel.title", {
              title: gradingAssignment.title,
            })}
          </h3>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onClose}
            disabled={submitting}
          >
            {t("assignments:common.close")}
          </button>
        </div>

        {linkedLessons.length > 0 && (
          <div className="card-body">
            <strong>
              {t("assignments:gradePanel.linkedLessons", {
                defaultValue: "Linked lesson plans:",
              })}
            </strong>{" "}
            {linkedLessons.map((lesson) => lesson.title || lesson.id).join(", ")}
          </div>
        )}

        {!readOnly && isLoaded && (
          <div className="grade-panel__summary">
            <span role="status">
              {t("assignments:gradePanel.gradedCount", {
                graded: summary.graded,
                total: summary.total,
              })}
            </span>
            <label className="grade-panel__filter">
              <input
                type="checkbox"
                checked={ungradedOnly}
                disabled={!ungradedOnly && summary.ungradedIds.length === 0}
                onChange={(event) =>
                  onShowOnly(
                    event.target.checked ? new Set(summary.ungradedIds) : null,
                  )
                }
              />
              {t("assignments:gradePanel.ungradedOnly")}
            </label>
          </div>
        )}

        <div className="table-container grade-panel__table-wrap">
          <table className="assignment-table grade-panel__table">
            <thead>
              <tr>
                <th>{t("assignments:gradePanel.columns.student")}</th>
                <th>{t("assignments:gradePanel.columns.marks")}</th>
                <th>{t("assignments:gradePanel.columns.remarks")}</th>
                {showBehaviorAction && (
                  <th>{t("assignments:gradePanel.columns.behavior")}</th>
                )}
                <th>{t("assignments:gradePanel.columns.status")}</th>
              </tr>
            </thead>
            <tbody>
              {shownStudents.map((student) => {
                const row = gradeRows[student.id] || {};
                const isExcused = row.excused === true;
                const isBusy = excuseBusyStudentId === student.id;
                const maxMarks = getRowMaxMarks(row, gradingAssignment);
                const markState = getMarkState(row, maxMarks);
                const hasMarkError =
                  !readOnly && !isExcused && isMarkError(markState);
                const savedMarks = savedGradeRows?.[student.id]?.marks;
                const needsMarkNote =
                  !readOnly && !isExcused && markState === "blank";
                let markNote = "";
                if (hasMarkError) {
                  markNote = t(MARK_ERROR_KEYS[markState], { max: maxMarks });
                } else if (needsMarkNote && !isBlank(savedMarks)) {
                  markNote = t("assignments:gradePanel.savedMarkStays", {
                    marks: savedMarks,
                  });
                } else if (needsMarkNote && String(row.remarks || "").trim()) {
                  markNote = t("assignments:gradePanel.remarkNeedsMark");
                }
                const markNoteId = `grade-mark-note-${student.id}`;
                const onMarkInput = (event) =>
                  onGradeChange(
                    student.id,
                    "marks",
                    event.target.value,
                    event.target.validity.badInput,
                  );
                const studentName =
                  student.fullName ||
                  `${student.firstName} ${student.lastName}`;

                return (
                  <tr
                    key={student.id}
                    className={isExcused ? "grade-row--excused" : undefined}
                  >
                    <td
                      data-label={t("assignments:gradePanel.columns.student")}
                      className="grade-panel__student"
                    >
                      {studentName}
                    </td>
                    <td data-label={t("assignments:gradePanel.columns.marks")}>
                      <div className="grade-panel__mark">
                        {/* onInput also fires for text the field can't read. */}
                        <input
                          type="number"
                          dir="ltr"
                          inputMode="decimal"
                          min={0}
                          max={maxMarks}
                          step="any"
                          data-mark-for={student.id}
                          value={row.marks ?? ""}
                          onInput={onMarkInput}
                          onChange={onMarkInput}
                          onKeyDown={onMarkKeyDown}
                          disabled={readOnly || isExcused}
                          aria-label={t("assignments:gradePanel.marksOutOf", {
                            max: maxMarks,
                            name: studentName,
                          })}
                          aria-invalid={hasMarkError || undefined}
                          aria-describedby={markNote ? markNoteId : undefined}
                        />
                        <span className="grade-panel__max" aria-hidden="true">
                          {t("assignments:gradePanel.maxMarks", {
                            max: maxMarks,
                          })}
                        </span>
                      </div>
                      {markNote && (
                        <p
                          id={markNoteId}
                          className={`grade-panel__note${hasMarkError ? " grade-panel__note--error" : ""}`}
                        >
                          {markNote}
                        </p>
                      )}
                    </td>
                    <td data-label={t("assignments:gradePanel.columns.remarks")}>
                      <input
                        type="text"
                        value={row.remarks ?? ""}
                        onChange={(event) =>
                          onGradeChange(student.id, "remarks", event.target.value)
                        }
                        placeholder={t("assignments:gradePanel.optional")}
                        disabled={!canEditRemarks(row)}
                        aria-label={`${t("assignments:gradePanel.columns.remarks")}: ${studentName}`}
                      />
                    </td>
                    {showBehaviorAction && (
                      <td
                        data-label={t("assignments:gradePanel.columns.behavior")}
                      >
                        <button
                          type="button"
                          className="btn btn-outline btn-sm grade-panel__behavior"
                          onClick={(event) => {
                            behaviorButtonRef.current = event.currentTarget;
                            onOpenBehavior(student);
                          }}
                          disabled={isExcused}
                        >
                          {t("assignments:gradePanel.scoreBehavior")}
                        </button>
                      </td>
                    )}
                    <td data-label={t("assignments:gradePanel.columns.status")}>
                      {readOnly ? (
                        <div className="grade-panel__quiz-status">
                          <span className={`quiz-result-status quiz-result-status--${row.assessmentStatus || "not_started"}`}>
                            {row.pendingReviewCount > 0
                              ? t("assignments:gradePanel.needsReview")
                              : t(`assignments:gradePanel.assessmentStatus.${row.assessmentStatus || "not_started"}`)}
                          </span>
                          {onDownloadResultCard &&
                            !isExcused &&
                            canBuildQuizResultCard(row) && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm grade-panel__card-button"
                                onClick={() => onDownloadResultCard(student)}
                                disabled={resultCardStudentId !== null}
                                aria-label={t("assignments:resultCard.downloadFor", { name: studentName })}
                                title={t("assignments:resultCard.download")}
                              >
                                <HiOutlineDownload aria-hidden="true" />
                                <span>
                                  {resultCardStudentId === student.id
                                    ? t("assignments:resultCard.preparing")
                                    : t("assignments:resultCard.button")}
                                </span>
                              </button>
                            )}
                        </div>
                      ) : isExcused ? (
                        <div className="grade-excused">
                          <span className="grade-excused__badge">
                            {t("assignments:gradePanel.excused")}
                          </span>
                          {onToggleExcuse && (
                            <button
                              type="button"
                              className="grade-excused__undo"
                              onClick={() => onToggleExcuse(student)}
                              disabled={isBusy}
                            >
                              {isBusy
                                ? t("assignments:gradePanel.saving")
                                : t("assignments:gradePanel.undoExcuse")}
                            </button>
                          )}
                        </div>
                      ) : markState === "valid" ? (
                        <HiOutlineCheckCircle className="status-icon success" />
                      ) : onToggleExcuse ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => onToggleExcuse(student)}
                          disabled={isBusy}
                        >
                          {isBusy
                            ? t("assignments:gradePanel.saving")
                            : t("assignments:gradePanel.excuse")}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {submitting && (
          <div
            className="assignment-grade-progress"
            role="status"
            aria-live="polite"
          >
            <span className="assignment-grade-progress__label">
              {savingLabel}
            </span>
            <div
              className="assignment-grade-progress__track"
              role="progressbar"
              aria-label={savingLabel}
            >
              <div className="assignment-grade-progress__bar" />
            </div>
          </div>
        )}

        {!readOnly && (
          <p className="assignment-grade-hint">
            {t("assignments:gradePanel.excuseHint")}
          </p>
        )}

        {readOnly && (
          <p className="assignment-grade-hint">
            {t("assignments:gradePanel.quizRemarksHint")}
          </p>
        )}

        {(!readOnly || hasEditableQuizRemarks) && (
          <div className="card-footer">
            <button
              type="button"
              className="btn btn-primary"
              onClick={onSave}
              disabled={submitting}
            >
              {submitting
                ? t("assignments:gradePanel.saving", { defaultValue: "Saving…" })
                : readOnly
                  ? t("assignments:gradePanel.saveRemarks")
                  : t("assignments:gradePanel.save")}
            </button>
            {!readOnly && (
              <div className="grade-panel__save-notes">
                <p className="grade-panel__fix" role="status">
                  {invalidCount > 0 &&
                    t("assignments:gradePanel.fixMarks", {
                      count: invalidCount,
                    })}
                </p>
                {willNotify && (
                  <p>{t("assignments:gradePanel.notifyHint")}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};

const AssignmentGradePanel = (props) =>
  props.gradingAssignment ? (
    <GradeDialog key={props.gradingAssignment.id} {...props} />
  ) : null;

export default AssignmentGradePanel;
