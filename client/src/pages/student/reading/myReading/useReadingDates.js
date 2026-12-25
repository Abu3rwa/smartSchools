import { useTranslation } from 'react-i18next';
import { localeOf } from '../../../../utils/studentWork';
import { isPastDue } from './myReading.js';

const format = (value, locale, options) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, options);
};

/** Short dates in the student's language. */
const useReadingDates = () => {
  const { t, i18n } = useTranslation(['reading']);
  // Page numbers and scores use 1, 2, 3 in Arabic too, so dates do the same.
  const locale = `${localeOf(i18n.language)}-u-nu-latn`;
  const day = { day: 'numeric', month: 'short' };
  return {
    day: (value) => format(value, locale, day),
    due: (chapter) => {
      const date = format(chapter.dueDate, locale, day);
      if (!date) return '';
      return !chapter.completed && isPastDue(chapter.dueDate)
        ? t('reading:my.wasDue', { date })
        : t('reading:my.dueLabel', { date });
    },
    opens: (chapter) => {
      const date = format(chapter.publishAt, locale, { ...day, weekday: 'short' });
      return date ? t('reading:book.opensOn', { date }) : '';
    },
  };
};

export default useReadingDates;
