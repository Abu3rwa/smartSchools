import { answerWords } from "../utils/questionForm";

const QuestionLine = ({ question, busy, onEdit, onRemove, t }) => {
  const text = question.prompt || t("check.noText");
  return (
    <div className="spt-question">
      <div>
        <div className="spt-question__text" dir="auto">{text}</div>
        {question.fromClass ? <div className="spt-muted">{t("teach.fromClass", { name: question.fromClass })}</div> : null}
        <div className="spt-answer">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7" /></svg>
          <span className="gp-sr-only">{t("edit.answer")}: </span>
          <span dir="auto">{answerWords(question, t)}</span>
        </div>
      </div>
      {question.canChange === false ? null : <div className="spt-row">
        <button type="button" className="spt-text-button" disabled={busy} aria-label={t("check.editLabel", { text })} onClick={onEdit}>{t("check.edit")}</button>
        <button type="button" className="spt-text-button is-quiet" disabled={busy} aria-label={t("check.removeLabel", { text })} onClick={onRemove}>{t("check.remove")}</button>
      </div>}
    </div>
  );
};

export default QuestionLine;
