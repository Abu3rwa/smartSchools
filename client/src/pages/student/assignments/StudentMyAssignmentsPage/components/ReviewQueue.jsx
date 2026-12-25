import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { fetchReviewQueue, selectReviewQueue } from '../../../../../store/slices/practiceSlice';
import { formatStandardName } from '../../../../../utils/standardLabel';
import { localeOf } from '../../../../../utils/studentWork';

const REVIEW_QUEUE_LIMIT = 5;

/** Old practice to do again. Nothing is shown when there is none. */
const ReviewQueue = () => {
  const { t, i18n } = useTranslation('assignments');
  const dispatch = useDispatch();
  const queue = useSelector(selectReviewQueue).filter((task) => task.assignment);

  useEffect(() => {
    dispatch(fetchReviewQueue({ limit: REVIEW_QUEUE_LIMIT }));
  }, [dispatch]);

  if (queue.length === 0) return null;

  return (
    <section className="my-work-group">
      <div className="my-work-group-head"><h2>{t('work.again.title')}</h2></div>
      <ul className="sp-rows">
        {queue.map((task) => {
          const name = formatStandardName(task.standard) || t('work.types.practice');
          return (
            <li className="sp-row" key={task._id}>
              <div className="sp-row-main">
                <div className="sp-row-top">
                  <span className="sp-row-type">{t('work.types.practice')}</span>
                  {task.scheduledFor ? (
                    <span>
                      {t('work.due.on', {
                        date: new Date(task.scheduledFor)
                          .toLocaleDateString(localeOf(i18n.language), { day: 'numeric', month: 'short' }),
                      })}
                    </span>
                  ) : null}
                </div>
                <h3 className="sp-row-title" dir="auto">{name}</h3>
                <p className="sp-row-line">{t('work.again.round', { value: task.intervalStage })}</p>
              </div>
              <div className="sp-row-action">
                <Link
                  className="sp-button"
                  to={`/portal/practice/${task.assignment._id || task.assignment}`}
                  aria-label={`${t('student.actions.start')}: ${name}`}
                >
                  {t('student.actions.start')}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default ReviewQueue;
