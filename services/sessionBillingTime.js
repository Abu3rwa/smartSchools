import { AsyncLocalStorage } from 'node:async_hooks';

/*
 * Session billing works in the time zone of the person using it: "today",
 * "this month", a lesson's date and a report's day boundaries all follow their
 * clock, not the server's (UTC on Render). The app sends the browser's IANA
 * zone as the tz query value; the school's zone, then UTC, are the fallbacks.
 *
 * The zone for the current request is kept in an AsyncLocalStorage, so the
 * many date helpers in the billing services do not each need a new argument.
 * Work that runs outside a request (billing a lesson when it ends) passes the
 * zone explicitly.
 */

const store = new AsyncLocalStorage();
const DEFAULT_ZONE = 'UTC';
const validCache = new Map();
const formatterCache = new Map();

export const isValidTimeZone = (zone) => {
    const name = String(zone || '').trim();
    if (!name || name.length > 64) return false;
    if (validCache.has(name)) return validCache.get(name);
    let ok = false;
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: name }).format(new Date(0));
        ok = true;
    } catch {
        ok = false;
    }
    validCache.set(name, ok);
    return ok;
};

export const runWithBillingTimeZone = (zone, fn) => (
    store.run({ zone: isValidTimeZone(zone) ? String(zone).trim() : DEFAULT_ZONE }, fn)
);

export const currentBillingTimeZone = () => store.getStore()?.zone || DEFAULT_ZONE;

export const hasBillingTimeZone = () => Boolean(store.getStore()?.zone);

const zoneOf = (zone) => (zone && isValidTimeZone(zone) ? zone : currentBillingTimeZone());

const partsFormatter = (zone) => {
    if (!formatterCache.has(zone)) {
        formatterCache.set(zone, new Intl.DateTimeFormat('en-US', {
            timeZone: zone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        }));
    }
    return formatterCache.get(zone);
};

/** The wall-clock parts of an instant in a zone (month is 1-12). */
export const zonedParts = (value, zone) => {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const parts = {};
    for (const part of partsFormatter(zoneOf(zone)).formatToParts(date)) {
        if (part.type !== 'literal') parts[part.type] = Number(part.value);
    }
    return {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour === 24 ? 0 : parts.hour,
        minute: parts.minute,
        second: parts.second
    };
};

// How far the zone's wall clock is ahead of UTC at this instant.
const offsetMs = (instant, zone) => {
    const parts = zonedParts(new Date(instant), zone);
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return asUtc - (Math.floor(instant / 1000) * 1000);
};

/**
 * The instant at which the zone's clock shows this date and time. Month is
 * 1-12; day and month may overflow (day 0 is the last day of the month before).
 */
export const zonedDateTime = (year, month, day, hour = 0, minute = 0, second = 0, ms = 0, zone) => {
    const name = zoneOf(zone);
    const wall = Date.UTC(year, month - 1, day, hour, minute, second, ms);
    // Two passes settle the offset around daylight-saving changes.
    let guess = wall - offsetMs(wall, name);
    guess = wall - offsetMs(guess, name);
    return new Date(guess);
};

export const isoDayInZone = (value, zone) => {
    if (value === null || value === undefined || value === '') return '';
    const parts = zonedParts(value, zone);
    if (!parts) return '';
    return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
};

export const startOfDayInZone = (value, zone) => {
    const parts = zonedParts(value, zone);
    if (!parts) return null;
    return zonedDateTime(parts.year, parts.month, parts.day, 0, 0, 0, 0, zone);
};

export const endOfDayInZone = (value, zone) => {
    const parts = zonedParts(value, zone);
    if (!parts) return null;
    return new Date(zonedDateTime(parts.year, parts.month, parts.day + 1, 0, 0, 0, 0, zone).getTime() - 1);
};

export const startOfMonthInZone = (value, zone) => {
    const parts = zonedParts(value, zone);
    if (!parts) return null;
    return zonedDateTime(parts.year, parts.month, 1, 0, 0, 0, 0, zone);
};

export const startOfNextMonthInZone = (value, zone) => {
    const parts = zonedParts(value, zone);
    if (!parts) return null;
    return zonedDateTime(parts.year, parts.month + 1, 1, 0, 0, 0, 0, zone);
};

/**
 * Read a date the user typed. A plain YYYY-MM-DD is a day on their clock;
 * anything else is taken as an instant. endOfDay moves it to that day's last
 * millisecond on their clock.
 */
export const parseDayInZone = (value, endOfDay = false, zone) => {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
        const [year, month, day] = value.trim().split('-').map(Number);
        return endOfDay
            ? new Date(zonedDateTime(year, month, day + 1, 0, 0, 0, 0, zone).getTime() - 1)
            : zonedDateTime(year, month, day, 0, 0, 0, 0, zone);
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return endOfDay ? endOfDayInZone(parsed, zone) : parsed;
};

/** Format a date for people, on the user's clock. */
export const formatInZone = (value, locale, options = {}, zone) => {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return date.toLocaleDateString(locale, { ...options, timeZone: zoneOf(zone) });
};
