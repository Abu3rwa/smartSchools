import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localeOf } from '../../../../../utils/studentWork';
import { formatDisplayText } from '../../../../../utils/gradeLabels';
import { NO_DATES, hasDates } from '../myGradesModel';

const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1));

// A day such as 2026-11-01, read as that day in every time zone.
const dayText = (day, locale) => {
  const date = new Date(`${day}T00:00`);
  return Number.isNaN(date.getTime()) ? day : date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
};

const TypeButtons = ({ options, chosen, onChoose }) => {
  const { t } = useTranslation('studentGrades');
  const label = (key) => t([`categories.${key}`, `types.${key}`], { defaultValue: formatDisplayText(key) });
  return (
    <div className="sp-chips" role="group" aria-label={t('table.columns.type')}>
      {['', ...options].map((key) => (
        <button key={key} type="button" className="sp-chip" aria-pressed={key === chosen} onClick={() => onChoose(key)}>
          {key ? label(key) : t('filters.all')}
        </button>
      ))}
    </div>
  );
};

const DatePanel = ({ filters, onChange }) => {
  const { t } = useTranslation('studentGrades');
  const field = (key) => ({ value: filters[key], onChange: (event) => onChange({ [key]: event.target.value }) });
  return (
    <div className="mg-dates" id="mg-dates">
      <label>
        <span>{t('filters.semester')}</span>
        <select {...field('semester')}>
          <option value="">{t('filters.all')}</option>
          <option value="1">{t('filters.semester1')}</option>
          <option value="2">{t('filters.semester2')}</option>
        </select>
      </label>
      <label>
        <span>{t('filters.month')}</span>
        <select {...field('month')}>
          <option value="">{t('filters.allMonths')}</option>
          {MONTHS.map((month) => <option key={month} value={month}>{t(`months.${month}`)}</option>)}
        </select>
      </label>
      <label>
        <span>{t('filters.startDate')}</span>
        <input type="date" max={filters.endDate || undefined} {...field('startDate')} />
      </label>
      <label>
        <span>{t('filters.endDate')}</span>
        <input type="date" min={filters.startDate || undefined} {...field('endDate')} />
      </label>
    </div>
  );
};

/** The types as buttons, and the dates behind "Choose dates". */
const GradeFilters = ({ filters, options, onChange }) => {
  const { t, i18n } = useTranslation('studentGrades');
  const [open, setOpen] = useState(false);
  const locale = localeOf(i18n.language);
  const { semester, month, startDate, endDate } = filters;
  const active = [
    semester && t(`filters.semester${semester}`),
    month && t(`months.${month}`),
    startDate && t('dates.from', { date: dayText(startDate, locale) }),
    endDate && t('dates.to', { date: dayText(endDate, locale) }),
  ].filter(Boolean);

  return (
    <div className="mg-filters">
      <div className="mg-filter-row">
        <TypeButtons options={options} chosen={filters.category} onChoose={(category) => onChange({ category })} />
        <button
          type="button"
          className="mg-dates-button"
          aria-expanded={open}
          aria-controls={open ? 'mg-dates' : undefined}
          onClick={() => setOpen(!open)}
        >
          {t('dates.choose')}
        </button>
      </div>
      {open ? <DatePanel filters={filters} onChange={onChange} /> : null}
      <div role="status">
        {hasDates(filters) ? (
          <div className="mg-dates-on">
            <p>{t('dates.on')} <strong>{active.join(' · ')}</strong></p>
            <button type="button" className="sp-chip" aria-label={t('dates.clearLabel')} onClick={() => onChange(NO_DATES)}>
              {t('dates.clear')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default GradeFilters;
