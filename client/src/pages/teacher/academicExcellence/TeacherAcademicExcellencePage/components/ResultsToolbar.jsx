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
  mode,
  onModeChange,
  showMode,
  onResponses,
  responsesDisabled,
  onSummaryList,
  summariesDisabled,
  onRefresh,
  refreshing,
  onGuide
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
          {classOptions.map((option) => (
            <option key={option.id} value={option.id}>{option.name}</option>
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

      <div className="ae-toolbar-actions">
        {showMode && (
          <div className="ae-segmented" role="group" aria-label={t('unitResults.mode.label')}>
            <button
              type="button"
              className={mode === 'current' ? 'active' : ''}
              aria-pressed={mode === 'current'}
              onClick={() => onModeChange('current')}
            >
              {t('unitResults.mode.current')}
            </button>
            <button
              type="button"
              className={mode === 'reported' ? 'active' : ''}
              aria-pressed={mode === 'reported'}
              onClick={() => onModeChange('reported')}
            >
              {t('unitResults.mode.reported')}
            </button>
          </div>
        )}
        {showMode && mode === 'reported' && (
          <span className="ae-mode-caption">{t('unitResults.mode.reportedCaption')}</span>
        )}
        <button type="button" className="ae-tool-btn" onClick={onResponses} disabled={responsesDisabled}>
          {t('unitResults.tools.responses')}
        </button>
        {onSummaryList && (
          <button
            type="button"
            className="ae-tool-btn"
            onClick={onSummaryList}
            disabled={summariesDisabled}
            title={summariesDisabled ? t('narrative.pickUnitFirst') : undefined}
          >
            {t('narrative.open')}
          </button>
        )}
        <button type="button" className="ae-tool-btn" onClick={onRefresh} disabled={refreshing}>
          {t('unitResults.refresh')}
        </button>
        <button type="button" className="ae-tool-btn" onClick={onGuide}>
          {t('guide.open')}
        </button>
      </div>
    </header>
  );
};

export default ResultsToolbar;
