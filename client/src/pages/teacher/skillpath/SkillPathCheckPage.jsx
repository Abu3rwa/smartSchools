import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import skillpathService from "../../../services/skillpathService";
import { skillpathError } from "../../skillpath/utils/skillpathErrors";
import ProblemCard from "./components/ProblemCard";
import QuestionForm from "./components/QuestionForm";
import QuestionLine from "./components/QuestionLine";
import { groupByStandard } from "./utils/questionForm";
import { classLabel } from "./utils/teachingScope";
import "../../../styles/greenPages.css";
import "./skillpathTeacher.css";

const Chevron = ({ open }) => (
  <svg className={`spt-chevron${open ? " is-open" : ""}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
);

const SkillPathCheckPage = () => {
  const { draftId } = useParams();
  const { t, i18n } = useFeatureNamespaces(["skillpath"]);
  const navigate = useNavigate();
  const { state } = useLocation();
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [rowError, setRowError] = useState({ rowId: "", text: "" });
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState("");
  const [published, setPublished] = useState(null);
  const [discarding, setDiscarding] = useState(false);
  const doneHeading = useRef(null);
  const homePath = draft ? `/portal/skillpath-studio?class=${draft.classId}&subject=${draft.subjectId}` : "/portal/skillpath-studio";

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await skillpathService.getDraft(draftId);
      setDraft(data.draft);
      return data.draft;
    } catch (failure) {
      setError(skillpathError(t, i18n, failure, "errors.loadTeach"));
      return null;
    }
  }, [draftId, t, i18n]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (published) doneHeading.current?.focus(); }, [published]);

  // Someone else, or another tab, changed the list: show the newest one.
  const onStale = async (failure) => {
    if (failure?.response?.status !== 409) return false;
    await load();
    return true;
  };

  const changeRow = async (row, change) => {
    setBusy(row.rowId);
    setRowError({ rowId: "", text: "" });
    try {
      const data = await skillpathService.changeDraftRow(draftId, row.rowId, change);
      setDraft(data.draft);
      return true;
    } catch (failure) {
      await onStale(failure);
      setRowError({ rowId: row.rowId, text: skillpathError(t, i18n, failure) });
      return false;
    } finally {
      setBusy("");
    }
  };

  const runOnAll = async (key, work) => {
    setBusy(key);
    setError("");
    try {
      return await work();
    } catch (failure) {
      await onStale(failure);
      setError(skillpathError(t, i18n, failure));
      return null;
    } finally {
      setBusy("");
    }
  };

  const publish = async () => {
    const data = await runOnAll("publish", () => skillpathService.publishDraft(draftId, draft.publishCount));
    if (!data) return;
    setDraft(data.draft);
    setPublished({ count: data.published, already: data.already });
    window.scrollTo?.({ top: 0 });
  };

  const acceptAll = async () => {
    const data = await runOnAll("accept", () => skillpathService.acceptSuggestions(draftId));
    if (data) setDraft(data.draft);
  };

  const discard = async () => {
    const data = await runOnAll("discard", () => skillpathService.discardDraft(draftId));
    setDiscarding(false);
    if (data) navigate(homePath);
  };

  if (!draft) {
    return (
      <div className="spt-page" dir={i18n.dir()}>
        <Link className="spt-link" to="/portal/skillpath-studio">{t("check.back")}</Link>
        {error ? (
          <div className="spt-row">
            <p className="spt-error" role="alert">{error}</p>
            <button type="button" className="spt-button" onClick={load}>{t("common.retry")}</button>
          </div>
        ) : <p role="status">{t("common.loading")}</p>}
      </div>
    );
  }

  const { problems, ready, standards } = draft;
  const suggested = problems.filter((row) => row.suggestedStandardId && row.problems.some((problem) => problem.kind === "standard")).length;
  const groups = groupByStandard(ready, standards);
  const openGroup = open === null ? groups[0]?.standard._id : open;
  const nothingLeft = problems.length === 0 && ready.length === 0;
  const className = classLabel({ name: draft.className, section: draft.section });
  const subject = i18n.language?.startsWith("ar") && draft.subjectNameAr ? draft.subjectNameAr : draft.subjectName;

  let barText = t("check.barAll");
  if (ready.length === 0) barText = t("check.barNone");
  else if (problems.length > 0) barText = t("check.barSome");

  return (
    <div className="spt-page spt-page--narrow" dir={i18n.dir()}>
      <header>
        <Link className="spt-link" to={homePath}>{t("check.back")}</Link>
        <h1>{t(published && nothingLeft ? "check.done" : "check.title")}</h1>
        <p className="spt-muted" dir="auto">{t("check.for", { title: draft.title, class: className, subject })}</p>
        {draft.leftOut > 0 ? <p className="spt-muted">{t("check.leftOut", { count: draft.leftOut })}</p> : null}
        {state?.reopened && !published ? <p className="spt-muted" role="status">{t("check.reopened")}</p> : null}
      </header>

      {published ? (
        <section className="spt-done">
          <div>
            <h2 ref={doneHeading} tabIndex={-1}>{t("check.published", { count: published.count })}</h2>
            <p>{published.already ? t("check.already") : t("check.publishedHelp", { class: className })}</p>
            {problems.length > 0 ? <p>{t("check.stillWaiting", { count: problems.length })}</p> : null}
          </div>
          <Link className="spt-main-button" to={homePath}>{t("check.doneButton")}</Link>
        </section>
      ) : null}
      {error ? <p className="spt-error" role="alert">{error}</p> : null}
      {nothingLeft && !published ? <p className="spt-card">{t("check.empty")}</p> : null}

      {problems.length > 0 ? (
        <section className="spt-stack" aria-labelledby="spt-fix">
          <div className="spt-head">
            <h2 id="spt-fix" aria-live="polite">{t("check.need", { count: problems.length })}</h2>
            {suggested > 1 ? (
              <button type="button" className="spt-text-button" disabled={Boolean(busy)} onClick={acceptAll}>{t("check.acceptAll", { count: suggested })}</button>
            ) : null}
          </div>
          {problems.map((row) => (
            <ProblemCard
              key={row.rowId}
              row={row}
              standards={standards}
              busy={Boolean(busy)}
              error={rowError.rowId === row.rowId ? rowError.text : ""}
              onChange={(change) => changeRow(row, change)}
              t={t}
            />
          ))}
        </section>
      ) : null}

      {ready.length > 0 ? (
        <section className="spt-stack" aria-labelledby="spt-ready">
          <h2 id="spt-ready" aria-live="polite">{t("check.ready", { count: ready.length })}</h2>
          <div className="spt-groups">
            {groups.map(({ standard, rows }) => {
              const isOpen = openGroup === standard._id;
              return (
                <div key={standard._id}>
                  <button type="button" className="spt-group" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : standard._id)}>
                    <Chevron open={isOpen} />
                    <span className="spt-group__name"><strong dir="auto">{standard.name}</strong> <span className="spt-code" dir="ltr">{standard.code}</span></span>
                    <span>{t("questions", { count: rows.length })}</span>
                  </button>
                  {isOpen ? (
                    <div className="spt-group__body">
                      {rows.map((row) => (editing === row.rowId ? (
                        <QuestionForm
                          key={row.rowId}
                          question={row}
                          standards={standards}
                          busy={Boolean(busy)}
                          error={rowError.rowId === row.rowId ? rowError.text : ""}
                          onSave={async (change) => { if (await changeRow(row, change)) setEditing(""); }}
                          onCancel={() => setEditing("")}
                          t={t}
                        />
                      ) : (
                        <QuestionLine
                          key={row.rowId}
                          question={row}
                          busy={Boolean(busy)}
                          onEdit={() => setEditing(row.rowId)}
                          onRemove={() => changeRow(row, { action: "remove" })}
                          t={t}
                        />
                      )))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {!nothingLeft ? (
        <>
          <p className="spt-row spt-muted">
            {t("check.saved")}
            <button type="button" className="spt-text-button is-quiet" disabled={Boolean(busy)} onClick={() => setDiscarding(true)}>{t("check.discard")}</button>
          </p>
          <div className="spt-publish">
            <p>{barText}</p>
            <button type="button" className="spt-main-button" disabled={ready.length === 0 || Boolean(busy)} onClick={publish}>
              {busy === "publish" ? t("check.publishing") : t("check.publish", { count: ready.length })}
            </button>
          </div>
        </>
      ) : null}

      <ConfirmDialog
        open={discarding}
        title={t("check.discard")}
        message={t("check.confirmDiscard")}
        confirmLabel={t("check.discard")}
        cancelLabel={t("common.cancel")}
        closeLabel={t("common.close")}
        busy={busy === "discard"}
        onConfirm={discard}
        onCancel={() => setDiscarding(false)}
        tone="danger"
      />
    </div>
  );
};

export default SkillPathCheckPage;
