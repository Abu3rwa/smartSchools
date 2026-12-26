import { useEffect, useRef, useState } from "react";
import { copyText } from "../../../../utils/copyText";
import { downloadBlob } from "../../../../utils/downloadBlob";
import skillpathService from "../../../../services/skillpathService";
import { skillpathError } from "../../../skillpath/utils/skillpathErrors";
import { readTextFile } from "../../../../utils/questionCsvTable";

const UploadIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" />
  </svg>
);

/**
 * One place to drop a file, and one prompt for a teacher who has none. With a
 * skill chosen on the page, the prompt asks for that skill only.
 */
const AddQuestions = ({ scope, skill = null, disabled, onAdded, t, i18n }) => {
  const heading = useRef(null);
  const picker = useRef(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState({ copied: false, text: "" });

  useEffect(() => {
    if (!skill) return;
    heading.current?.scrollIntoView({ block: "center" });
    heading.current?.focus({ preventScroll: true });
  }, [skill]);

  const add = async (file) => {
    if (!file || busy) return;
    setError("");
    if (!/\.csv$/i.test(file.name)) {
      setError(t("errors.codes.NOT_A_CSV"));
      return;
    }
    setBusy(true);
    try {
      const { draft, reopened } = await skillpathService.addCsv({ ...scope, fileName: file.name, content: await readTextFile(file) });
      onAdded(draft, reopened);
    } catch (failure) {
      setError(skillpathError(t, i18n, failure));
      setBusy(false);
    }
  };

  const copyPrompt = async () => {
    setError("");
    try {
      const { prompt: text } = await skillpathService.getPrompt({ ...scope, ...(skill ? { standardId: skill._id } : {}) });
      const copied = await copyText(text);
      setPrompt({ copied, text: copied ? "" : text });
    } catch (failure) {
      setError(skillpathError(t, i18n, failure));
    }
  };

  const template = async () => {
    setError("");
    try {
      downloadBlob(await skillpathService.downloadTemplate(scope), "skillpath-questions.csv");
    } catch (failure) {
      setError(skillpathError(t, i18n, failure));
    }
  };

  const drop = (event) => {
    event.preventDefault();
    setOver(false);
    if (!disabled) add(event.dataTransfer.files?.[0]);
  };

  return (
    <section
      className={`spt-drop${over ? " is-over" : ""}`}
      aria-labelledby="spt-add"
      aria-busy={busy}
      onDragOver={(event) => { event.preventDefault(); if (!disabled) setOver(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(false); }}
      onDrop={drop}
    >
      <h2 id="spt-add" ref={heading} tabIndex={-1}>{t("teach.add")}</h2>
      {skill ? <p className="spt-strong" dir="auto">{t("teach.addFor", { name: skill.name })}</p> : null}
      <p>{t("teach.addHelp")}</p>
      <div className="spt-row">
        <button type="button" className="spt-main-button" disabled={disabled || busy} onClick={() => picker.current?.click()}>
          <UploadIcon />
          {t(busy ? "teach.reading" : "teach.choose")}
        </button>
        <input
          ref={picker}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => { add(event.target.files?.[0]); event.target.value = ""; }}
        />
        <button type="button" className="spt-text-button" onClick={template}>{t("teach.template")}</button>
      </div>
      {error ? <p className="spt-error" role="alert">{error}</p> : null}
      <div className="spt-prompt">
        <p><strong>{t("teach.noQuestions")}</strong> {t("teach.promptHelp")}</p>
        <button type="button" className="spt-button" disabled={disabled} onClick={copyPrompt}>
          <span aria-live="polite">{t(prompt.copied ? "teach.promptCopied" : "teach.copyPrompt")}</span>
        </button>
      </div>
      {prompt.text ? (
        <label className="spt-label">{t("teach.promptShown")}
          <textarea className="spt-field" rows={6} readOnly value={prompt.text} onFocus={(event) => event.target.select()} />
        </label>
      ) : null}
    </section>
  );
};

export default AddQuestions;
