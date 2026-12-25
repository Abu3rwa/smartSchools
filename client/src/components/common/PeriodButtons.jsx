import { useTranslation } from 'react-i18next';
import { PERIODS } from './periods';

/** The same choice as PeriodSelect, with all three periods in view. */
const PeriodButtons = ({ value, onChange, className, disabled = false }) => {
  const { t } = useTranslation('curriculumLoop');
  return (
    <div className={className} role="group" aria-label={t('period.label')}>
      {PERIODS.map((period) => (
        <button
          key={period}
          type="button"
          aria-pressed={value === period}
          onClick={() => onChange(period)}
          disabled={disabled}
        >
          {t(`period.${period}`)}
        </button>
      ))}
    </div>
  );
};

export default PeriodButtons;
