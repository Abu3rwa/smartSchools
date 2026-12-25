import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useExtraWork } from '../../../../../hooks/useStudentWork';
import WorkRow from '../../../../../components/student/WorkRow';
import { categoryLabel } from '../../../../../utils/workCategoryLabel';
import { homeTabRows } from '../utils/homeWork';

const TABS = ['all', 'practice', 'tests', 'reading', 'goals'];

/**
 * A short list of what is left to do. MAP, SkillPath, reading and goals are
 * asked for only when their tab is opened, to keep the first load small.
 */
const HomeWork = ({ rows, categories, features, loading, error, onRetry }) => {
  const { t, i18n } = useTranslation('assignments');
  const [tab, setTab] = useState('all');
  const map = useExtraWork('map', tab === 'practice' && features?.mapTestPrep !== false);
  const skillpath = useExtraWork('skillpath', tab === 'practice');
  const reading = useExtraWork('reading', tab === 'reading' && features?.readingAssistant !== false);
  const plp = useExtraWork('plp', tab === 'goals');

  const extra = { practice: [map, skillpath], reading: [reading], goals: [plp] }[tab] || [];
  const isLoading = extra.some((part) => part.loading) || (tab !== 'goals' && loading);
  const hasError = extra.some((part) => part.error) || (tab !== 'goals' && error);
  const shown = homeTabRows({ tab, rows, extra: extra.flatMap((part) => part.rows) });
  const retry = () => {
    if (error) onRetry();
    extra.filter((part) => part.error).forEach((part) => part.reload());
  };

  const typeOf = (row) => {
    const category = categories.find(({ key }) => key === row.category);
    if (category) return categoryLabel(category, t, i18n.language);
    return t(`work.types.${row.category}`, { defaultValue: '' }) || categoryLabel({ key: row.category }, t);
  };

  return (
    <section className="student-home-work" aria-labelledby="student-home-work-title">
      <div className="student-home-head">
        <h2 id="student-home-work-title">{t('work.title')}</h2>
        <Link to="/portal/my-assignments">{t('work.home.seeAll')}</Link>
      </div>
      <div className="sp-chips" role="group" aria-label={t('student.filters.type')}>
        {TABS.map((id) => (
          <button key={id} type="button" className="sp-chip" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t(`work.home.tabs.${id}`)}
          </button>
        ))}
      </div>
      {shown.length > 0 ? (
        <ul className="sp-rows">
          {shown.map((row) => (
            <WorkRow
              key={`${row.category}-${row.id}`}
              row={row}
              type={typeOf(row)}
              color={categories.find(({ key }) => key === row.category)?.color}
            />
          ))}
        </ul>
      ) : null}
      {isLoading && shown.length === 0 ? (
        <div className="sp-loading" role="status" aria-label={t('work.loading')}><span /><span /><span /></div>
      ) : null}
      {hasError ? (
        <div className="sp-note" role="alert">
          <p>{t('student.sourceErrors.partial')}</p>
          <button type="button" className="sp-button" onClick={retry}>{t('student.error.retry')}</button>
        </div>
      ) : null}
      {!isLoading && !hasError && shown.length === 0 ? <p className="sp-note">{t('work.home.nothing')}</p> : null}
    </section>
  );
};

export default HomeWork;
