import {
  endOfMonth,
  endOfQuarter,
  endOfWeek,
  endOfYear,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear
} from 'date-fns';

const localeFor = (language) => (String(language || '').startsWith('ar') ? 'ar-EG' : 'en-GB');

const toDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// The one date format of this page: "24 Nov 2026".
export const formatReportDate = (value, language, { utc = false } = {}) => {
  const date = toDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(utc ? { timeZone: 'UTC' } : {})
  }).format(date);
};

const formatParts = (value, language, options) => {
  const date = toDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat(localeFor(language), { timeZone: 'UTC', ...options }).format(date);
};

/**
 * The period of a saved draft as a translation key plus its parts. The server
 * also stores a ready-made English text ("Week of 01/11/2026"), but its date
 * format depends on the server, so it is only the fallback for old drafts.
 */
export const draftPeriodCopy = (draft, language) => {
  const start = draft?.dateRange?.startDate;
  const end = draft?.dateRange?.endDate;
  if (!toDate(start)) return { text: draft?.period || '' };

  switch (draft.reportType) {
    case 'weekly':
      return { key: 'periodWeekOf', params: { date: formatReportDate(start, language, { utc: true }) } };
    case 'monthly':
      return { text: formatParts(start, language, { month: 'long', year: 'numeric' }) };
    case 'quarterly':
      return {
        key: 'periodQuarter',
        params: {
          quarter: Math.floor(toDate(start).getUTCMonth() / 3) + 1,
          year: formatParts(start, language, { year: 'numeric' })
        }
      };
    case 'yearly':
      return { text: formatParts(start, language, { year: 'numeric' }) };
    default:
      return {
        key: 'periodRange',
        params: {
          start: formatReportDate(start, language, { utc: true }),
          end: formatReportDate(end, language, { utc: true })
        }
      };
  }
};

/**
 * The days a report generated now would cover. Mirrors the server's
 * utils/reportDateRange.js, which has the last word. Null while a custom range
 * is incomplete.
 */
export const plannedRange = (reportType, customRange, now = new Date()) => {
  switch (reportType) {
    case 'weekly':
      return { start: startOfWeek(now), end: endOfWeek(now) };
    case 'quarterly':
      return { start: startOfQuarter(now), end: endOfQuarter(now) };
    case 'yearly':
      return { start: startOfYear(now), end: endOfYear(now) };
    case 'custom': {
      const start = toDate(customRange?.startDate ? `${customRange.startDate}T00:00:00` : null);
      const end = toDate(customRange?.endDate ? `${customRange.endDate}T00:00:00` : null);
      return start && end ? { start, end } : null;
    }
    default:
      return { start: startOfMonth(now), end: endOfMonth(now) };
  }
};
