import { HiOutlineDotsVertical, HiSearch } from 'react-icons/hi';
import { VIEW_SOURCE_OPTIONS } from '../utils/unitResultsPresentation';
import ClassSummaryMenu from './ClassSummaryMenu';
import LevelInfo from './LevelInfo';
import StartHereMenu from './StartHereMenu';
import ToolMenu from './ToolMenu';
import PeriodSelect from '../../../../../components/common/PeriodSelect';

const VIEWS = [
  ['current', 'unitResults.mode.currentShort'],
  ['reported', 'unitResults.mode.reported'],
  ['practice', 'unitResults.mode.practice']
];

const FiltersMenu = ({ t, sortKey, onSortChange, strands, hiddenStrands, onToggleStrand, onReset }) => {
  const active = (sortKey === 'name' ? 0 : 1) + (strands.some((strand) => hiddenStrands.includes(strand.key)) ? 1 : 0);
  return (
    <ToolMenu
      label={(
        <>
          {t('unitResults.tools.filters')}
          {active > 0 && <span className="ae-menu-badge" aria-hidden="true">{active}</span>}
        </>
      )}
      ariaLabel={active > 0 ? t('unitResults.tools.filtersOn', { count: active }) : undefined}
      panelLabel={t('unitResults.tools.filters')}
      panelClass="ae-filter-panel"
    >
      <label className="ae-menu-field">
        <span>{t('unitResults.tools.sortLabel')}</span>
        <select className="ae-control" value={sortKey} onChange={(event) => onSortChange(event.target.value)}>
          <option value="name">{t('unitResults.tools.sortName')}</option>
          <option value="support">{t('unitResults.tools.sortSupport')}</option>
          <option value="mastered">{t('unitResults.tools.sortMastered')}</option>
          {strands.map((strand) => (
            <optgroup key={strand.key} label={strand.key}>
              {strand.standards.map((standard) => (
                <option key={standard.id} value={`standard:${standard.id}`}>{standard.code || standard.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {strands.length > 0 && (
        <fieldset className="ae-strand-list">
          <legend>{t('unitResults.tools.strands')}</legend>
          {strands.map((strand) => (
            <label key={strand.key}>
              <input type="checkbox" checked={!hiddenStrands.includes(strand.key)} onChange={() => onToggleStrand(strand.key)} />
              {strand.key}
              <small>{strand.standards.length}</small>
            </label>
          ))}
        </fieldset>
      )}
      <button type="button" className="ae-control" onClick={onReset}>{t('unitResults.tools.resetFilters')}</button>
    </ToolMenu>
  );
};

const MoreMenu = ({ t, actions, teachingStatus, onViewSourcesChange }) => (
  <ToolMenu
    label={<HiOutlineDotsVertical aria-hidden="true" />}
    ariaLabel={t('unitResults.tools.more')}
    title={t('unitResults.tools.more')}
    buttonClass="is-icon"
    panelLabel={t('unitResults.tools.more')}
    panelClass="ae-more-panel"
  >
    {(close) => (
      <>
        {actions.filter(({ run }) => run).map(({ key, label, run, ...rest }) => (
          <button key={key} type="button" className="ae-menu-btn" onClick={() => { close(); run(); }} {...rest}>{label}</button>
        ))}
        {onViewSourcesChange && (
          <label className="ae-menu-field" title={t('unitResults.teaching.sourcesHint')}>
            <span>{t('unitResults.teaching.sourcesLabel')}</span>
            <select
              className="ae-control"
              value={String(teachingStatus.viewSources || teachingStatus.dropdown?.defaultSources || 2)}
              onChange={(event) => onViewSourcesChange(Number(event.target.value))}
            >
              {VIEW_SOURCE_OPTIONS.map((value) => (
                <option key={value} value={String(value)}>{t('unitResults.teaching.sourcesOption', { count: value })}</option>
              ))}
            </select>
          </label>
        )}
      </>
    )}
  </ToolMenu>
);

/** The header row after the class and subject: what the grid shows, and everything that opens from it. */
const GridTools = ({
  t,
  mode,
  onModeChange,
  period,
  onPeriodChange,
  policy,
  teachingStatus = null,
  onViewSourcesChange,
  query,
  onQueryChange,
  filters,
  summary,
  levelCount,
  startHere,
  onOpenStandard,
  actions
}) => {
  const countsSources = mode === 'current' && teachingStatus?.enabled === true && teachingStatus.dropdown?.enabled !== false;
  return (
    <>
      <PeriodSelect hideLabel className="ae-period" selectClassName="ae-control" value={period} onChange={onPeriodChange} />

      <div className="ae-view">
        <select className="ae-control" aria-label={t('unitResults.mode.label')} value={mode} onChange={(event) => onModeChange(event.target.value)}>
          {VIEWS.map(([value, labelKey]) => <option key={value} value={value}>{t(labelKey)}</option>)}
        </select>
        <LevelInfo t={t} mode={mode} policy={policy} teachingStatus={teachingStatus} />
      </div>

      <label className="ae-control ae-search">
        <HiSearch aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t('unitResults.tools.searchPlaceholder')}
          aria-label={t('unitResults.tools.searchPlaceholder')}
        />
      </label>

      <FiltersMenu t={t} {...filters} />
      <ClassSummaryMenu t={t} mode={mode} levelCount={levelCount} summary={summary} />
      <StartHereMenu t={t} items={startHere} disabled={!summary} onOpenStandard={onOpenStandard} />
      <MoreMenu
        t={t}
        actions={actions}
        teachingStatus={teachingStatus}
        onViewSourcesChange={countsSources ? onViewSourcesChange : undefined}
      />
    </>
  );
};

export default GridTools;
