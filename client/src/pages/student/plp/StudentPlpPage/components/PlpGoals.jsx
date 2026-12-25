import { Link } from 'react-router-dom';
import usePlpText from '../hooks/usePlpText';
import { isOpenTask, nextCheckIn } from '../utils/studentPlp';
import PlpEmailChoice from './PlpEmailChoice';
import PlpGoalCard from './PlpGoalCard';
import PlpState from './PlpState';

const PlpHistory = ({ plp }) => {
  const { t, label, recordTitle } = usePlpText();
  const { history, recordId, setRecordId, pagination, setPage } = plp;
  const paged = pagination?.pages > 1;
  if (history.length === 0 && !paged) return null;

  return (
    <div className="student-plp-history">
      {history.length > 0 ? (
        <label>
          <span>{t('history.label')}</span>
          <select value={recordId} onChange={(event) => setRecordId(event.target.value)}>
            {history.map((item) => (
              <option key={item._id} value={item._id}>
                {recordTitle(item)} · {item.academicYear} · {label('recordStatus', item.status)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {paged ? (
        <nav aria-label={t('history.pages')}>
          <button type="button" className="sp-chip" disabled={pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}>
            {t('history.previous')}
          </button>
          <span>{t('history.page', { page: pagination.page, pages: pagination.pages })}</span>
          <button type="button" className="sp-chip" disabled={pagination.page >= pagination.pages} onClick={() => setPage(pagination.page + 1)}>
            {t('history.next')}
          </button>
        </nav>
      ) : null}
    </div>
  );
};

const PlpRecord = ({ data }) => {
  const { t, day, madeOn, label } = usePlpText();
  const { record, goals, evidence, tasks } = data;
  const checkIn = nextCheckIn(goals);
  const facts = [
    ['level', label('level', record.level)],
    ['status', label('recordStatus', record.status)],
    ['focus', record.focusTrait?.name],
    ['active', goals.filter((goal) => goal.status === 'active').length],
    ['checkIn', checkIn ? day(checkIn) : t('facts.noCheckIn')],
    ['seen', Number(record.evidenceCount || 0)],
  ].filter(([, value]) => value !== undefined && value !== '');

  return (
    <>
      <dl className="student-plp-facts">
        {facts.map(([key, value]) => (
          <div key={key}><dt>{t(`facts.${key}`)}</dt><dd dir="auto">{value}</dd></div>
        ))}
      </dl>
      <section aria-labelledby="student-plp-goals">
        <h2 id="student-plp-goals">{t('goals.title')}</h2>
        {goals.length === 0 ? <p className="sp-note">{t('goals.empty')}</p> : (
          <ul className="student-plp-goals">
            {goals.map((goal) => <PlpGoalCard key={goal._id} goal={goal} tasks={tasks} />)}
          </ul>
        )}
      </section>
      <section aria-labelledby="student-plp-seen">
        <h2 id="student-plp-seen">{t('seen.title')}</h2>
        {evidence.length === 0 ? <p className="sp-note">{t('seen.empty')}</p> : (
          <ul className="sp-rows">
            {evidence.map((item) => (
              <li key={item._id} className="student-plp-seen">
                <p className="student-plp-meta">
                  <span>{label('seenType', item.type)}</span>
                  {item.traitId?.name ? <span dir="auto">{item.traitId.name}</span> : null}
                  <span>{madeOn(item.createdAt)}</span>
                </p>
                <p dir="auto">{item.note}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
};

/** My goals: the open portfolio, older ones, and the email choice. */
const PlpGoals = ({ plp }) => {
  const { t } = usePlpText();
  const { data, recordState, retryRecord, tasks, tasksState } = plp;

  return (
    <>
      <div className="student-plp-top">
        <p className="student-plp-todo">
          {tasksState === 'ready' ? <strong>{t('tasksToDo', { count: tasks.filter(isOpenTask).length })}</strong> : null}
          <Link className="sp-button sp-button--auto" to="?tab=my-tasks">{t('seeTasks')}</Link>
        </p>
        <PlpHistory plp={plp} />
      </div>
      {recordState === 'ready' ? <PlpRecord data={data} /> : null}
      {recordState === 'empty' ? <p className="sp-note">{t('noRecord')}</p> : null}
      {['loading', 'error'].includes(recordState) ? (
        <PlpState state={recordState} error={t('goals.error')} onRetry={retryRecord} />
      ) : null}
      <PlpEmailChoice />
    </>
  );
};

export default PlpGoals;
