import { useId } from "react";
import { moveItem, normalizeWireType, toggleId } from "../utils/skillpathResponses";

const Tick = ({ label }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={label} className="skp-mark is-right">
    <path d="M5 13l4 4L19 7" />
  </svg>
);
const Cross = ({ label }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" role="img" aria-label={label} className="skp-mark is-wrong">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

const Choice = ({ text, on, right, missed, locked, onPick, t }) => {
  const state = right ? " is-right" : missed ? " is-missed" : on ? " is-on" : "";
  return (
    <button
      type="button"
      className={`skp-choice${state}`}
      aria-pressed={on}
      disabled={locked || missed}
      onClick={onPick}
    >
      <span dir="auto">{text}</span>
      {right ? <Tick label={t("play.markRight")} /> : null}
      {!right && missed ? <Cross label={t("play.markWrong")} /> : null}
    </button>
  );
};

/** One question's answer, whatever kind it is. Everything works by tap and by keyboard. */
const AnswerField = ({ item, answer, onChange, locked, missed = [], rightId = "", t }) => {
  const labelId = useId();
  const type = normalizeWireType(item.type);

  if (type === "multiple_choice" || type === "true_false") {
    const options = type === "true_false"
      ? [{ id: "true", text: t("play.true") }, { id: "false", text: t("play.false") }]
      : item.options || [];
    return (
      <div className="skp-choices" role="group" aria-label={t("play.chooseOne")}>
        {options.map((option) => (
          <Choice
            key={option.id}
            text={option.text}
            on={answer === option.id}
            right={rightId === option.id}
            missed={missed.includes(option.id)}
            locked={locked}
            onPick={() => onChange(option.id)}
            t={t}
          />
        ))}
      </div>
    );
  }

  if (type === "multiple_select") {
    return (
      <div className="skp-choices" role="group" aria-labelledby={labelId}>
        <p id={labelId} className="skp-help">{t("play.chooseMany")}</p>
        {(item.options || []).map((option) => (
          <Choice
            key={option.id}
            text={option.text}
            on={answer.includes(option.id)}
            locked={locked}
            onPick={() => onChange(toggleId(answer, option.id))}
            t={t}
          />
        ))}
      </div>
    );
  }

  if (type === "matching") {
    const rights = [...new Set(item.matchingRights || [])];
    return (
      <div className="skp-pairs" role="group" aria-labelledby={labelId}>
        <p id={labelId} className="skp-help">{t("play.matchHelp")}</p>
        {(item.matchingLefts || []).map((left) => (
          <div key={left} className="skp-pair">
            <span dir="auto">{left}</span>
            <select
              className="skp-field"
              value={answer[left] || ""}
              disabled={locked}
              aria-label={t("play.matchFor", { left })}
              onChange={(event) => onChange({ ...answer, [left]: event.target.value })}
            >
              <option value="">{t("play.matchChoose")}</option>
              {rights.map((right) => <option key={right} value={right}>{right}</option>)}
            </select>
          </div>
        ))}
      </div>
    );
  }

  if (type === "ordering") {
    const textOf = new Map((item.orderingItems || []).map((entry) => [entry.id, entry.text]));
    return (
      <div role="group" aria-labelledby={labelId}>
        <p id={labelId} className="skp-help">{t("play.orderHelp")}</p>
        <ol className="skp-order">
          {answer.map((entryId, index) => (
            <li key={entryId}>
              <span className="skp-order__place" aria-hidden="true">{index + 1}</span>
              <span className="skp-order__text" dir="auto">{textOf.get(entryId)}</span>
              {locked ? null : (
                <span className="skp-order__moves">
                  <button
                    type="button"
                    aria-label={t("play.moveUp", { text: textOf.get(entryId) })}
                    disabled={index === 0}
                    onClick={() => onChange(moveItem(answer, index, index - 1))}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
                  </button>
                  <button
                    type="button"
                    aria-label={t("play.moveDown", { text: textOf.get(entryId) })}
                    disabled={index === answer.length - 1}
                    onClick={() => onChange(moveItem(answer, index, index + 1))}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const isNumber = type === "numeric_response";
  return (
    <label className="skp-write">
      <span className="skp-help">{t(isNumber ? "play.typeNumber" : "play.typeAnswer")}</span>
      <input
        className="skp-field"
        type="text"
        // Fractions and minus signs are answers too, so the keyboard stays whole.
        inputMode="text"
        dir="auto"
        value={answer}
        disabled={locked}
        maxLength={400}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
};

export default AnswerField;
