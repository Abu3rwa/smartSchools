import SchoolCalendarConfig from '../../models/SchoolCalendarConfig.js';
import { DEFAULT_SCHOOL_TIMEZONE, resolveTimeZone } from '../../utils/schoolTimezone.js';
import { windowBoundsFor } from '../languageGameLeaderboard.js';

export const schoolTimeZone = async () => {
    const config = await SchoolCalendarConfig.findOne().select('timezone').lean();
    return resolveTimeZone(config?.timezone) || DEFAULT_SCHOOL_TIMEZONE;
};

// The same Monday week as the practice days and the weekly goal.
export const thisWeek = async (now = new Date()) => windowBoundsFor('week', now, await schoolTimeZone());
