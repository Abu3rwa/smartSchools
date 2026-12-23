import { memo } from 'react';
import { useTranslation } from 'react-i18next';

const ReportConfigurationSection = ({ reportTypes, languages, formData, onChange }) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('configTitle')}</h3>
      </div>

      <div className="rg-field">
        <label className="rg-label" htmlFor="reportType">{t('reportTypeLabel')}</label>
        <select
          id="reportType"
          name="reportType"
          className="rg-select"
          value={formData.reportType}
          onChange={onChange}
        >
          {reportTypes.map((type) => (
            <option key={type.value} value={type.value}>
              {t(type.labelKey)}
            </option>
          ))}
        </select>
      </div>

      <div className="rg-field">
        <label className="rg-label" htmlFor="primaryLanguage">{t('primaryLanguage')}</label>
        <select
          id="primaryLanguage"
          name="primaryLanguage"
          className="rg-select"
          value={formData.primaryLanguage}
          onChange={onChange}
        >
          {languages.map((lang) => (
            <option key={lang.value} value={lang.value}>
              {t(lang.labelKey)}
            </option>
          ))}
        </select>
      </div>

      <div className="rg-field">
        <label className="rg-label" htmlFor="secondaryLanguage">{t('secondaryLanguage')}</label>
        <select
          id="secondaryLanguage"
          name="secondaryLanguage"
          className="rg-select"
          value={formData.secondaryLanguage}
          onChange={onChange}
        >
          <option value="">{t('languageNone')}</option>
          {languages
            .filter((lang) => lang.value !== formData.primaryLanguage)
            .map((lang) => (
              <option key={lang.value} value={lang.value}>
                {t(lang.labelKey)}
              </option>
            ))}
        </select>
      </div>

      {formData.reportType === 'custom' && (
        <div className="rg-field">
          <span className="rg-label">{t('dateRangeLabel')}</span>
          <div className="rg-date-row">
            <input
              type="date"
              className="rg-input"
              id="dateRange.startDate"
              name="dateRange.startDate"
              value={formData.dateRange.startDate}
              onChange={onChange}
              aria-label={t('startDate')}
              title={t('startDate')}
            />
            <input
              type="date"
              className="rg-input"
              id="dateRange.endDate"
              name="dateRange.endDate"
              value={formData.dateRange.endDate}
              onChange={onChange}
              aria-label={t('endDate')}
              title={t('endDate')}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default memo(ReportConfigurationSection);
