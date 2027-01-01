import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiChevronLeft } from 'react-icons/hi';
import ActionBar from './aloud/ActionBar.jsx';
import PartButtons from './aloud/PartButtons.jsx';
import { MarkedText, PartText } from './aloud/PartText.jsx';
import StepsPanel from './aloud/StepsPanel.jsx';
import { useReadAloud } from './fluency/useReadAloud.js';
import '../../../components/student/studentPortal.css';
import './readingTheme.css';
import './story/ReadingStory.css';
import './ReadingFluencyPracticePage.css';

const CLOSED_CODES = ['FLUENCY_ASSIGNMENT_NOT_FOUND', 'FLUENCY_DISABLED'];

/** Read aloud: listen to a part, read it to the microphone, see how it went. */
const ReadingFluencyPracticePage = () => {
  const { assignmentId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const levelParam = Number(searchParams.get('level'));
  const selectedLevel = Number.isFinite(levelParam) ? levelParam : null;
  const { t } = useTranslation(['reading']);
  const { audioRef, ...aloud } = useReadAloud(assignmentId, selectedLevel);
  const { view, activePart, activeIndex, loadError, stage, result } = aloud;
  const ready = Boolean(view && activePart);
  const closed = CLOSED_CODES.includes(loadError?.code);
  const minutes = ready ? Math.max(1, Math.round(activePart.estimatedSeconds / 60)) : 1;
  const showsMarks = stage === 'result' && result?.attempt?.status === 'scored';
  const partName = ready ? t('reading:fluency.partNumber', { n: activeIndex + 1 }) : '';

  return (
    <div className="sp-page sp-headings rd-page rs-screen ra-screen">
      <header className="rs-head">
        <Link className="rs-back" to="/portal/reading"><HiChevronLeft aria-hidden="true" />{t('reading:my.title')}</Link>
        <h1>
          {ready ? <>{t('reading:aloud.title')}: <bdi>{view.assignment.title}</bdi></> : t('reading:aloud.title')}
        </h1>
        {ready ? (
          <strong>
            {t('reading:fluency.partsDone', { done: view.assignment.partsDone, total: view.assignment.partsTotal })}
          </strong>
        ) : null}
      </header>

      {aloud.loading ? <div className="ra-wait" role="status" aria-label={t('reading:my.loading')}><span className="spinner" /></div> : null}
      {!aloud.loading && !ready ? (
        <div className="ra-wait">
          <div className="ra-message" role="alert">
            <h2>{t(closed ? 'reading:fluency.closedTitle' : 'reading:fluency.loadFailed')}</h2>
            <p>{closed ? t('reading:fluency.closedBody') : loadError?.message}</p>
          </div>
        </div>
      ) : null}

      {ready ? (
        <>
          <PartButtons parts={view.parts} activeIndex={activeIndex} busy={aloud.busy} onSelect={aloud.selectPart} />
          <div className="rs-main ra-main-area">
            <section className="rs-story ra-part" aria-labelledby="ra-part-title">
              <div className="ra-part-head">
                <h2 id="ra-part-title">
                  {partName}{activePart.title ? <>: <bdi>{activePart.title}</bdi></> : null}
                </h2>
                <span>
                  {minutes <= 1
                    ? t('reading:fluency.partMetaOne', { words: activePart.wordCount })
                    : t('reading:fluency.partMetaMany', { words: activePart.wordCount, minutes })}
                </span>
              </div>
              {Array.isArray(view?.assignment?.availableLevels) && view.assignment.availableLevels.length > 1 ? (
                <label className="ra-level-select">
                  <span>{t('reading:view.levelsLabel')}</span>
                  <select
                    value={view.assignment.selectedLevel ?? selectedLevel ?? ''}
                    onChange={(event) => {
                      const next = new URLSearchParams(searchParams);
                      next.set('level', event.target.value);
                      setSearchParams(next, { replace: true });
                    }}
                  >
                    {view.assignment.availableLevels.map((level) => (
                      <option key={level} value={level}>
                        {t('reading:view.gradeLevel', { level })}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {showsMarks ? (
                <MarkedText part={activePart} attempt={result.attempt} onHear={aloud.hearWord} />
              ) : (
                <PartText
                  key={activePart.key}
                  part={activePart}
                  currentWord={aloud.currentWord}
                  picked={aloud.word}
                  onWord={aloud.openWord}
                />
              )}
              <ActionBar aloud={aloud} />
              <audio
                ref={audioRef}
                preload="auto"
                onEnded={aloud.handleAudioEnded}
                onError={aloud.handleAudioError}
              />
            </section>
            <StepsPanel aloud={aloud} />
          </div>
        </>
      ) : null}
    </div>
  );
};

export default ReadingFluencyPracticePage;
