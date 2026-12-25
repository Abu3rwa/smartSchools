import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { goalDots } from '../fluency/fluencyText.js';
import WordHelp from '../story/WordHelp.jsx';
import ResultDetails from './ResultDetails.jsx';

const STEPS = ['listen', 'read', 'result'];

const Goal = ({ assignment, part }) => {
  const { t } = useTranslation(['reading']);
  const dots = goalDots(part.progress.readings, assignment.minReadings);
  return (
    <div className="ra-goal">
      <strong>{t('reading:fluency.goal', { count: assignment.minReadings })}</strong>
      <span className="ra-goal-line">
        {t('reading:fluency.readingsCount', { n: part.progress.readings })}
        <span className="ra-dots" aria-hidden="true">
          {dots.map((filled, index) => <i key={index} className={filled ? 'is-on' : ''} />)}
        </span>
      </span>
      <span>{t('reading:aloud.voicePromise')}</span>
    </div>
  );
};

const StepsPanel = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  const { stage, result, activePart, view, word } = aloud;
  const isResult = stage === 'result' && result;
  const scored = isResult && result.attempt.status === 'scored';
  const allDone = scored && result.goalMet && !aloud.hasNextPart;
  const off = {
    listen: aloud.busy,
    read: aloud.busy || aloud.mustListen || !activePart.available,
    result: aloud.busy || !result,
  };

  return (
    <aside className="rs-panel is-read ra-panel">
      <ol className="ra-steps" aria-label={t('reading:fluency.stepsLabel')}>
        {STEPS.map((id, index) => (
          <li key={id}>
            <button
              type="button"
              aria-current={id === stage ? 'step' : undefined}
              disabled={off[id] && id !== stage}
              title={id === 'read' && aloud.mustListen ? t('reading:fluency.listenFirst') : undefined}
              onClick={() => aloud.goToStage(id)}
            >
              <span className="rs-dot" aria-hidden="true">{index + 1}</span>
              {t(`reading:aloud.steps.${id}`)}
            </button>
          </li>
        ))}
      </ol>
      <div className="rs-scroll">
        {word && !isResult ? <WordHelp word={word} words={[]} onHear={() => aloud.hearWord(word.original)} /> : null}
        {scored ? <ResultDetails aloud={aloud} /> : null}
        {allDone ? <p className="rs-kicker">{t('reading:fluency.allPartsDone')}</p> : null}
      </div>
      {isResult ? null : <Goal assignment={view.assignment} part={activePart} />}
      {scored && aloud.hasNextPart ? (
        <button type="button" className="rs-button rs-button--dark" onClick={aloud.nextPart}>{t('reading:fluency.nextPart')}</button>
      ) : null}
      {scored && !aloud.hasNextPart ? (
        <Link className="rs-button rs-button--dark" to="/portal/reading">{t('reading:story.backToMine')}</Link>
      ) : null}
    </aside>
  );
};

export default StepsPanel;
