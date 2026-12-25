import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import MarkedText from './MarkedText';
import ReadingText from './ReadingText';

/** A question that is already answered, to read again. Nothing in it can be changed. */
const LookBack = ({ number, look, explanation, onClose }) => {
  const { t } = useTranslation('studentPractice');
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} className="sq-look" aria-labelledby={titleId} onClose={onClose} onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
      <div className="sq-look__inside">
        <div className="sq-look__head">
          <h2 id={titleId}>{t('question.look.title', { number })}</h2>
          <button type="button" className="sq-link" onClick={onClose}>{t('question.look.close')}</button>
        </div>
        {look.passage?.text ? <ReadingText passage={look.passage} /> : null}
        <p className="sq-look__question" dir="auto"><MarkedText>{look.prompt}</MarkedText></p>
        {look.choices ? (
          <ul className="sq-choices">
            {look.choices.map((choice) => (
              <li key={choice.id} className={`sq-choice is-still${choice.right ? ' is-right' : choice.mine ? ' is-missed' : ''}`}>
                <span className="sq-choice__text" dir="auto"><MarkedText>{choice.text}</MarkedText></span>
                {choice.mine ? <span className="sq-tag">{t('question.look.mine')}</span> : null}
                {choice.right ? <span className="sq-tag is-right">{t('question.look.right')}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <dl className="sq-look__answers">
            <dt>{t('question.look.mine')}</dt><dd dir="auto">{look.mine || '—'}</dd>
            {look.answer ? <><dt>{t('question.look.right')}</dt><dd dir="auto">{look.answer}</dd></> : null}
          </dl>
        )}
        {explanation ? <p dir="auto">{explanation}</p> : null}
      </div>
    </dialog>
  );
};

export default LookBack;
