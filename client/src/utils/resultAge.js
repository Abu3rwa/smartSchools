const DAY = 24 * 60 * 60 * 1000;
const OLD_AFTER_WEEKS = 4;

/** How many days old a result is once it counts as old; 0 while it is recent or has no date. */
export const oldResultDays = (value, { weeks = OLD_AFTER_WEEKS, now = Date.now() } = {}) => {
    const time = value ? new Date(value).getTime() : NaN;
    if (!Number.isFinite(time)) return 0;
    const days = Math.floor((now - time) / DAY);
    return days > weeks * 7 ? days : 0;
};
