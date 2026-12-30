import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import AnswerWords from '../answers/AnswerWords';
import MarkedText from './MarkedText';
import ReadingText from './ReadingText';

const Icon = ({ right }) => (
  <svg className="sq-part__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {right ? <path d="M5 13l4 4L19 7" /> : <path d="M6 6l12 12M18 6L6 18" />}
  </svg>
);

/** One answer: a tick when it was right, else the student's words crossed out and the right ones after them. */
const Part = ({ part }) => {
  const { t } = useTranslation('studentPractice');
  if (part.right) {
    return <span className="sq-part is-right"><Icon right /><span className="sq-unseen">{t('question.look.keyRight')}: </span><bdi>{part.given}</bdi></span>;
  }
  return (
    <>
      <span className="sq-part is-wrong">
        <Icon />
        <span className="sq-unseen">{t('question.look.keyWrong')}: </span>
        {part.given ? <s><bdi>{part.given}</bdi></s> : t('history.noAnswer')}
      </span>
      {' '}
      <span className="sq-part is-answer"><span className="sq-unseen">{t('question.look.right')}: </span><bdi>{part.answer}</bdi></span>
    </>
  );
};

/** What the colours mean. Only the ones that are in this answer. */
const Key = ({ score }) => {
  const { t } = useTranslation('studentPractice');
  return (
    <ul className="sq-look__key" aria-hidden="true">
      {score.right < score.total ? <li className="is-wrong"><Icon />{t('question.look.keyWrong')}</li> : null}
      {score.right < score.total ? <li className="is-answer"><i />{t('question.look.right')}</li> : null}
      {score.right > 0 ? <li className="is-right"><Icon right />{t('question.look.keyRight')}</li> : null}
    </ul>
  );
};

const Answer = ({ look }) => {
  const { t } = useTranslation('studentPractice');
  if (look.sentence) {
    return (
      <p className="sq-look__sentence" dir="auto">
        {look.sentence.map((piece, index) => (piece.part
          ? <Part key={index} part={piece.part} />
          : <MarkedText key={index}>{piece.text}</MarkedText>))}
      </p>
    );
  }
  if (look.rows) {
    return (
      <ul className="sq-look__rows">
        {look.rows.map((part) => (
          <li key={part.name}><strong dir="auto"><MarkedText>{part.name}</MarkedText></strong><span><Part part={part} /></span></li>
        ))}
      </ul>
    );
  }
  if (look.choices) {
    return (
      <ul className="sq-choices">
        {look.choices.map((choice) => (
          <li key={choice.id} className={`sq-choice is-still${choice.right ? ' is-right' : choice.mine ? ' is-missed' : ''}`}>
            <span className="sq-choice__text" dir="auto"><MarkedText>{choice.text}</MarkedText></span>
            {choice.mine ? <span className="sq-tag">{t('question.look.mine')}</span> : null}
            {choice.right ? <span className="sq-tag is-right">{t('question.look.right')}</span> : null}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <dl className="sq-look__answers">
      <dt>{t('question.look.mine')}</dt><dd><AnswerWords words={look.mine} /></dd>
      {look.right ? <><dt>{t('question.look.right')}</dt><dd><AnswerWords words={look.right} /></dd></> : null}
    </dl>
  );
};

/** A question that is already answered, to read again. Nothing in it can be changed. */
const LookBack = ({ number, look, explanation, onClose }) => {
  const { t } = useTranslation('studentPractice');
  const dialog = useRef(null);
  const title = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Start at the top: the only button is under the text.
    title.current?.focus();
    return () => element?.close();
  }, []);
  // The dialog closes itself, so the keyboard goes back to "See question".
  const close = () => dialog.current?.close();
  return (
    <dialog ref={dialog} className="sq-look" aria-labelledby={titleId} onClose={onClose} onClick={(event) => { if (event.target === dialog.current) close(); }}>
      <div className="sq-look__inside">
        <div className="sq-look__head">
          <h2 id={titleId} ref={title} tabIndex={-1}>{t('question.look.title', { number })}</h2>
          {look.score ? (
            <span className={`sq-look__score${look.score.right === look.score.total ? ' is-right' : ''}`}>{t('question.look.score', look.score)}</span>
          ) : null}
        </div>
        {look.passage?.text ? <ReadingText passage={look.passage} /> : null}
        {look.prompt ? <p className="sq-look__question" dir="auto"><MarkedText>{look.prompt}</MarkedText></p> : null}
        <Answer look={look} />
        {look.score ? <Key score={look.score} /> : null}
        {explanation ? (
          <div className="sq-look__why">
            <strong>{t('history.why')}</strong>
            <p dir="auto"><MarkedText>{explanation}</MarkedText></p>
          </div>
        ) : null}
        <button type="button" className="sq-button sq-look__close" onClick={close}>{t('question.look.close')}</button>
      </div>
    </dialog>
  );
};

export default LookBack;
