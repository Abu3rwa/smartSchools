import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { localeOf } from '../../../../../utils/studentWork';

/** Texts and dates of the student PLP page. */
const usePlpText = () => {
  const { t: translate, i18n } = useTranslation('plp');
  const t = useCallback((key, options) => translate(`student.${key}`, options), [translate]);
  const format = (value, options) => new Date(value)
    .toLocaleDateString(localeOf(i18n.language), { day: 'numeric', month: 'short', ...options });
  // Due and check-in dates are whole days, saved in UTC. Other dates are moments.
  const day = (value) => format(value, { timeZone: 'UTC' });
  const madeOn = (value) => format(value);
  // A value that has no text yet shows as it is saved.
  const label = (group, value) => (value ? t(`${group}.${value}`, { defaultValue: String(value).replace(/_/g, ' ') }) : '');
  const recordTitle = (record) => record.cycle?.title || t('month', { number: record.month });
  return { t, day, madeOn, label, recordTitle };
};

export default usePlpText;
