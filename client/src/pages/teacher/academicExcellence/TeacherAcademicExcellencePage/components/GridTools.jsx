import { HiSearch } from 'react-icons/hi';
import Legend from './Legend';

const STATUS_LEVELS = [
  ['met', 'met'],
  ['not_yet', 'notYet'],
  ['insufficient', 'insufficient'],
  ['no_evidence', 'noEvidence']
];

const GridTools = ({
  t,
  mode,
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
  actionsDisabled
}) => {
  const reportedMode = mode === 'reported';
  return (
  <div className="ae-tools">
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

    {!reportedMode && (
      <button
        type="button"
        className={`ae-chip-btn${needsSupportOnly ? ' active' : ''}`}
        aria-pressed={needsSupportOnly}
        onClick={onToggleNeedsSupport}
      >
        {t('unitResults.tools.needsSupport')}
      </button>
    )}

    {!reportedMode && (
      <button
        type="button"
        className={`ae-chip-btn${inSupportOnly ? ' active' : ''}`}
        aria-pressed={inSupportOnly}
        onClick={onToggleInSupport}
      >
        {t('unitResults.tools.inSupport')}
      </button>
    )}

    {!reportedMode && (
      <select
        className="ae-compact-select"
        value={statusFilter}
        onChange={(event) => onStatusFilter(event.target.value)}
        aria-label={t('unitResults.tools.statusLabel')}
      >
        <option value="all">{t('unitResults.tools.statusAll')}</option>
        {STATUS_LEVELS.map(([value, key]) => (
          <option key={value} value={value}>{t(`unitResults.levels.${key}`)}</option>
        ))}
      </select>
    )}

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

    <details className="ae-menu">
      <summary className="ae-menu-trigger">{t('unitResults.tools.strands')}</summary>
      <div className="ae-menu-panel">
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
    </details>

    <button
      type="button"
      className="ae-tool-btn"
      onClick={onExport}
      disabled={actionsDisabled || reportedMode}
      title={reportedMode ? t('unitResults.tools.exportCurrentOnly') : undefined}
    >
      {t('unitResults.tools.exportCsv')}
    </button>
    <button type="button" className="ae-tool-btn" onClick={onPrint} disabled={actionsDisabled}>
      {t('unitResults.tools.print')}
    </button>

    <div className="ae-tools-legend">
      <Legend t={t} mode={mode} />
    </div>
  </div>
  );
};

export default GridTools;
