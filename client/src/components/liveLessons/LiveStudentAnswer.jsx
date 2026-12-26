import { useEffect, useRef, useState } from "react";
import { useFeatureNamespaces } from "../../i18n/useFeatureNamespaces";
import LiveAnswerReview from "./LiveAnswerReview.jsx";
import { isLiveWrittenKind } from "../../constants/liveLessonQuestionKinds.js";
import FillInBlankAnswerInput from "../assessment/FillInBlankAnswerInput.jsx";
import MatchingAnswerInput from "../assessment/MatchingAnswerInput.jsx";
import MultipleSelectAnswerInput from "../assessment/MultipleSelectAnswerInput.jsx";
import NumericAnswerInput from "../assessment/NumericAnswerInput.jsx";
import OrderingAnswerInput from "../assessment/OrderingAnswerInput.jsx";
import {
  buildLiveAnswerPayload,
  countLiveAnswerWords,
  describeLiveStudentAnswer,
  isLiveAnswerReady,
  liveAnswerDraft,
  liveAnswerQuestion
} from "../../utils/liveLessonStudentAnswer.js";
import "./LiveStudentAnswer.css";

const vibrate = () => {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([120, 60, 120]);
    }
  } catch {
    // Some browsers refuse vibration without a recent tap; the colours still show the mistake.
  }
};

/** True when the released review shows any mistake: a wrong pick, a missed choice or a wrong part. */
const reviewHasMistake = (review) => {
  if (!review) return false;
  if (review.type === "choice") {
    const chosen = new Set(review.chosen || []);
    const correct = new Set(review.correctOptionIds || []);
    return [...chosen].some((id) => !correct.has(id)) || [...correct].some((id) => !chosen.has(id));
  }
  if (review.type === "numeric") return !review.matched;
  return (review.rows || []).some((row) => !(row.matched ?? row.inPlace));
};

/** How one option reads once the answers are released. */
const choiceState = (review, optionId) => {
  if (!review || review.type !== "choice") return "";
  const chosen = (review.chosen || []).includes(optionId);
  const correct = (review.correctOptionIds || []).includes(optionId);
  if (chosen && correct) return "right";
  if (chosen) return "wrong";
  if (correct) return "key";
  return "faded";
};

/**
 * One card, one input per answer kind. Choices are tapped to choose and then submitted, so a
 * mis-tap never sends an answer. Once the teacher releases the answers the card shows the result
 * in place: the student's choice green or red (with a shake and a short vibration when wrong) and
 * the correct answer green and underlined, so the mistake is visible at a glance.
 */
const LiveStudentAnswer = ({
  question,
  answer = null,
  canAnswer = false,
  submitting = false,
  onSubmit,
  review = null,
  revealed = false,
  // In a replay the answer is only checked, never sent to the teacher, so the words change.
  practice = false,
}) => {
  const { t } = useFeatureNamespaces("liveLessonStudent");
  const submitText = submitting
    ? t(practice ? "replay.checking" : "answer.submitting")
    : t(practice ? "replay.check" : "answer.submit");
  const [draft, setDraft] = useState(() => liveAnswerDraft(question, answer));
  const presented = liveAnswerQuestion(question);
  // The presented question carries the resolved kind, so a lesson written before kinds existed
  // still renders its option buttons instead of an empty card.
  const kind = presented.kind;
  const answered = Boolean(answer);
  const locked = !canAnswer || submitting;
  const sent = answered ? describeLiveStudentAnswer(question, answer) : "";
  const words = countLiveAnswerWords(draft);
  const showReview = revealed && Boolean(review);
  const mistake = showReview && reviewHasMistake(review);
  const vibratedRef = useRef(false);

  useEffect(() => {
    if (mistake && !vibratedRef.current) {
      vibratedRef.current = true;
      vibrate();
    }
  }, [mistake]);

  const submit = () => {
    if (!isLiveAnswerReady(question, draft)) return;
    onSubmit(buildLiveAnswerPayload(question, draft));
  };

  const reviewTag = (state) => ({
    right: t("review.yourAnswerCorrect"),
    wrong: t("review.yourAnswer"),
    key: kind === "multi_select" ? t("review.missed") : t("review.correctAnswer"),
  }[state] || "");

  if ((kind === "mcq" || kind === "tf") || (kind === "multi_select" && showReview)) {
    const chosen = answered ? liveAnswerDraft(question, answer) : draft;
    const single = kind !== "multi_select";
    return (
      <div className="live-answer-choices">
        <div className="live-answer-options" role={showReview ? "list" : undefined} aria-label={showReview ? t("review.listLabel") : undefined}>
          {presented.options.map((option) => {
            const state = showReview ? choiceState(review, option.id) : "";
            const selected = !showReview && single && option.id === chosen;
            return (
              <button
                type="button"
                key={option.id}
                role={showReview ? "listitem" : undefined}
                className={`live-answer-option ${selected ? "selected" : ""} ${state ? `review-${state}` : ""}`}
                aria-pressed={showReview ? undefined : selected}
                disabled={showReview || !canAnswer || submitting}
                onClick={() => setDraft(option.id)}
              >
                <span>{state === "right" || state === "key" ? "✓" : state === "wrong" ? "✕" : option.label}</span>
                <span className="live-answer-option-text" dir="auto">{option.text}</span>
                {reviewTag(state) && <em className={`live-answer-review-tag ${state}`}>{reviewTag(state)}</em>}
              </button>
            );
          })}
        </div>
        {single && !showReview && canAnswer && (
          <button
            type="button"
            className="live-answer-submit"
            disabled={submitting || !draft || (answered && draft === liveAnswerDraft(question, answer))}
            onClick={() => onSubmit({ selectedOptionId: draft })}
          >
            {submitText}
          </button>
        )}
        {single && !showReview && canAnswer && !draft && (
          <p className="live-answer-count">{t(practice ? "replay.chooseThenCheck" : "answer.chooseThenSubmit")}</p>
        )}
      </div>
    );
  }

  if (showReview && ["matching", "ordering", "blanks", "numeric"].includes(review.type)) {
    return <LiveAnswerReview review={review} />;
  }

  const input = {
    multi_select: (
      <MultipleSelectAnswerInput question={presented} value={draft} onChange={setDraft} />
    ),
    matching: (
      <MatchingAnswerInput question={presented} value={draft} onChange={setDraft} />
    ),
    ordering: (
      <OrderingAnswerInput question={presented} value={draft} onChange={setDraft} />
    ),
    fill_in_blank: (
      <FillInBlankAnswerInput question={presented} value={draft} onChange={setDraft} />
    ),
    numeric: (
      <NumericAnswerInput question={presented} value={String(draft ?? "")} onChange={setDraft} />
    )
  }[kind];

  return (
    <div className="live-answer-kind">
      {question.guidance && <p className="live-answer-guidance">{question.guidance}</p>}
      {answered ? (
        <>
          <p className="live-answer-given">{sent}</p>
          {isLiveWrittenKind(kind) && !practice && (
            <p className="live-answer-count">
              {t("answer.writtenLater")}
            </p>
          )}
        </>
      ) : (
        <>
          {isLiveWrittenKind(kind) ? (
            <fieldset className="live-answer-body" disabled={locked}>
              <textarea
                className="live-answer-written"
                dir="auto"
                rows={5}
                maxLength={4000}
                value={draft}
                placeholder={t("answer.writeHere")}
                onChange={(event) => setDraft(event.target.value)}
              />
              <p className="live-answer-count">
                {t("answer.wordCount", { count: words })}
                {question.minWords ? t("answer.atLeast", { count: question.minWords }) : ""}
                {question.maxWords ? t("answer.atMost", { count: question.maxWords }) : ""}
              </p>
            </fieldset>
          ) : (
            // A disabled fieldset is the only way to still these shared inputs: they serve the
            // practice flows, where the student always answers, so they take no disabled prop.
            <fieldset className="live-answer-body" disabled={locked}>
              {input || (
                <p className="live-answer-given">
                  {t("answer.notOpen")}
                </p>
              )}
            </fieldset>
          )}
          <button
            type="button"
            className="live-answer-submit"
            disabled={!canAnswer || submitting || !isLiveAnswerReady(question, draft)}
            onClick={submit}
          >
            {submitText}
          </button>
        </>
      )}
    </div>
  );
};

export default LiveStudentAnswer;
