import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  readingLevelTargets,
  readingOwnerName,
  readingQuestionCounts,
} from "../ReadingTextsListPage/readingTablePresentation.js";
import StudentWork from "./StudentWork.jsx";
import { EVIDENCE_USES, evidenceUseOf, publishStateOf } from "./workspaceModel.js";

const FluencyReportPanel = lazy(() => import("../ReadingAssignmentsPage/FluencyReportPanel.jsx"));

function ReadingHeader({ row, canManage, assigning, editorLoading, onEdit, onShare, onDelete, onAssign, formatDate }) {
  const { t } = useTranslation(["reading"]);
  const { text, inLibrary } = row;
  const levels = readingLevelTargets(text);
  const { objective, thinking } = readingQuestionCounts(text);
  const mine = inLibrary && canManage(text);
  const owner = readingOwnerName(text);

  const facts = [text.subjectArea || t("reading:texts.noSubjectSpecified")];
  if (inLibrary) {
    if (text.originalComplexity != null) {
      facts.push(t("reading:workspace.level", { level: text.originalComplexity }));
    }
    facts.push(levels.length > 0
      ? t("reading:texts.levelList", { levels: levels.join(", ") })
      : t("reading:texts.singleLevel"));
    facts.push(objective ? t("reading:texts.questionCount", { total: objective }) : t("reading:texts.noQuestions"));
    if (thinking > 0) facts.push(t("reading:texts.openEndedCount", { total: thinking }));
    facts.push(text.isShared ? t("reading:texts.sharedShort") : t("reading:texts.private"));
    if (!mine && owner) facts.push(t("reading:texts.byAuthor", { name: owner }));
    if (text.createdAt) facts.push(t("reading:workspace.addedOn", { date: formatDate(text.createdAt) }));
  }

  return (
    <header className="rw-detail-header">
      <div>
        <h2>{text.title || "—"}</h2>
        <p className="rw-muted">{facts.join(" · ")}</p>
        {(text.topicTags || []).length > 0 && (
          <p className="rw-labels">{text.topicTags.map((tag) => <em key={tag}>{tag}</em>)}</p>
        )}
      </div>
      {inLibrary && (
        <div className="rw-actions">
          {mine && (
            <>
              <button type="button" className="rw-btn" disabled={editorLoading} onClick={() => onEdit(text)}>
                {t("reading:texts.editReading")}
              </button>
              <button type="button" className="rw-btn" onClick={() => onShare(text)}>
                {text.isShared ? t("reading:texts.stopSharing") : t("reading:workspace.share")}
              </button>
              <button type="button" className="rw-btn is-danger" onClick={() => onDelete(text)}>
                {t("reading:texts.deleteReading")}
              </button>
            </>
          )}
          {!assigning && (
            <button type="button" className="rw-btn is-primary" onClick={onAssign}>
              {t("reading:texts.assign")}
            </button>
          )}
        </div>
      )}
    </header>
  );
}

function AssignmentStrip({ row, results, canChange, onRemove, onPublish, onEvidenceUse, formatDate, formatDateTime }) {
  const { t } = useTranslation(["reading"]);
  const [busy, setBusy] = useState("");
  const { assignment, removed } = row;
  const publish = publishStateOf(assignment);
  const title = row.text.title || "—";
  const done = results?.totals.completed ?? row.done;
  const total = results?.totals.assigned ?? row.total;
  const average = results ? results.totals.averagePercent : row.average;

  const remove = async () => {
    if (!window.confirm(t("reading:assignments.removeConfirm", { title }))) return;
    setBusy("remove");
    if (await onRemove(assignment._id)) toast.success(t("reading:assignments.removeSuccess"));
    setBusy("");
  };

  const togglePublish = async () => {
    const publishing = publish === "unpublished";
    if (!publishing && !window.confirm(t("reading:assignments.publish.unpublishConfirm", { title }))) return;
    setBusy("publish");
    const result = await onPublish(assignment._id, publishing);
    setBusy("");
    if (result.ok) {
      toast.success(t(publishing
        ? "reading:assignments.publish.publishSuccess"
        : "reading:assignments.publish.unpublishSuccess"));
    } else {
      toast.error(result.message || t("reading:assignments.publish.publishFailed"));
    }
  };

  const evidenceUse = evidenceUseOf(assignment);
  const changeEvidenceUse = async (next) => {
    // Work handed in already moves with the choice, so reported levels can change.
    if (done > 0 && !window.confirm(t(`reading:evidence.confirm.${next}`, { title }))) return;
    setBusy("evidence");
    const result = await onEvidenceUse(assignment._id, next);
    setBusy("");
    if (result.ok) toast.success(t("reading:evidence.saved"));
    else toast.error(result.message || t("reading:evidence.failed"));
  };

  const status = removed
    ? t("reading:workspace.removedShort")
    : publish === "scheduled"
      ? t("reading:assignments.publish.scheduledFor", { date: formatDateTime(assignment.publishAt) })
      : t(`reading:assignments.publish.${publish}`);

  return (
    <div className="rw-strip">
      <dl>
        <div>
          <dt>{t("reading:assignments.columns.class")}</dt>
          <dd>{row.className || t("reading:assignments.multipleClasses")}</dd>
        </div>
        <div>
          <dt>{t("reading:assignments.columns.submitted")}</dt>
          <dd>{t("reading:assignments.ofTotal", { done, total })}</dd>
        </div>
        <div>
          <dt>{t("reading:assignments.columns.average")}</dt>
          <dd>{average === null ? "—" : `${average}%`}</dd>
        </div>
        <div>
          <dt>{t("reading:assignments.columns.due")}</dt>
          <dd>{formatDate(assignment.dueDate)}</dd>
        </div>
        <div>
          <dt>{t("reading:workspace.status")}</dt>
          <dd>{status}</dd>
        </div>
        <div>
          <dt>{t("reading:evidence.label")}</dt>
          <dd>
            {canChange ? (
              <select
                className="rw-input rw-evidence"
                aria-label={t("reading:evidence.label")}
                value={evidenceUse}
                disabled={Boolean(busy)}
                onChange={(event) => changeEvidenceUse(event.target.value)}
              >
                {EVIDENCE_USES.map((use) => (
                  <option key={use} value={use}>{t(`reading:evidence.${use}`)}</option>
                ))}
              </select>
            ) : t(`reading:evidence.${evidenceUse}`)}
          </dd>
        </div>
      </dl>
      {!removed && canChange && (
        <div className="rw-actions">
          <button type="button" className="rw-btn" disabled={Boolean(busy)} onClick={togglePublish}>
            {publish === "unpublished"
              ? t("reading:assignments.publish.publish")
              : t("reading:assignments.publish.unpublish")}
          </button>
          <button type="button" className="rw-btn is-danger" disabled={Boolean(busy)} onClick={remove}>
            {t("reading:assignments.removeAssignment")}
          </button>
        </div>
      )}
      {assignment.instructions && <p className="rw-note">{assignment.instructions}</p>}
      {assignment.readingGate?.enabled && <p className="rw-muted">{t("reading:assignments.gateOn")}</p>}
      {removed && <p className="rw-note">{t("reading:assignments.removedNotice")}</p>}
    </div>
  );
}

function AssignmentWork({
  row, entry, canChange, view, studentId, ensureResults, loadResults, onRemove, onPublish, onEvidenceUse,
  onTab, onStudent, onBusyChange, formatDate, formatTime, formatDateTime, formatDueDate,
}) {
  const { t } = useTranslation(["reading"]);
  const id = row.assignmentId;
  const results = entry?.data;

  useEffect(() => {
    ensureResults(id);
  }, [id, ensureResults]);

  const fluency = Boolean(results?.assignment?.fluency?.enabled);
  const aloud = fluency && view === "aloud";

  return (
    <>
      <AssignmentStrip
        row={row}
        results={results}
        canChange={canChange}
        onRemove={onRemove}
        onPublish={onPublish}
        onEvidenceUse={onEvidenceUse}
        formatDate={formatDueDate}
        formatDateTime={formatDateTime}
      />
      <div className="rw-tabs" role="tablist" aria-label={t("reading:assignments.tabs.label")}>
        <button type="button" role="tab" aria-selected={!aloud} onClick={() => onTab("")}>
          {t("reading:workspace.studentWork")}
        </button>
        {fluency && (
          <button type="button" role="tab" aria-selected={aloud} onClick={() => onTab("aloud")}>
            {t("reading:workspace.readingAloud")}
          </button>
        )}
      </div>

      {aloud ? (
        <div className="rw-fluency">
          <Suspense fallback={<div className="rw-skeleton rw-skeleton-block" />}>
            <FluencyReportPanel key={id} assignmentId={id} onBusyChange={onBusyChange} />
          </Suspense>
        </div>
      ) : results ? (
        <StudentWork
          key={id}
          results={results}
          studentId={studentId}
          onView={onStudent}
          onBack={() => onStudent("")}
          formatDate={formatDate}
          formatTime={formatTime}
        />
      ) : entry?.failed ? (
        <div className="rw-empty" role="alert">
          <p>{entry.message || t("reading:workspace.loadFailed")}</p>
          <button type="button" className="rw-btn" onClick={() => loadResults(id)}>
            {t("reading:workspace.tryAgain")}
          </button>
        </div>
      ) : (
        <div aria-busy="true">
          {[0, 1, 2, 3].map((index) => <div key={index} className="rw-skeleton rw-skeleton-line" />)}
        </div>
      )}
    </>
  );
}

export default function ReadingDetail({ row, assignForm, onAssign, header, work }) {
  const { t } = useTranslation(["reading"]);
  return (
    <>
      <ReadingHeader row={row} assigning={Boolean(assignForm)} onAssign={onAssign} {...header} />
      {assignForm || (row.assignment ? (
        <AssignmentWork row={row} {...work} />
      ) : (
        <div className="rw-empty">
          <p>{t("reading:workspace.notAssignedHint")}</p>
          <button type="button" className="rw-btn is-primary" onClick={onAssign}>
            {t("reading:texts.assign")}
          </button>
        </div>
      ))}
    </>
  );
}
