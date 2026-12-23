import { useTranslation } from 'react-i18next';
import { HiCheckCircle, HiMinusCircle, HiXCircle } from 'react-icons/hi2';
import { sourceStatusCopy, sourceStatusParams, sourceStatusTone } from '../reportDeliveryUi';

const ICONS = { 'is-green': HiCheckCircle, 'is-grey': HiMinusCircle, 'is-red': HiXCircle };

// What one source holds. The icon and the words both say it; colour only helps.
const SourceStatus = ({ source, sourceKey }) => {
  const { t } = useTranslation(['reportGenerator']);
  const copy = sourceStatusCopy(source, sourceKey);
  if (!copy) return null;
  const tone = sourceStatusTone(source);
  const Icon = ICONS[tone] || HiMinusCircle;
  return (
    <span className={`rg-source-status ${tone}`} dir="auto">
      <Icon aria-hidden="true" />
      {t(copy.key, sourceStatusParams(copy))}
    </span>
  );
};

export default SourceStatus;
