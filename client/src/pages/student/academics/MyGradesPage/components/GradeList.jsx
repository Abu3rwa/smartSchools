import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { localeOf } from '../../../../../utils/studentWork';
import { groupByMonth } from '../myGradesModel';
import GradeRow from './GradeRow';

export const LoadFailed = ({ text, onRetry }) => {
  const { t } = useTranslation('studentGrades');
  return (
    <div className="sp-note" role="alert">
      <p>{text}</p>
      <button type="button" className="sp-button" onClick={onRetry}>{t('states.retry')}</button>
    </div>
  );
};

const ShowMore = ({ shown, total, hasMore, loading, onMore }) => {
  const { t } = useTranslation('studentGrades');
  const countRef = useRef(null);
  const pressed = useRef(false);

  // The button goes away with the last grades; the keyboard stays at this place.
  useEffect(() => {
    if (!hasMore && pressed.current) countRef.current?.focus();
  }, [hasMore]);

  return (
    <div className="mg-more">
      {hasMore ? (
        <button
          type="button"
          className="sp-button sp-button--auto"
          onClick={() => {
            pressed.current = true;
            onMore();
          }}
        >
          {loading ? t('list.loadingMore') : t('list.showMore')}
        </button>
      ) : null}
      <p ref={countRef} role="status" tabIndex={-1}>{t('list.showing', { shown, count: total })}</p>
    </div>
  );
};

/** The grades, newest first, with a heading for each month. */
const GradeList = ({ grades, total, hasMore, status, onMore, onRetry }) => {
  const { t, i18n } = useTranslation('studentGrades');
  const locale = localeOf(i18n.language);

  return (
    <>
      {groupByMonth(grades).map((group) => (
        <section key={group.key} className="mg-month" aria-labelledby={`mg-month-${group.key}`}>
          <h2 id={`mg-month-${group.key}`}>
            {group.date.toLocaleDateString(locale, group.showYear ? { month: 'long', year: 'numeric' } : { month: 'long' })}
          </h2>
          <ul className="sp-rows">
            {group.grades.map((grade) => <GradeRow key={grade._id} grade={grade} />)}
          </ul>
        </section>
      ))}
      {status === 'error' ? <LoadFailed text={t('states.moreFailed')} onRetry={onRetry} /> : (
        <ShowMore shown={grades.length} total={total} hasMore={hasMore} loading={status === 'loading'} onMore={onMore} />
      )}
    </>
  );
};

export default GradeList;
