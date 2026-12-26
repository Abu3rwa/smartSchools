// Western digits and the Gregorian calendar in both languages, as the other student pages do.
const localeOf = (language) => `${String(language || 'en').split('-')[0]}-u-nu-latn-ca-gregory`;

/** "24 November", with the year when it is not this year. */
export const formatDay = (value, language, now = new Date()) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const options = { day: 'numeric', month: 'long' };
    if (date.getFullYear() !== now.getFullYear()) options.year = 'numeric';
    try {
        return date.toLocaleDateString(localeOf(language), options);
    } catch {
        return date.toLocaleDateString(undefined, options);
    }
};
