import { useTranslation } from 'react-i18next';
import { localeOf } from '../../utils/studentWork.js';

const shortDate = (time, locale) => new Date(time).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

/** The words a row shows, so the "Do this next" card says the same as the list. */
const useWorkText = () => {
  const { t, i18n } = useTranslation('assignments');
  const locale = localeOf(i18n.language);
  return {
    t,
    locale,
    due: (row) => (row.due
      ? t(`work.due.${row.due.key}`, { date: row.due.date === null ? '' : shortDate(row.due.date, locale) })
      : ''),
    note: (row) => (row.progress.key
      ? t(`work.progress.${row.progress.key}`, row.progress.values)
      : t(row.statusKey || 'student.status.not_started')),
  };
};

export default useWorkText;
