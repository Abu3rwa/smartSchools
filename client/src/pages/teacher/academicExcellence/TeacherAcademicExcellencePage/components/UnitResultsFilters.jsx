import { unitOptionLabel } from '../utils/unitResultsPresentation';

const optionText = (unit, t) => {
  const label = unitOptionLabel(unit);
  const title = label.title || unit.key || '';
  if (!label.startWeek || !label.endWeek) return title;
  const weeks = label.startWeek === label.endWeek
    ? t('hub.weekSingle', { week: label.startWeek })
    : t('hub.weekRange', { start: label.startWeek, end: label.endWeek });
  return title ? `${title} · ${weeks}` : weeks;
};

const UnitResultsFilters = ({
  units,
  unitKey,
  onUnitChange,
  classLabel,
  subjectLabel,
  loading,
  t
}) => {
  const unitList = Array.isArray(units) ? units : [];
  const disabled = loading || unitList.length === 0;

  return (
    <div className="unit-results-filters">
      <div className="unit-results-scope">
        <span className="unit-results-scope-item">
          <span className="unit-results-scope-label">{t('unitResults.scope.class')}</span>
          <span className="unit-results-scope-value">{classLabel || '—'}</span>
        </span>
        <span className="unit-results-scope-item">
          <span className="unit-results-scope-label">{t('unitResults.scope.subject')}</span>
          <span className="unit-results-scope-value">{subjectLabel || '—'}</span>
        </span>
      </div>
      <label className="unit-results-unit-field">
        <span className="unit-results-scope-label">{t('unitResults.filters.unitLabel')}</span>
        <select
          className="teacher-ae-select"
          value={unitKey}
          onChange={(event) => onUnitChange(event.target.value)}
          disabled={disabled}
          aria-label={t('unitResults.filters.unitLabel')}
        >
          <option value="">{t('unitResults.filters.unitPlaceholder')}</option>
          {unitList.map((unit) => (
            <option key={unit.key} value={unit.key}>{optionText(unit, t)}</option>
          ))}
        </select>
      </label>
    </div>
  );
};

export default UnitResultsFilters;
