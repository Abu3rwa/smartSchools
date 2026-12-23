import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineChevronDown } from 'react-icons/hi2';
import SourceStatus from './SourceStatus';

const DataUsedPanel = ({ evidence, expanded, onToggle }) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <div className="rg-panel">
      <button type="button" className="rg-data-toggle" aria-expanded={expanded} onClick={onToggle}>
        <h3>{t('dataUsedTitle')}</h3>
        <HiOutlineChevronDown className={`rg-chevron ${expanded ? 'is-open' : ''}`} aria-hidden="true" />
      </button>
      <p className="rg-data-summary">
        {t('dataUsedSummary', {
          records: evidence.totalRecordCount,
          sources: evidence.availableSources?.length || 0
        })}
      </p>
      {evidence.failedSources?.length > 0 && (
        <p className="rg-notice is-warn">{t('dataUsedPartial')}</p>
      )}
      {expanded && (
        <ul className="rg-data-body">
          {Object.entries(evidence.sources || {}).map(([key, source]) => (
            <li
              key={key}
              className="rg-data-row"
              title={source.status === 'failed' ? source.error || t('sourceUnreadable') : undefined}
            >
              <span>{t(`source.${key}`)}</span>
              <SourceStatus source={source} sourceKey={key} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default memo(DataUsedPanel);
