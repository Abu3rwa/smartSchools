import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiCheck, HiLockClosed } from 'react-icons/hi';
import ChapterCover from './ChapterCover.jsx';
import useReadingDates from './useReadingDates.js';
import { hasQuestions, readAloudPath, statusOf, storyPath } from './myReading.js';

const ChapterCard = ({ chapter, place, justOpened }) => {
  const { t } = useTranslation(['reading']);
  const dates = useReadingDates();
  const status = statusOf(chapter, place);
  const { text, score, fluency } = chapter;
  const title = chapter.locked ? t('reading:my.nextChapter') : text?.title || t('reading:my.noTitle');

  const lineFor = {
    locked: () => dates.opens(chapter),
    completed: () => (score
      ? t('reading:my.scoreLine', { correct: score.correctCount, total: score.totalCount })
      : ''),
    inProgress: () => [
      place ? t('reading:book.pageProgress', place) : t('reading:my.inProgress'),
      dates.due(chapter),
    ].filter(Boolean).join(' · '),
    new: () => dates.due(chapter),
  };
  const line = lineFor[status]();

  const actionKey = status === 'completed'
    ? (hasQuestions(chapter) ? 'seeAnswers' : 'readAgain')
    : (status === 'inProgress' ? 'continue' : 'start');
  const action = t(`reading:my.action.${actionKey}`);

  return (
    <li className={`rd-card is-${status}${justOpened ? ' is-just-opened' : ''}`}>
      <ChapterCover chapter={chapter} className="rd-card-cover" />
      <div className="rd-card-body">
        <div className="rd-card-top">
          <span>{t('reading:book.chapterNumber', { number: chapter.chapterNumber })}</span>
          <span className="rd-card-status">
            {status === 'completed' ? <HiCheck aria-hidden="true" /> : null}
            {status === 'locked' ? <HiLockClosed aria-hidden="true" /> : null}
            {t(`reading:my.status.${status}`)}
          </span>
        </div>
        <h3 dir="auto">{title}</h3>
        {text?.subjectArea ? <p className="rd-card-quiet"><bdi>{text.subjectArea}</bdi></p> : null}
        {line ? <p>{line}</p> : null}
        {chapter.locked ? <p className="rd-card-quiet">{t('reading:my.teacherOpens')}</p> : null}
        {fluency?.enabled && fluency.parts > 0 ? (
          <Link className="rd-card-aloud" to={readAloudPath(chapter)}>
            {t('reading:my.aloudLine', { done: fluency.partsDone, total: fluency.parts })}
          </Link>
        ) : null}
        {chapter.instructions ? (
          <p className="rd-card-note" title={chapter.instructions}>
            <strong>{t('reading:book.teacherNotes')}: </strong>
            <span dir="auto">{chapter.instructions}</span>
          </p>
        ) : null}
        <div className="rd-card-action">
          {chapter.locked || !text?._id ? (
            <span>{t('reading:my.notOpen')}</span>
          ) : (
            <Link
              to={storyPath(chapter)}
              className={`sp-button${status === 'completed' ? ' sp-button--quiet' : ''}`}
              aria-label={`${action}: ${title}`}
            >
              {action}
            </Link>
          )}
        </div>
      </div>
    </li>
  );
};

export default ChapterCard;
