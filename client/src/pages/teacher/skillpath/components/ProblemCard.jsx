import { useState } from "react";
import { fixFor, standardChoices } from "../utils/questionForm";
import QuestionForm from "./QuestionForm";
import StandardSelect from "./StandardSelect";

const TITLES = {
  standard: "check.whichStandard",
  choice: "check.pickAnswer",
  true_false: "check.pickAnswer",
  write: "check.writeAnswer",
  duplicate: "check.duplicate",
  edit: "check.fixIt"
};

/** One waiting question, with the shortest fix first. */
const ProblemCard = ({ row, standards, busy, error, onChange, t }) => {
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [written, setWritten] = useState("");
  const fix = fixFor(row);
  const text = row.prompt || t("check.noText");
  const { best, others } = standardChoices(row, standards);
  // Said out loud only where the title does not already say it.
  const reason = ["edit", "write"].includes(fix) || (fix === "choice" && row.problems[0].code === "not_an_option")
    ? t(`check.reasons.${row.problems[0].code}`)
    : "";

  if (editing) {
    return (
      <article className="spt-problem">
        <QuestionForm
          question={row}
          standards={standards}
          busy={busy}
          error={error}
          onSave={async (change) => { if (await onChange(change)) setEditing(false); }}
          onCancel={() => setEditing(false)}
          t={t}
        />
      </article>
    );
  }

  return (
    <article className="spt-problem">
      <p className="spt-problem__title">{t(TITLES[fix])}</p>
      <p className="spt-problem__text" dir="auto">{text}</p>
      {reason ? <p className="spt-muted">{reason}</p> : null}
      {error ? <p className="spt-error" role="alert">{error}</p> : null}
      <div className="spt-row">
        {fix === "standard" ? (
          <>
            {best ? (
              <button type="button" className="spt-button is-best" disabled={busy} onClick={() => onChange({ standardId: best._id })}>
                <span dir="auto">{t("check.bestMatch", { name: best.name })}</span>
              </button>
            ) : null}
            {others.map((standard) => (
              <button key={standard._id} type="button" className="spt-button" disabled={busy} onClick={() => onChange({ standardId: standard._id })}>
                <span dir="auto">{standard.name}</span>
              </button>
            ))}
            {picking ? (
              <StandardSelect
                standards={standards}
                value=""
                label={t("check.chooseStandard")}
                placeholder={t("check.chooseStandard")}
                onChange={(standardId) => { if (standardId) onChange({ standardId }); }}
              />
            ) : (
              <button type="button" className="spt-button" disabled={busy} onClick={() => setPicking(true)}>{t("check.another")}</button>
            )}
          </>
        ) : null}
        {fix === "choice" ? row.options.map((option, index) => (
          <button key={`${index}:${option}`} type="button" className="spt-button" disabled={busy} onClick={() => onChange({ fields: { type: "multiple_choice", answer: option } })}>
            <span dir="auto">{option}</span>
          </button>
        )) : null}
        {fix === "true_false" ? ["true", "false"].map((value) => (
          <button key={value} type="button" className="spt-button" disabled={busy} onClick={() => onChange({ fields: { type: "true_false", answer: value } })}>
            {t(`play.${value}`)}
          </button>
        )) : null}
        {fix === "write" ? (
          <form className="spt-row" onSubmit={(event) => { event.preventDefault(); if (written.trim()) onChange({ fields: { answer: written.trim() } }); }}>
            <input type="text" className="spt-field" dir="auto" value={written} aria-label={t("edit.answer")} onChange={(event) => setWritten(event.target.value)} />
            <button type="submit" className="spt-button is-best" disabled={busy || !written.trim()}>{t("check.setAnswer")}</button>
          </form>
        ) : null}
        {fix === "duplicate" ? (
          <>
            <button type="button" className="spt-button is-best" disabled={busy} onClick={() => onChange({ action: "remove" })}>{t("check.leaveOut")}</button>
            <button type="button" className="spt-button" disabled={busy} onClick={() => onChange({ action: "keep" })}>{t("check.keepBoth")}</button>
          </>
        ) : null}
        {fix === "edit" ? (
          <button type="button" className="spt-button is-best" disabled={busy} aria-label={t("check.editLabel", { text })} onClick={() => setEditing(true)}>{t("check.edit")}</button>
        ) : null}
      </div>
      <div className="spt-row spt-problem__more">
        {fix !== "edit" ? (
          <button type="button" className="spt-text-button" disabled={busy} aria-label={t("check.editLabel", { text })} onClick={() => setEditing(true)}>{t("check.edit")}</button>
        ) : null}
        {fix !== "duplicate" ? (
          <button type="button" className="spt-text-button is-quiet" disabled={busy} aria-label={t("check.removeLabel", { text })} onClick={() => onChange({ action: "remove" })}>{t("check.remove")}</button>
        ) : null}
        {row.line ? <span className="spt-muted">{t("check.line", { line: row.line })}</span> : null}
      </div>
    </article>
  );
};

export default ProblemCard;
