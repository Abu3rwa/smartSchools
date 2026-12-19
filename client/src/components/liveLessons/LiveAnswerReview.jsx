import { useFeatureNamespaces } from "../../i18n/useFeatureNamespaces";
import "./LiveStudentAnswer.css";

/**
 * The released answer for matching, ordering, fill-in-the-blank and numeric questions, shown
 * where the answer was given: each part green when right, red when wrong, with the fix under it.
 */
export default function LiveAnswerReview({ review }) {
  const { t } = useFeatureNamespaces("liveLessonStudent");
  if (!review) return null;

  if (review.type === "numeric") {
    return (
      <div className="live-answer-review" aria-label={t("review.listLabel")}>
        <p className="live-answer-review-inline">
          <span className={`live-answer-review-value ${review.matched ? "right" : "wrong"}`} dir="auto">
            {review.given || t("review.noAnswer")}
          </span>
          {!review.matched && review.correct && (
            <span className="live-answer-review-fix" dir="auto">{t("review.correctNumber", { text: review.correct })}</span>
          )}
        </p>
      </div>
    );
  }

  const rows = (review.rows || []).map((row, index) => {
    if (review.type === "matching") {
      return {
        key: `${row.statement}-${index}`,
        ok: row.matched,
        lead: row.statement,
        text: row.chosen || t("review.noAnswer"),
        fix: row.matched ? "" : t("review.correctMatch", { text: row.correct || "" }),
      };
    }
    if (review.type === "ordering") {
      return {
        key: `${row.text}-${index}`,
        ok: row.inPlace,
        lead: String(row.position),
        text: row.text,
        fix: row.inPlace ? "" : t("review.goesAt", { position: row.correctPosition }),
      };
    }
    return {
      key: row.id || String(index),
      ok: row.matched,
      lead: String(index + 1),
      text: row.given || t("review.noAnswer"),
      fix: row.matched ? "" : t("review.correctWord", { text: row.correct || "" }),
    };
  });

  return (
    <ul className="live-answer-review" aria-label={t("review.listLabel")}>
      {rows.map((row) => (
        <li key={row.key} className={`live-answer-review-row ${row.ok ? "right" : "wrong"}`}>
          <span className="live-answer-review-mark" aria-hidden="true">{row.ok ? "✓" : "✕"}</span>
          <span className="live-answer-review-lead" dir="auto">{row.lead}</span>
          <span className="live-answer-review-text" dir="auto">{row.text}</span>
          <span className="sr-only-live">{row.ok ? t("review.yourAnswerCorrect") : t("review.notCorrect")}</span>
          {row.fix && <span className="live-answer-review-fix" dir="auto">{row.fix}</span>}
        </li>
      ))}
    </ul>
  );
}
