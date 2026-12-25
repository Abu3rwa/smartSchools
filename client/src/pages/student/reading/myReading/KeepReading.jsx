import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiCheck } from 'react-icons/hi';
import ChapterCover from './ChapterCover.jsx';
import useReadingDates from './useReadingDates.js';
import { readAloudPath, readingSteps, storyPath } from './myReading.js';

const StepList = ({ chapter, place, started }) => {
  const { t } = useTranslation(['reading']);
  const detail = (step) => {
    if (step.done) return t('reading:my.stepDone');
    if (step.id === 'aloud') return t('reading:my.parts', { done: step.partsDone, total: step.total });
    if (step.id !== 'read') return t('reading:my.questions', { count: step.count });
    if (place) return t('reading:book.pageProgress', place);
    return t(started ? 'reading:my.inProgress' : 'reading:my.notDone');
  };

  return (
    <ol className="rd-steps" aria-label={t('reading:my.stepsLabel')}>
      {readingSteps(chapter).map((step, index) => (
        <li
          key={step.id}
          className={step.done ? 'is-done' : step.current ? 'is-current' : ''}
          aria-current={step.current ? 'step' : undefined}
        >
          <span className="rd-step-number" aria-hidden="true">{step.done ? <HiCheck /> : index + 1}</span>
          <span>
            <strong>
              {step.id === 'aloud'
                ? <Link to={readAloudPath(chapter)}>{t('reading:my.steps.aloud')}</Link>
                : t(`reading:my.steps.${step.id}`)}
            </strong>
            <span>{detail(step)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
};

const KeepReading = ({ pick, place }) => {
  const { t } = useTranslation(['reading']);
  const dates = useReadingDates();
  const { kind, chapter } = pick;

  if (kind === 'finished' || kind === 'waiting') {
    return (
      <section className="rd-keep rd-keep--note">
        <h2>{t(`reading:my.${kind}Title`)}</h2>
        <p>{(kind === 'waiting' && dates.opens(chapter)) || t('reading:my.nextShowsHere')}</p>
      </section>
    );
  }

  const readsAloud = kind === 'readAloud';
  const line = kind === 'continue' && place
    ? t('reading:my.lead.page', place)
    : t(`reading:my.lead.${kind}`);
  const action = t(`reading:my.action.${kind}`);
  const due = readsAloud ? '' : dates.due(chapter);

  return (
    <section className="rd-keep" aria-labelledby="rd-keep-title">
      <ChapterCover chapter={chapter} className="rd-keep-cover" />
      <div className="rd-keep-body">
        <p className="rd-keep-lead">{line}</p>
        <h2 id="rd-keep-title" dir="auto">{chapter.text.title}</h2>
        {place && !readsAloud ? (
          <div className="rd-keep-bar" aria-hidden="true">
            <span style={{ inlineSize: `${Math.round((place.page / place.total) * 100)}%` }} />
          </div>
        ) : null}
        <div className="rd-keep-action">
          <Link
            to={readsAloud ? readAloudPath(chapter) : storyPath(chapter)}
            aria-label={`${action}: ${chapter.text.title}`}
          >
            {action}
          </Link>
          {due ? <span>{due}</span> : null}
        </div>
        <StepList chapter={chapter} place={place} started={kind === 'continue'} />
      </div>
    </section>
  );
};

export default KeepReading;
