import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import LookBack from './LookBack';

const TICK = <path d="M5 13l4 4L19 7" />;
const ICONS = {
  right: TICK, saved: TICK, kept: TICK, hidden: TICK, teacher: TICK,
  partly: <path d="M5 12h14" />,
  wrong: <path d="M12 5v9M12 19v.01" />,
  unsaved: <path d="M12 5v9M12 19v.01" />,
  checking: <path d="M6 12h.01M12 12h.01M18 12h.01" />,
};
const TONES = { right: 'right', partly: 'again', wrong: 'again', unsaved: 'again' };

const Line = ({ kind, title, children }) => (
  <div className={`sq-card is-${TONES[kind] || 'saved'}`}>
    <span className="sq-card__dot">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[kind]}</svg>
    </span>
    <div className="sq-card__words"><p><strong dir="auto">{title}</strong></p>{children}</div>
  </div>
);

/**
 * What happened to the previous answer, above the new question. It stays until
 * the next answer. The live region is always there, so a new card is read out.
 */
const FeedbackCard = ({ card, look = null, checking = null, unsaved = null, onRetry }) => {
  const { t } = useTranslation('studentPractice');
  const [open, setOpen] = useState(false);
  const title = () => {
    const values = { number: card.number, answer: card.answer };
    if (card.kind === 'wrong' && !card.answer) return t('question.card.wrongPlain', values);
    return t(`question.card.${card.kind}`, values);
  };
  return (
    <div className="sq-cards">
      <div role="status">
        {card ? (
          <Line kind={card.kind} title={title()}>
            {card.explanation ? <p className="sq-card__why" dir="auto">{card.explanation}</p> : null}
            {card.note ? <p className="sq-card__why">{card.note}</p> : null}
          </Line>
        ) : null}
        {checking !== null ? <Line kind="checking" title={t('question.card.checking', { number: checking })} /> : null}
        {unsaved !== null ? <Line kind="unsaved" title={t('question.card.unsaved', { number: unsaved })} /> : null}
      </div>
      {unsaved !== null ? <button type="button" className="sq-link" onClick={onRetry}>{t('question.tryAgain')}</button> : null}
      {card && look && checking === null && unsaved === null ? (
        <button type="button" className="sq-link" onClick={() => setOpen(true)}>{t('question.card.see', { number: card.number })}</button>
      ) : null}
      {open && look ? <LookBack number={card.number} look={look} explanation={card.explanation} onClose={() => setOpen(false)} /> : null}
    </div>
  );
};

export default FeedbackCard;
