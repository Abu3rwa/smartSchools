import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const STATES = ['upcoming', 'active', 'needs_review', 'completed'];
const SEMESTERS = { 1: 'first', 2: 'second' };
const SORTS = ['assignedDate', 'dueDate', 'title'];

const Choice = ({ label, value, onChange, children, disabled = false }) => (
  <label className="my-work-choice">
    <span>{label}</span>
    <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      {children}
    </select>
  </label>
);

const AssignmentsToolbar = ({
  search,
  onSearch,
  filters,
  sort,
  view,
  views,
  chips,
  total,
  subjects,
  years,
  year,
  yearsLoading,
  onChange,
}) => {
  const { t } = useTranslation('assignments');
  const { category, state, subject, semester } = filters;
  // Filters that are on are never hidden.
  const hiddenInUse = Boolean(state || semester);
  const [open, setOpen] = useState(false);
  const showMore = open || hiddenInUse;

  return (
    <div className="my-work-toolbar">
      <div className="my-work-fields">
        <label className="my-work-search">
          <span>{t('student.filters.search')}</span>
          <input
            type="search"
            value={search}
            placeholder={t('work.searchPlaceholder')}
            autoComplete="off"
            onChange={(event) => onSearch(event.target.value)}
          />
        </label>
        {subjects.length > 1 || subject ? (
          <Choice label={t('student.filters.subject')} value={subject} onChange={(value) => onChange({ subject: value })}>
            <option value="">{t('student.filters.allSubjects')}</option>
            {subjects.map(({ id, name }) => (
              <option key={id} value={id}>{name || t('student.filters.subjectFallback')}</option>
            ))}
          </Choice>
        ) : null}
        <Choice label={t('student.filters.sort')} value={sort} onChange={(value) => onChange({ sort: value })}>
          {SORTS.map((value) => <option key={value} value={value}>{t(`student.filters.sorts.${value}`)}</option>)}
        </Choice>
        <button
          type="button"
          className="my-work-more"
          aria-expanded={showMore}
          disabled={hiddenInUse}
          onClick={() => setOpen(!open)}
        >
          {t('work.moreFilters')}
        </button>
      </div>

      {showMore ? (
        <div className="my-work-fields">
          <Choice label={t('student.filters.state')} value={state} onChange={(value) => onChange({ state: value })}>
            <option value="">{t('student.filters.allStates')}</option>
            {STATES.map((value) => <option key={value} value={value}>{t(`student.filters.states.${value}`)}</option>)}
          </Choice>
          <Choice label={t('student.filters.semester')} value={semester} onChange={(value) => onChange({ semester: value })}>
            <option value="">{t('student.filters.allSemesters')}</option>
            {Object.entries(SEMESTERS).map(([value, name]) => (
              <option key={value} value={value}>{t(`student.filters.semesters.${name}`)}</option>
            ))}
          </Choice>
          {years.length > 1 ? (
            <Choice label={t('student.filters.year')} value={year} disabled={yearsLoading} onChange={(value) => onChange({ year: value })}>
              {years.map((value) => <option key={value} value={value}>{value}</option>)}
            </Choice>
          ) : null}
        </div>
      ) : null}

      <div className="my-work-switches">
        <div className="sp-chips" role="group" aria-label={t('student.filters.category')}>
          <button type="button" className="sp-chip" aria-pressed={!category} onClick={() => onChange({ category: '' })}>
            {t('student.filters.all')} {total > 0 ? <bdi>{total}</bdi> : null}
          </button>
          {chips.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              className="sp-chip"
              aria-pressed={category === key}
              onClick={() => onChange({ category: category === key ? '' : key })}
            >
              {label} <bdi>{count}</bdi>
            </button>
          ))}
        </div>
        <div className="my-work-view">
          <span id="my-work-view-label">{t('work.showBy')}</span>
          <div role="group" aria-labelledby="my-work-view-label">
            {views.map((value) => (
              <button key={value} type="button" aria-pressed={view === value} onClick={() => onChange({ view: value })}>
                {t(`work.views.${value}`)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AssignmentsToolbar;
