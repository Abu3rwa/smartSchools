import { useTranslation } from 'react-i18next';

const PERIODS = ['full_year', 'semester_1', 'semester_2'];

/** Full year, semester 1 or semester 2, for any standards screen. */
const PeriodSelect = ({ value, onChange, className, selectClassName, disabled = false, hideLabel = false }) => {
  const { t } = useTranslation('curriculumLoop');
  return (
    <label className={className}>
      {!hideLabel && <span>{t('period.label')}</span>}
      <select
        className={selectClassName}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-label={hideLabel ? t('period.label') : undefined}
        title={hideLabel ? t('period.label') : undefined}
      >
        {PERIODS.map((period) => <option key={period} value={period}>{t(`period.${period}`)}</option>)}
      </select>
    </label>
  );
};

export default PeriodSelect;
