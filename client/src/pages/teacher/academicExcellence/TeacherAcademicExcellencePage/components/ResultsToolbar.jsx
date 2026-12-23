import { ALL_STANDARDS_KEY, isAllStandards, unitOptionLabel } from '../utils/unitResultsPresentation';

const optionText = (unit, currentUnitKey, t) => {
  const label = unitOptionLabel(unit);
  const title = label.title || unit.key || '';
  const weeks = !label.startWeek || !label.endWeek
    ? ''
    : (
      label.startWeek === label.endWeek
        ? t('hub.weekSingle', { week: label.startWeek })
        : t('hub.weekRange', { start: label.startWeek, end: label.endWeek })
    );
  const base = title && weeks ? `${title} · ${weeks}` : (title || weeks);
  return unit.key === currentUnitKey ? `${base} (${t('unitResults.filters.currentTag')})` : base;
};

const ResultsToolbar = ({
  t,
  title,
  subtitle,
  classOptions,
  subjectOptions,
  selectedClassId,
  selectedSubjectId,
  onSelectClass,
  onSelectSubject,
  units,
  unitKey,
  currentUnitKey,
  onUnitChange,
  loadingUnits,
  markingCurrent,
  onMarkCurrent,
  children
}) => {
  const unitList = Array.isArray(units) ? units : [];
  const allStandards = isAllStandards(unitKey);
  const alreadyCurrent = !allStandards && Boolean(unitKey) && unitKey === currentUnitKey;

  return (
    <header className="ae-toolbar">
      <div className="ae-toolbar-title">
        <h1 title={subtitle}>{title}</h1>
      </div>

      <div className="ae-toolbar-scope">
        <select
          className="ae-select"
          value={selectedClassId}
          onChange={(event) => onSelectClass(event.target.value)}
          aria-label={t('screen.classLabel')}
          title={t('screen.classLabel')}
        >
          {classOptions.length === 0 && (
            <option value={selectedClassId}>{t('screen.loadingClasses')}</option>
          )}
          {classOptions.map((option) => (
            <option key={option.id} value={option.id}>{option.label || option.name}</option>
          ))}
        </select>

        <select
          className="ae-select"
          value={selectedSubjectId}
          onChange={(event) => onSelectSubject(event.target.value)}
          aria-label={t('screen.subjectLabel')}
          title={t('screen.subjectLabel')}
          disabled={subjectOptions.length === 0}
        >
          {subjectOptions.map((option) => (
            <option key={option.id} value={option.id}>{option.name}</option>
          ))}
        </select>

        <select
          className="ae-select ae-select-unit"
          value={unitKey}
          onChange={(event) => onUnitChange(event.target.value)}
          disabled={loadingUnits}
          aria-label={t('unitResults.filters.unitLabel')}
          title={t('unitResults.filters.unitLabel')}
        >
          <option value={ALL_STANDARDS_KEY}>{t('unitResults.filters.allStandards')}</option>
          {unitList.map((unit) => (
            <option key={unit.key} value={unit.key}>{optionText(unit, currentUnitKey, t)}</option>
          ))}
        </select>

        {alreadyCurrent && (
          <span className="ae-current-tag">{t('unitResults.filters.currentTag')}</span>
        )}
        {!allStandards && !alreadyCurrent && unitKey && onMarkCurrent && (
          <button
            type="button"
            className="ae-tool-btn"
            onClick={onMarkCurrent}
            disabled={markingCurrent || loadingUnits}
          >
            {markingCurrent ? t('unitResults.filters.markingCurrent') : t('unitResults.filters.markCurrent')}
          </button>
        )}
      </div>

      {children}
    </header>
  );
};

export default ResultsToolbar;
