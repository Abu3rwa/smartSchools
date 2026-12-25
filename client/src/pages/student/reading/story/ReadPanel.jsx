import { useTranslation } from 'react-i18next';
import WordHelp from './WordHelp.jsx';

const ReadingGate = ({ gate, onFinish }) => {
  const { t } = useTranslation(['reading']);
  const line = gate.remaining > 0
    ? t('reading:story.timeLeft', { count: gate.remaining })
    : t(gate.canFinish ? 'reading:gate.ready' : 'reading:questions.lockedScrollToEnd');
  return (
    <div className="rs-gate">
      <span id="rs-gate-line">{line}</span>
      <div className="rs-bar" aria-hidden="true"><span style={{ inlineSize: `${gate.percent}%` }} /></div>
      <button
        type="button"
        className="rs-button rs-button--go"
        disabled={!gate.canFinish || gate.finishing}
        aria-describedby="rs-gate-line"
        onClick={onFinish}
      >
        {t(gate.finishing ? 'reading:gate.confirming' : 'reading:gate.finish')}
      </button>
    </div>
  );
};

const ReadPanel = ({ note, word, words, onWord, onHear, gate, onFinish, next, onNext, canComplete, completing, onComplete }) => {
  const { t } = useTranslation(['reading']);
  return (
    <>
      <div className="rs-scroll">
        <WordHelp word={word} words={words} onWord={onWord} onHear={onHear} />
        {note ? (
          <p className="rs-note"><strong>{t('reading:book.teacherNotes')}: </strong><span dir="auto">{note}</span></p>
        ) : null}
      </div>
      {gate ? <ReadingGate gate={gate} onFinish={onFinish} /> : null}
      {!gate && canComplete ? (
        <button type="button" className="rs-button rs-button--go" disabled={completing} onClick={onComplete}>
          {t(completing ? 'reading:common.submitting' : 'reading:view.markComplete')}
        </button>
      ) : null}
      {!gate && !canComplete && next ? (
        <button type="button" className="rs-button rs-button--dark" onClick={onNext}>
          {t('reading:story.nextStep', { step: t(`reading:story.steps.${next}`) })}
        </button>
      ) : null}
    </>
  );
};

export default ReadPanel;
