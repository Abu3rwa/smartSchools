import { useId } from "react";
import ChoiceList from "../../../../components/student/question/ChoiceList";
import { moveItem, normalizeWireType } from "../utils/skillpathResponses";

/** One question's answer, whatever kind it is. Everything works by tap and by keyboard. */
const AnswerField = ({ item, answer, onChange, missed = [], t }) => {
  const labelId = useId();
  const type = normalizeWireType(item.type);

  if (type === "multiple_choice" || type === "true_false") {
    const options = type === "true_false"
      ? [{ id: "true", text: t("play.true") }, { id: "false", text: t("play.false") }]
      : item.options || [];
    return (
      <ChoiceList
        options={options}
        value={answer}
        onChange={onChange}
        letters={type !== "true_false"}
        missed={missed}
        missedLabel={t("play.markWrong")}
        label={t("play.chooseOne")}
      />
    );
  }

  if (type === "multiple_select") {
    return <ChoiceList options={item.options || []} value={answer} onChange={onChange} multiple label={t("play.chooseMany")} />;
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
