import { useTranslation } from 'react-i18next';
import { HiCheck } from 'react-icons/hi';
import { SaveMark } from './QuestionParts.jsx';

const ReviewRow = ({ item, number, flagged, onOpen }) => {
  const { t } = useTranslation(['reading']);
  return (
    <li>
      <button
        type="button"
        className={`rs-review-row${item.answered ? ' is-answered' : ''}${flagged ? ' is-flagged' : ''}`}
        onClick={() => onOpen(item)}
      >
        <span className="rs-letter" aria-hidden="true">{item.answered ? <HiCheck /> : number}</span>
        <span>
          <span dir="auto">{item.question.question}</span>
          <strong>{t(item.answered ? 'reading:questions.answered' : 'reading:questions.unanswered')}</strong>
        </span>
      </button>
    </li>
  );
};

/** Everything the student answered, before they hand it in. */
const ReviewPanel = ({ summary, draftStatus, submitError, submitting, onOpen, onBack, onSubmit }) => {
  const { t } = useTranslation(['reading']);
  const check = summary.items.filter((item) => item.kind === 'quiz');
  const think = summary.items.filter((item) => item.kind === 'thinking');
  const flagged = submitError?.missing || [];
  const list = (items) => (
    <ol className="rs-review">
      {items.map((item, index) => (
        <ReviewRow key={item.key} item={item} number={index + 1} flagged={flagged.includes(item.key)} onOpen={onOpen} />
      ))}
    </ol>
  );

  return (
    <>
      <div className="rs-panel-top">
        <span>{t('reading:questions.reviewTitle')}</span>
        <SaveMark status={draftStatus} answered={summary.answered > 0} />
      </div>
      <div className="rs-scroll">
        {check.length ? (
          <h2>
            {summary.canSubmit
              ? t('reading:questions.reviewAnswered')
              : t('reading:story.missing', { count: summary.missing.length })}
          </h2>
        ) : null}
        {check.length ? list(check) : null}
        {think.length ? <h3>{t('reading:story.thinkOptional')}</h3> : null}
        {think.length ? list(think) : null}
      </div>
      {submitError?.message ? <p className="rs-error" role="alert">{submitError.message}</p> : null}
      <div className="rs-panel-foot">
        <button type="button" className="rs-button" onClick={onBack}>{t('reading:questions.back')}</button>
        <button
          type="button"
          className="rs-button rs-button--go"
          disabled={!summary.canSubmit || submitting}
          onClick={onSubmit}
        >
          {t(submitting ? 'reading:common.submitting' : (submitError ? 'reading:questions.retry' : 'reading:questions.submit'))}
        </button>
      </div>
    </>
  );
};

export default ReviewPanel;
