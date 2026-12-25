import { useTranslation } from 'react-i18next';
import { HiCheck, HiMicrophone, HiPaperAirplane, HiRefresh, HiStop, HiVolumeUp } from 'react-icons/hi';
import { MAX_RECORDING_SEC } from '../fluency/useFluencyRecorder.js';
import { clockTime } from './aloudView.js';

const LEVEL_BARS = [0.35, 0.6, 0.85, 1, 0.8, 0.55, 0.3];
const SPEEDS = [[0.75, 'slow'], [1, 'normal']];

/** The one large button for the current step, with the words that explain it. */
const Bar = ({ icon: Icon, label, tone, disabled, onPress, lead, children, side }) => (
  <div className={`ra-bar${onPress ? '' : ' is-plain'}`}>
    {onPress ? (
      <button type="button" className={`ra-main is-${tone}`} aria-label={label} title={label} disabled={disabled} onClick={onPress}>
        <Icon aria-hidden="true" />
      </button>
    ) : null}
    <div className="ra-bar-words">
      <h3>{lead}</h3>
      {children}
    </div>
    {side}
  </div>
);

const ListenBar = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  const { speaking, speed } = aloud;
  let line = t(aloud.followsWords ? 'reading:aloud.followYellow' : 'reading:aloud.followText');
  if (!aloud.listenAvailable) line = t('reading:fluency.noSpeech');
  return (
    <Bar
      icon={speaking ? HiStop : HiVolumeUp}
      label={t(speaking ? 'reading:fluency.stop' : 'reading:fluency.listen')}
      tone="listen"
      disabled={aloud.listenWaiting}
      onPress={aloud.toggleListening}
      lead={t('reading:aloud.listenFirst')}
      side={aloud.listenAvailable ? (
        <div className="ra-speed" role="group" aria-label={t('reading:fluency.speedLabel')}>
          {SPEEDS.map(([value, name]) => (
            <button
              key={name}
              type="button"
              className={`rs-button${speed === value ? ' rs-button--main' : ''}`}
              aria-pressed={speed === value}
              onClick={() => aloud.changeSpeed(value)}
            >
              {t(`reading:aloud.${name}`)}
            </button>
          ))}
        </div>
      ) : null}
    >
      <p>{line}</p>
      {aloud.mustListen ? <p>{t('reading:fluency.listenFirst')}</p> : null}
    </Bar>
  );
};

const ConsentBar = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  return (
    <Bar
      lead={t('reading:fluency.consentTitle')}
      side={(
        <div className="ra-actions">
          <button type="button" className="rs-button rs-button--go" onClick={aloud.acceptConsent}>
            {t('reading:fluency.consentContinue')}
          </button>
          <button type="button" className="rs-button" onClick={aloud.declineConsent}>{t('reading:common.cancel')}</button>
        </div>
      )}
    >
      <p>{t('reading:fluency.consentBody')}</p>
      {aloud.sendError ? <p className="ra-error" role="alert">{aloud.sendError}</p> : null}
    </Bar>
  );
};

const RecordingBar = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  const { recorder } = aloud;
  const live = recorder.phase === 'recording';
  return (
    <Bar
      icon={HiCheck}
      label={t('reading:fluency.finish')}
      tone="read"
      disabled={!live || recorder.seconds < 1}
      onPress={aloud.finishRecording}
      lead={t(live ? 'reading:aloud.tapWhenFinished' : 'reading:fluency.startingMic')}
      side={(
        <button type="button" className="rs-button" onClick={aloud.startOver}>
          <HiRefresh aria-hidden="true" />{t('reading:fluency.startOver')}
        </button>
      )}
    >
      <p className="ra-live">
        <span className={`ra-dot${live ? ' is-live' : ''}`} aria-hidden="true" />
        <span>{t('reading:fluency.recording')}</span>
        <strong>{clockTime(recorder.seconds)}</strong>
        <span className="ra-level" aria-hidden="true">
          {LEVEL_BARS.map((bar, index) => <i key={index} className={recorder.level >= bar ? 'is-on' : ''} />)}
        </span>
      </p>
      <p className={recorder.quiet ? 'ra-error' : ''} role="status">
        {recorder.quiet ? t('reading:fluency.quietHint') : t('reading:fluency.autoStop', { n: MAX_RECORDING_SEC / 60 })}
      </p>
    </Bar>
  );
};

const ReviewBar = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  const { recorder, submitting, sendError } = aloud;
  if (submitting) {
    return (
      <Bar lead={t('reading:fluency.checking')} side={<span className="spinner" />}>
        <p role="status">{t('reading:fluency.checkingHint')}</p>
      </Bar>
    );
  }
  const send = t(sendError ? 'reading:fluency.sendAgain' : 'reading:fluency.send');
  return (
    <Bar
      icon={HiPaperAirplane}
      label={send}
      tone="again"
      onPress={aloud.sendRecording}
      lead={t('reading:aloud.sendLead', { action: send })}
      side={(
        <button type="button" className="rs-button" onClick={aloud.rerecord}>
          <HiRefresh aria-hidden="true" />{t('reading:fluency.rerecord')}
        </button>
      )}
    >
      {recorder.playbackUrl ? (
        <audio controls src={recorder.playbackUrl} aria-label={t('reading:fluency.reviewTitle')}><track kind="captions" /></audio>
      ) : null}
      {sendError
        ? <p className="ra-error" role="alert">{sendError}</p>
        : <p>{t('reading:fluency.reviewHint')}</p>}
    </Bar>
  );
};

const ReadBar = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  const { recorder, activePart, view, capped } = aloud;
  const { maxReadingsPerPart } = view.assignment;

  if (aloud.showConsent) return <ConsentBar aloud={aloud} />;
  if (recorder.phase === 'requesting' || recorder.phase === 'recording') return <RecordingBar aloud={aloud} />;
  if (recorder.phase === 'review' || aloud.submitting) return <ReviewBar aloud={aloud} />;
  if (capped) {
    return (
      <Bar lead={t('reading:fluency.capTitle', { count: maxReadingsPerPart })}>
        <p>{t(aloud.dailyOpen ? 'reading:fluency.capBody' : 'reading:fluency.dailyCap')}</p>
      </Bar>
    );
  }
  if (recorder.error === 'mic' || recorder.error === 'unsupported') {
    return (
      <Bar
        icon={aloud.speaking ? HiStop : HiVolumeUp}
        label={t(aloud.speaking ? 'reading:fluency.stop' : 'reading:fluency.listen')}
        tone="listen"
        onPress={aloud.toggleListening}
        lead={t('reading:fluency.noMicTitle')}
      >
        <p>{t('reading:fluency.noMicBody')}</p>
      </Bar>
    );
  }
  const blocked = recorder.error === 'blocked';
  return (
    <Bar
      icon={HiMicrophone}
      label={t(blocked ? 'reading:fluency.tryAgain' : 'reading:fluency.startReading')}
      tone="read"
      disabled={aloud.mustListen}
      onPress={aloud.beginReading}
      lead={t(blocked ? 'reading:fluency.micBlockedTitle' : 'reading:aloud.nowYouRead')}
      side={blocked ? null : (
        <strong>
          {t('reading:fluency.readingOf', {
            n: Math.min(activePart.progress.readings + 1, maxReadingsPerPart),
            total: maxReadingsPerPart,
          })}
        </strong>
      )}
    >
      {recorder.error === 'tooShort' ? <p className="ra-error" role="alert">{t('reading:fluency.tooShort')}</p> : null}
      <p>{t(blocked ? 'reading:fluency.micBlockedBody' : 'reading:aloud.tapMic')}</p>
    </Bar>
  );
};

const ResultBar = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  const { result, capped, view } = aloud;
  if (result.attempt.status !== 'scored') {
    return (
      <Bar icon={HiRefresh} label={t('reading:fluency.tryAgain')} tone="again" onPress={aloud.readAgain} lead={t('reading:fluency.notHeardTitle')}>
        <p>{t('reading:fluency.notHeard')} {t('reading:fluency.notHeardHint')}</p>
      </Bar>
    );
  }
  if (capped) {
    return (
      <Bar lead={t('reading:aloud.niceWork')}>
        <p>
          {t(aloud.dailyOpen ? 'reading:fluency.capReached' : 'reading:fluency.dailyCap', { count: view.assignment.maxReadingsPerPart })}
        </p>
      </Bar>
    );
  }
  return (
    <Bar icon={HiRefresh} label={t('reading:fluency.readAgain')} tone="again" onPress={aloud.readAgain} lead={t('reading:aloud.niceWork')}>
      <p>{t('reading:aloud.tapAgain')}</p>
    </Bar>
  );
};

const ActionBar = ({ aloud }) => {
  const { t } = useTranslation(['reading']);
  if (!aloud.activePart.available) return <Bar lead={t('reading:fluency.notAvailable')}><p>{t('reading:aloud.tryOtherPart')}</p></Bar>;
  if (aloud.stage === 'result' && aloud.result) return <ResultBar aloud={aloud} />;
  return aloud.stage === 'listen' ? <ListenBar aloud={aloud} /> : <ReadBar aloud={aloud} />;
};

export default ActionBar;
