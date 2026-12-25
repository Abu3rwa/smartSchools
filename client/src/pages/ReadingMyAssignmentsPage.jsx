import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { selectUser } from '../store/slices/authSlice';
import ChapterCard from './student/reading/myReading/ChapterCard.jsx';
import KeepReading from './student/reading/myReading/KeepReading.jsx';
import { pickKeepReading } from './student/reading/myReading/myReading.js';
import { readReadingPlace } from './student/reading/ReadingViewPage/book/readingBookStorage.js';
import { useReadingBookData } from './student/reading/ReadingViewPage/book/useReadingBookData.js';
import '../components/student/studentPortal.css';
import './student/reading/readingTheme.css';
import './ReadingMyAssignmentsPage.css';

const JUST_OPENED_MS = 6000;

const ReadingMyAssignmentsPage = () => {
  const { t } = useTranslation(['reading']);
  const user = useSelector(selectUser);
  const studentId = user?._id || user?.id || '';
  const [openedIds, setOpenedIds] = useState([]);

  const { chapters, loading, error, refresh } = useReadingBookData({ onChapterUnlocked: setOpenedIds });

  useEffect(() => {
    if (!openedIds.length) return undefined;
    chapters.filter((chapter) => openedIds.includes(chapter._id)).forEach((chapter) => {
      toast.success(t('reading:book.unlockedToast', { number: chapter.chapterNumber }), { id: `opened-${chapter._id}` });
    });
    const timer = setTimeout(() => setOpenedIds([]), JUST_OPENED_MS);
    return () => clearTimeout(timer);
  }, [openedIds, chapters, t]);

  const placeOf = useCallback(
    (chapter) => (chapter.locked || chapter.completed ? null : readReadingPlace(chapter._id, studentId)),
    [studentId],
  );
  const pick = useMemo(() => pickKeepReading(chapters, placeOf), [chapters, placeOf]);

  let body;
  if (chapters.length) {
    body = (
      <>
        <KeepReading pick={pick} place={pick.chapter ? placeOf(pick.chapter) : null} />
        <section className="rd-book" aria-labelledby="rd-book-title">
          <h2 id="rd-book-title">{t('reading:my.bookTitle')}</h2>
          <ol className="rd-cards">
            {chapters.map((chapter) => (
              <ChapterCard
                key={chapter._id}
                chapter={chapter}
                place={placeOf(chapter)}
                justOpened={openedIds.includes(chapter._id)}
              />
            ))}
          </ol>
        </section>
      </>
    );
  } else if (loading) {
    body = <div className="sp-loading rd-pad" role="status" aria-label={t('reading:my.loading')}><span /><span /><span /></div>;
  } else if (error) {
    body = (
      <div className="sp-note rd-pad" role="alert">
        <p>{t('reading:book.loadFailed')}</p>
        <button type="button" className="sp-button" onClick={() => refresh()}>{t('reading:book.retry')}</button>
      </div>
    );
  } else {
    body = (
      <div className="sp-note rd-pad">
        <h2>{t('reading:my.emptyTitle')}</h2>
        <p>{t('reading:my.emptySubtitle')}</p>
      </div>
    );
  }

  return (
    <div className="sp-page sp-headings rd-page rd-home">
      <h1 className="rd-sr-only">{t('reading:my.title')}</h1>
      {body}
    </div>
  );
};

export default ReadingMyAssignmentsPage;
