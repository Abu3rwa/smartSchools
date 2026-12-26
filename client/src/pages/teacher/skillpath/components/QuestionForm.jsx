import { useEffect, useId, useRef, useState } from "react";
import { CHOICE_TYPES, LETTERS, fieldsOf, markRight, openForm, removeChoice } from "../utils/questionForm";
import StandardSelect from "./StandardSelect";

const HELPED = ["matching", "ordering", "fill_in_blank", "numeric_response"];

/** Everything about one question, on the page it came from. */
const QuestionForm = ({ question, standards, busy, error, onSave, onCancel, t }) => {
  const [form, setForm] = useState(() => openForm(question));
  const first = useRef(null);
  const id = useId();
  const set = (field) => (event) => setForm((before) => ({ ...before, [field]: event.target.value }));
  const isChoice = CHOICE_TYPES.includes(form.type);

  useEffect(() => { first.current?.focus(); }, []);

  const submit = (event) => {
    event.preventDefault();
    onSave({ standardId: form.standardId || undefined, fields: fieldsOf(form) });
  };

  return (
    <form className="spt-form" onSubmit={submit} aria-label={t("edit.title")}>
      <label className="spt-label">{t("edit.instruction")}
        <input type="text" className="spt-field" dir="auto" value={form.instruction} onChange={set("instruction")} />
      </label>
      <label className="spt-label">{t("edit.question")}
        <textarea ref={first} className="spt-field" rows={2} dir="auto" value={form.prompt} onChange={set("prompt")} required />
      </label>

      {isChoice ? (
        <fieldset className="spt-choices">
          <legend>{t("edit.choices")} <span>{t(form.type === "multiple_select" ? "edit.choicesHelpMany" : "edit.choicesHelp")}</span></legend>
          {form.options.map((option, index) => (
            <div key={index} className="spt-choice">
              <input
                type={form.type === "multiple_select" ? "checkbox" : "radio"}
                name={`${id}-right`}
                checked={form.right.includes(index)}
                aria-label={t("edit.rightChoice", { letter: LETTERS[index] })}
                onChange={() => setForm((before) => markRight(before, index))}
              />
              <input
                type="text"
                className="spt-field"
                dir="auto"
                value={option}
                aria-label={t("edit.choice", { letter: LETTERS[index] })}
                onChange={(event) => setForm((before) => ({
                  ...before,
                  options: before.options.map((text, place) => (place === index ? event.target.value : text))
                }))}
              />
              <button type="button" className="spt-text-button" disabled={form.options.length <= 2} aria-label={t("check.removeLabel", { text: t("edit.choice", { letter: LETTERS[index] }) })} onClick={() => setForm((before) => removeChoice(before, index))}>
                {t("check.remove")}
              </button>
            </div>
          ))}
          {form.options.length < 6 ? (
            <button type="button" className="spt-text-button" onClick={() => setForm((before) => ({ ...before, options: [...before.options, ""] }))}>
              {t("edit.addChoice")}
            </button>
          ) : null}
        </fieldset>
      ) : null}

      {form.type === "true_false" ? (
        <fieldset className="spt-choices">
          <legend>{t("edit.answer")}</legend>
          {["true", "false"].map((value) => (
            <label key={value} className="spt-choice">
              <input type="radio" name={`${id}-right`} checked={form.answer.toLowerCase() === value} onChange={() => setForm((before) => ({ ...before, answer: value }))} />
              {t(`play.${value}`)}
            </label>
          ))}
        </fieldset>
      ) : null}

      {!isChoice && form.type !== "true_false" ? (
        <div className="spt-label">
          <label htmlFor={`${id}-answer`}>{t("edit.answer")}</label>
          <input id={`${id}-answer`} type="text" className="spt-field" dir="auto" value={form.answer} onChange={set("answer")} aria-describedby={HELPED.includes(form.type) ? `${id}-help` : undefined} />
          {HELPED.includes(form.type) ? <span id={`${id}-help`} className="spt-muted">{t(`edit.answerHelp.${form.type}`)}</span> : null}
        </div>
      ) : null}

      <label className="spt-label">{t("edit.standard")}
        <StandardSelect
          standards={standards}
          value={form.standardId}
          onChange={(standardId) => setForm((before) => ({ ...before, standardId }))}
          placeholder={form.standardId ? "" : t("check.chooseStandard")}
        />
      </label>
      <label className="spt-label">{t("edit.passage")}
        <textarea className="spt-field" rows={3} dir="auto" value={form.passage} onChange={set("passage")} />
      </label>
      <label className="spt-label">{t("edit.hint")}
        <input type="text" className="spt-field" dir="auto" value={form.hint} onChange={set("hint")} />
      </label>
      <label className="spt-label">{t("edit.why")}
        <input type="text" className="spt-field" dir="auto" value={form.explanation} onChange={set("explanation")} />
      </label>

      {error ? <p className="spt-error" role="alert">{error}</p> : null}
      <div className="spt-row">
        <button type="submit" className="spt-main-button" disabled={busy}>{t("edit.save")}</button>
        <button type="button" className="spt-button" disabled={busy} onClick={onCancel}>{t("common.cancel")}</button>
      </div>
    </form>
  );
};

export default QuestionForm;
