import { useState } from "react";
import { Link } from "react-router-dom";
import skillpathService from "../../../../services/skillpathService";
import { skillpathError } from "../../../skillpath/utils/skillpathErrors";

const SHOWN = 4;

const FinishedWork = ({ scope, work, failed, onAdded, t, i18n }) => {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);

  const add = async (entry) => {
    setBusy(entry.workId);
    setError("");
    try {
      const { draft } = await skillpathService.addFinishedWork({ ...scope, kind: entry.kind, workId: entry.workId });
      onAdded(draft);
    } catch (failure) {
      setError(skillpathError(t, i18n, failure));
      setBusy("");
    }
  };

  const metaOf = (entry) => [
    t(`teach.types.${entry.type}`),
    entry.kind === "google_form" ? t("teach.kinds.google_form") : "",
    t("questions", { count: entry.questions }),
    entry.leftOut > 0 ? t("teach.leftOut", { count: entry.leftOut }) : ""
  ].filter(Boolean).join(" · ");

  const rows = all ? work || [] : (work || []).slice(0, SHOWN);
  return (
    <section className="spt-card" aria-labelledby="spt-finished">
      <h2 id="spt-finished">{t("teach.finished")}</h2>
      <p className="spt-muted">{t("teach.finishedHelp")}</p>
      {error || failed ? <p className="spt-error" role="alert">{error || t("errors.loadTeach")}</p> : null}
      {!work && !failed ? <p role="status">{t("common.loading")}</p> : null}
      {work && work.length === 0 ? <p className="spt-muted spt-empty">{t("teach.finishedNone")}</p> : null}
      <ul className="spt-list">
        {rows.map((entry) => (
          <li key={`${entry.kind}:${entry.workId}`}>
            <div>
              <div className="spt-strong" dir="auto">{entry.title}</div>
              <div className="spt-muted">{metaOf(entry)}</div>
            </div>
            {!entry.draftId ? (
              <button type="button" className="spt-button" disabled={Boolean(busy)} aria-label={t("teach.addLabel", { title: entry.title })} onClick={() => add(entry)}>
                {t("teach.addOne")}
              </button>
            ) : null}
            {entry.draftId && entry.waiting > 0 ? (
              <Link className="spt-link" to={`/portal/skillpath-studio/check/${entry.draftId}`} aria-label={t("teach.reviewLabel", { title: entry.title })}>
                {t("teach.review")}
              </Link>
            ) : null}
            {entry.draftId && entry.waiting === 0 ? <span className="spt-muted spt-strong">{t("teach.added")}</span> : null}
          </li>
        ))}
      </ul>
      {!all && work?.length > SHOWN ? (
        <button type="button" className="spt-text-button" onClick={() => setAll(true)}>{t("teach.showAll")}</button>
      ) : null}
    </section>
  );
};

export default FinishedWork;
