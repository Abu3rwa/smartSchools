import { useTranslation } from 'react-i18next';
import { HiCheckCircle, HiVolumeUp } from 'react-icons/hi';
import { deltaSinceFirst, signedDelta, smoothnessStars, sparklinePoints } from '../fluency/fluencyText.js';

const Change = ({ readings, delta }) => {
  const { t } = useTranslation(['reading']);
  if (readings <= 1 || delta === null) return <span>{t('reading:fluency.startingPoint')}</span>;
  const arrow = delta > 0 ? '▲ ' : (delta < 0 ? '▼ ' : '');
  return <span><b dir="ltr">{arrow}{signedDelta(delta)}</b> {t('reading:fluency.sinceFirst')}</span>;
};

const HistoryLine = ({ label, values }) => {
  const points = sparklinePoints(values);
  if (!points) return null;
  return (
    <div className="ra-history">
      <span>{label}</span>
      <svg viewBox="0 0 180 34" role="img" aria-label={`${label}: ${values.filter((value) => value != null).join(', ')}`}>
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

const ResultDetails = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  const { result, history, activePart, view } = aloud;
  const { attempt, feedback, settings } = result;
  const progress = result.progress || activePart.progress;
  const words = feedback?.words?.length
    ? feedback.words
    : (progress.focusWords || []).map((item) => item.word).slice(0, 5);
  const stars = smoothnessStars(attempt.smoothness);
  const scored = (history || []).filter((row) => row.status === 'scored');

  return (
    <>
      <div className="ra-tiles">
        <div>
          <strong>{Math.round(attempt.accuracy)}%</strong>
          <span>{t('reading:aloud.rightWords')}</span>
          <Change readings={progress.readings} delta={deltaSinceFirst(progress.latest?.accuracy, progress.first?.accuracy)} />
        </div>
        {settings?.showPace !== false && !attempt.paceHidden ? (
          <div>
            <strong>{attempt.wpm}</strong>
            <span>{t('reading:aloud.wordsAMinute')}</span>
            <Change readings={progress.readings} delta={deltaSinceFirst(progress.latest?.wpm, progress.first?.wpm)} />
            {settings?.targetWpm != null ? <span>{t('reading:fluency.target', { value: settings.targetWpm })}</span> : null}
          </div>
        ) : null}
      </div>
      {words.length ? (
        <>
          <p className="rs-kicker">{t('reading:fluency.wordsToPractise')}</p>
          <div className="rs-words" dir="ltr">
            {words.map((word) => (
              <button key={word} type="button" className="rs-button rs-button--word" onClick={() => aloud.hearWord(word)}>
                <HiVolumeUp aria-hidden="true" />{word}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {feedback?.tierKey ? <p className="ra-tier">{t(`reading:${feedback.tierKey}`)}</p> : null}
      {result.goalMet ? (
        <p className="ra-goal-met"><HiCheckCircle aria-hidden="true" />{t('reading:fluency.goalMet', { count: progress.readings })}</p>
      ) : null}
      <div className="ra-smooth">
        <strong role="img" aria-label={t('reading:aloud.stars', { count: stars.filter(Boolean).length })}>
          {stars.map((filled) => (filled ? '★' : '☆')).join('')}
        </strong>
        <span><b>{t('reading:fluency.smoothness')}</b>. {t('reading:fluency.longPauses', { n: attempt.longPauses })}</span>
      </div>
      {feedback?.nextStep ? (
        <p><strong>{t('reading:fluency.nextStepLabel')}</strong> {t(`reading:${feedback.nextStep.key}`, feedback.nextStep.params)}</p>
      ) : null}
      <p>
        {progress.readings < view.assignment.minReadings
          ? t('reading:fluency.readingOfResult', { n: progress.readings, total: view.assignment.minReadings })
          : t('reading:fluency.readingNumber', { n: progress.readings })}
        {' '}
        {t('reading:fluency.wordsRead', { read: attempt.wordsAttempted, total: activePart.wordCount })}
      </p>
      {scored.length > 1 ? (
        <section>
          <p className="rs-kicker">{t('reading:fluency.yourReadings')}</p>
          <HistoryLine label={t('reading:fluency.accuracySeries')} values={scored.map((row) => row.accuracy)} />
          <HistoryLine label={t('reading:fluency.paceSeries')} values={scored.map((row) => row.wpm)} />
        </section>
      ) : null}
    </>
  );
};

export default ResultDetails;
