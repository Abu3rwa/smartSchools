import { useEffect, useState } from 'react';
import {
  HiOutlineDotsVertical,
  HiOutlineInformationCircle,
  HiSearch
} from 'react-icons/hi';
import {
  levelBands,
  startHereChipParts,
  VIEW_SOURCE_OPTIONS
} from '../utils/unitResultsPresentation';
import Legend from './Legend';
import UnitSelect from './UnitSelect';
import PeriodSelect from '../../../../../components/common/PeriodSelect';

const STATUS_LEVELS = [
  ['met', 'met'],
  ['not_yet', 'notYet'],
  ['no_evidence', 'noEvidence']
];

// With the new scoring switch on, Approaching has its own filter.
const TEACHING_STATUS_LEVELS = [
  ['met', 'met'],
  ['approaching', 'approaching'],
  ['not_yet', 'notYet'],
  ['no_evidence', 'noEvidence']
];

const closeDetails = (event) => {
  event.currentTarget.closest('details')?.removeAttribute('open');
};

// Other screens, such as the dashboard, work with the class's current unit. The
// grid shows all standards whichever unit this is.
const CurrentUnitPicker = ({ t, units, unitKey = '', busy, onSet }) => {
  const [picked, setPicked] = useState(unitKey);
  return (
    <div className="ae-menu-section ae-current-unit">
      <span className="ae-menu-section-title">{t('unitResults.filters.setCurrent')}</span>
      <UnitSelect
        t={t}
        units={units}
        value={picked}
        currentUnitKey={unitKey}
        onChange={setPicked}
        label={t('unitResults.filters.setCurrent')}
        placeholder={t('unitResults.filters.unitPlaceholder')}
        disabled={busy}
      />
      <button
        type="button"
        className="ae-menu-action"
        onClick={() => onSet(picked)}
        disabled={busy || !picked || picked === unitKey}
      >
        {busy ? t('unitResults.filters.markingCurrent') : t('unitResults.filters.setCurrentAction')}
      </button>
    </div>
  );
};

const GridTools = ({
  t,
  mode,
  onModeChange,
  period,
  onPeriodChange,
  showMode,
  startHere,
  onResponses,
  responsesDisabled,
  onSummaryList,
  currentUnit = null,
  onRefresh,
  refreshing,
  onGuide,
  focusMode,
  onToggleFocus,
  query,
  onQueryChange,
  needsSupportOnly,
  onToggleNeedsSupport,
  inSupportOnly,
  onToggleInSupport,
  statusFilter,
  onStatusFilter,
  sortKey,
  onSortChange,
  allStrands,
  hiddenStrands,
  onToggleStrand,
  onShowAllStrands,
  onExport,
  onPrint,
  actionsDisabled,
  policy,
  teachingStatus = null,
  onViewSourcesChange
}) => {
  const reportedMode = mode === 'reported';
  const teachingOn = teachingStatus?.enabled === true;
  const showSourcesDropdown = teachingOn && !reportedMode
    && teachingStatus?.dropdown?.enabled !== false && typeof onViewSourcesChange === 'function';
  const focusLabel = focusMode
    ? t('unitResults.tools.exitFocusMode')
    : t('unitResults.tools.focusMode');
  const startItems = startHere?.items || [];
  const bands = levelBands(policy);
  const bandsText = t('unitResults.mode.bands', {
    developing: bands.developing,
    developingTop: bands.developingTop,
    meets: bands.meets
  });
  const modeInfo = [
    t('unitResults.mode.currentExplain'),
    t('unitResults.mode.reportedExplain'),
    bandsText
  ].join('\n');

  useEffect(() => {
    const clampPanels = () => {
      const margin = 8;
      const viewport = window.innerWidth;
      document.querySelectorAll('details.ae-menu[open] > .ae-menu-panel').forEach((panel) => {
        panel.style.transform = '';
        const rect = panel.getBoundingClientRect();
        let shift = 0;
        if (rect.right > viewport - margin) shift = viewport - margin - rect.right;
        if (rect.left + shift < margin) shift = margin - rect.left;
        if (shift) panel.style.transform = `translateX(${shift}px)`;
      });
    };
    const handleMenuEvent = (event) => {
      if (event.type === 'toggle') {
        clampPanels();
        return;
      }
      const openMenus = document.querySelectorAll('details.ae-menu[open]');
      if (!openMenus.length) return;
      if (event.type === 'keydown') {
        if (event.key === 'Escape') {
          openMenus.forEach((menu) => menu.removeAttribute('open'));
        }
        return;
      }
      let closed = false;
      openMenus.forEach((menu) => {
        if (!menu.contains(event.target)) {
          menu.removeAttribute('open');
          closed = true;
        }
      });
      if (!closed) clampPanels();
    };
    document.addEventListener('click', handleMenuEvent);
    document.addEventListener('keydown', handleMenuEvent);
    document.addEventListener('toggle', handleMenuEvent, true);
    window.addEventListener('resize', clampPanels);
    return () => {
      document.removeEventListener('click', handleMenuEvent);
      document.removeEventListener('keydown', handleMenuEvent);
      document.removeEventListener('toggle', handleMenuEvent, true);
      window.removeEventListener('resize', clampPanels);
    };
  }, []);

  return (
    <>
    {showMode && (
      <>
        <div className="ae-mode-group">
          <select
            className="ae-select"
            value={mode}
            onChange={(event) => onModeChange(event.target.value)}
            aria-label={t('unitResults.mode.label')}
            title={t('unitResults.mode.label')}
          >
            <option value="current">{t('unitResults.mode.currentShort')}</option>
            <option value="reported">{t('unitResults.mode.reported')}</option>
          </select>
          <span
            className="ae-mode-info"
            title={modeInfo}
            aria-label={modeInfo}
            role="img"
          >
            <HiOutlineInformationCircle aria-hidden="true" />
          </span>
        </div>
        <PeriodSelect
          className="ae-period-field"
          selectClassName="ae-compact-select"
          value={period}
          onChange={onPeriodChange}
          hideLabel
        />
        {showSourcesDropdown && (
          <label className="ae-sources-field" title={t('unitResults.teaching.sourcesHint')}>
            <span>{t('unitResults.teaching.sourcesShort')}</span>
            <select
              className="ae-compact-select"
              value={String(teachingStatus.viewSources || teachingStatus.dropdown?.defaultSources || 2)}
              onChange={(event) => onViewSourcesChange(Number(event.target.value))}
              aria-label={t('unitResults.teaching.sourcesLabel')}
            >
              {VIEW_SOURCE_OPTIONS.map((value) => (
                <option key={value} value={String(value)}>
                  {t('unitResults.teaching.sourcesOption', { count: value })}
                </option>
              ))}
            </select>
          </label>
        )}
      </>
    )}

    <label className="ae-search">
      <HiSearch aria-hidden="true" />
      <input
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder={t('unitResults.tools.searchPlaceholder')}
        aria-label={t('unitResults.tools.searchPlaceholder')}
      />
    </label>

    {startHere && (
      <details className="ae-menu ae-start-menu">
        <summary className="ae-menu-trigger" title={t('unitResults.startHere.title')}>
          <span>{t('unitResults.startHere.title')}</span>
          {startItems.length > 0 && (
            <span className="ae-menu-badge">{startItems.length}</span>
          )}
        </summary>
        <div className="ae-menu-panel ae-start-panel">
          {startHere.hint && <p className="ae-start-here-hint">{startHere.hint}</p>}
          {startItems.length === 0 ? (
            <p className="ae-start-here-empty">{t('unitResults.startHere.empty')}</p>
          ) : (
            <ul className="ae-start-here-list">
              {startItems.map((item) => {
                const { standard } = item;
                const { code, notYet, assessed, ratio, decision } = startHereChipParts(item);
                const shortAction = t(`unitResults.responseTag.${decision}`, {
                  defaultValue: t('unitResults.responseTag.none')
                });
                const fullText = [
                  standard.name || code,
                  t('unitResults.startHere.line', { notYet, assessed }),
                  t(`unitResults.startHere.action.${decision}`, { defaultValue: shortAction })
                ].filter(Boolean).join(' · ');
                return (
                  <li key={standard.id}>
                    <button
                      type="button"
                      className="ae-start-here-item"
                      onClick={(event) => {
                        closeDetails(event);
                        startHere.onOpen(standard.id);
                      }}
                      title={fullText}
                    >
                      <span className="ae-start-here-head">
                        <span className="ae-start-here-code">{code}</span>
                        <span className="ae-start-here-stat">{ratio}</span>
                        <span className="ae-start-here-stat">{shortAction}</span>
                      </span>
                      {standard.name && (
                        <span className="ae-start-here-name" dir="auto">{standard.name}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </details>
    )}

    <details className="ae-menu ae-filter-menu">
      <summary className="ae-menu-trigger">{t('unitResults.tools.filters')}</summary>
      <div className="ae-menu-panel ae-filter-panel">
        {!reportedMode && (
          <label className="ae-menu-field">
            <span>{t('unitResults.tools.statusLabel')}</span>
            <select
              className="ae-compact-select"
              value={statusFilter}
              onChange={(event) => onStatusFilter(event.target.value)}
              aria-label={t('unitResults.tools.statusLabel')}
            >
              <option value="all">{t('unitResults.tools.statusAll')}</option>
              {(teachingOn ? TEACHING_STATUS_LEVELS : STATUS_LEVELS).map(([value, key]) => (
                <option key={value} value={value}>{t(`unitResults.levels.${key}`)}</option>
              ))}
            </select>
          </label>
        )}

        <label className="ae-menu-field">
          <span>{t('unitResults.tools.sortLabel')}</span>
          <select
            className="ae-compact-select"
            value={sortKey}
            onChange={(event) => onSortChange(event.target.value)}
            aria-label={t('unitResults.tools.sortLabel')}
          >
            <option value="name">{t('unitResults.tools.sortName')}</option>
            {!reportedMode && <option value="mastered">{t('unitResults.tools.sortMastered')}</option>}
            {!reportedMode && <option value="support">{t('unitResults.tools.sortSupport')}</option>}
            {allStrands.map((strand) => (
              <optgroup key={strand.key} label={strand.key}>
                {strand.standards.map((standard) => (
                  <option key={standard.id} value={`standard:${standard.id}`}>
                    {standard.code || standard.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        {!reportedMode && (
          <label className="ae-menu-item">
            <input
              type="checkbox"
              checked={needsSupportOnly}
              onChange={onToggleNeedsSupport}
            />
            <span>{t('unitResults.tools.needsSupport')}</span>
          </label>
        )}

        {!reportedMode && (
          <label className="ae-menu-item">
            <input
              type="checkbox"
              checked={inSupportOnly}
              onChange={onToggleInSupport}
            />
            <span>{t('unitResults.tools.inSupport')}</span>
          </label>
        )}

        <div className="ae-menu-section">
          <span className="ae-menu-section-title">{t('unitResults.tools.strands')}</span>
          {allStrands.map((strand) => (
            <label key={strand.key} className="ae-menu-item">
              <input
                type="checkbox"
                checked={!hiddenStrands.includes(strand.key)}
                onChange={() => onToggleStrand(strand.key)}
              />
              <span>{strand.key}</span>
              <span className="ae-menu-count">{strand.standards.length}</span>
            </label>
          ))}
          <button type="button" className="ae-menu-action" onClick={onShowAllStrands}>
            {t('unitResults.tools.showAllStrands')}
          </button>
        </div>
      </div>
    </details>

    <details className="ae-menu ae-menu-end ae-more-menu">
      <summary
        className="ae-menu-trigger ae-icon-btn"
        aria-label={t('unitResults.tools.more')}
        title={t('unitResults.tools.more')}
      >
        <HiOutlineDotsVertical aria-hidden="true" />
      </summary>
      <div className="ae-menu-panel ae-more-panel">
        <button
          type="button"
          className="ae-menu-btn"
          onClick={(event) => { closeDetails(event); onResponses(); }}
          disabled={responsesDisabled}
        >
          {t('unitResults.tools.responses')}
        </button>
        {onSummaryList && (
          <button
            type="button"
            className="ae-menu-btn"
            onClick={(event) => { closeDetails(event); onSummaryList(); }}
          >
            {t('narrative.open')}
          </button>
        )}
        <button
          type="button"
          className="ae-menu-btn"
          onClick={(event) => { closeDetails(event); onRefresh(); }}
          disabled={refreshing}
        >
          {t('unitResults.refresh')}
        </button>
        <button
          type="button"
          className="ae-menu-btn"
          onClick={(event) => { closeDetails(event); onGuide(); }}
        >
          {t('guide.open')}
        </button>
        <button
          type="button"
          className="ae-menu-btn"
          onClick={(event) => { closeDetails(event); onExport(); }}
          disabled={actionsDisabled || reportedMode}
          title={reportedMode ? t('unitResults.tools.exportCurrentOnly') : undefined}
        >
          {t('unitResults.tools.exportCsv')}
        </button>
        <button
          type="button"
          className="ae-menu-btn"
          onClick={(event) => { closeDetails(event); onPrint(); }}
          disabled={actionsDisabled}
        >
          {t('unitResults.tools.print')}
        </button>
        <button
          type="button"
          className={`ae-menu-btn${focusMode ? ' is-active' : ''}`}
          onClick={(event) => { closeDetails(event); onToggleFocus(); }}
          aria-pressed={focusMode}
        >
          {focusLabel}
        </button>
        {currentUnit && <CurrentUnitPicker key={currentUnit.unitKey} t={t} {...currentUnit} />}
      </div>
    </details>

    <div className="ae-tools-legend">
      <Legend t={t} mode={mode} policy={policy} teachingStatus={teachingStatus} />
    </div>
    </>
  );
};

export default GridTools;
