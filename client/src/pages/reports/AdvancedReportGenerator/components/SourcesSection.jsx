import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { SOURCES } from '../constants';
import { summarizeEvidenceSources } from '../reportDeliveryUi';
import SourceStatus from './SourceStatus';

const SourcesSection = ({ selected, studentId, checked, checking, checkError, onChange, onCheck }) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('dataSourcesTitle')}</h3>
        <span className="rg-hint">{t('sourcesSelected', { selected: selected.length })}</span>
      </div>
      <div className="rg-source-grid">
        {SOURCES.map((source) => (
          <label key={source.key} className="rg-source-item">
            <input
              type="checkbox"
              name="sources"
              value={source.key}
              checked={selected.includes(source.key)}
              onChange={onChange}
            />
            <span className="rg-source-text">
              <span className="rg-source-name">{t(`source.${source.key}`)}</span>
              <SourceStatus source={checked?.[source.key]} sourceKey={source.key} />
            </span>
          </label>
        ))}
      </div>
      {checked && (
        <p className="rg-data-summary" role="status">{t('sourcesWithData', summarizeEvidenceSources(checked))}</p>
      )}
      <div className="rg-check-row">
        <button
          type="button"
          className="rg-btn rg-btn-secondary"
          onClick={onCheck}
          disabled={checking || !studentId || !selected.length}
        >
          {checking ? t('checkingSources') : t('checkSources')}
        </button>
        <span className="rg-hint">
          {!studentId
            ? t('checkRequiresStudent')
            : !selected.length ? t('checkRequiresSources') : t('checkHint')}
        </span>
      </div>
      {checkError && (
        <p className="rg-field-error" role="alert" dir="auto">{checkError}</p>
      )}
    </div>
  );
};

export default memo(SourcesSection);
