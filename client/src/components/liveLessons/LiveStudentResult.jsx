import { useFeatureNamespaces } from "../../i18n/useFeatureNamespaces";
import "./LiveStudentAnswer.css";

/**
 * Under the student's answer once the teacher releases the results: whether it was right, the
 * marks earned and the teacher's explanation, so the student sees why straight away.
 */
export default function LiveStudentResult({
  answered,
  isCorrect,
  marks,
  explanation,
  partly: partlyCorrect = false,
  pendingLabel = "",
}) {
  const { t } = useFeatureNamespaces("liveLessonStudent");
  const hasMarks = marks && Number.isFinite(Number(marks.earned)) && Number.isFinite(Number(marks.max));
  const partly = partlyCorrect
    || (hasMarks && Number(marks.earned) > 0 && Number(marks.earned) < Number(marks.max));
  let tone = "neutral";
  let headline = t("result.notAnswered");
  if (answered) {
    if (isCorrect === true) {
      tone = "correct";
      headline = t("result.correct");
    } else if (isCorrect === false) {
      tone = "wrong";
      headline = partly ? t("result.partly") : t("result.wrong");
    } else {
      headline = pendingLabel || t("result.pending");
    }
  }
  if (!answered && !explanation) return null;

  return (
    <div className={`live-result-box ${tone}`} role="status">
      <div className="live-result-head">
        <span>{headline}</span>
        {answered && hasMarks && (
          <span className="live-result-marks">
            {t("result.marks", { earned: marks.earned, max: marks.max })}
          </span>
        )}
      </div>
      {explanation && (
        <p className="live-result-explanation" dir="auto">
          <strong>{t("result.explanation")}: </strong>
          {explanation}
        </p>
      )}
    </div>
  );
}
