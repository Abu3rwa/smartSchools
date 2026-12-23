export const LEVEL_COLORS = {
    below: 'error',
    approaching: 'warning',
    proficient: 'info',
    advanced: 'success'
};

// The groups are the Academic Excellence statuses, so both pages use the same words.
const STATUS_BY_LEVEL = {
    below: 'notYet',
    approaching: 'approaching',
    proficient: 'meets',
    advanced: 'exceeds'
};

export const LEVELS_ORDERED = ['below', 'approaching', 'proficient', 'advanced'];

export const TREND_ICONS = {
    improving: '↑',
    stable: '→',
    declining: '↓'
};

export const TREND_COLORS = {
    improving: 'success.main',
    stable: 'text.secondary',
    declining: 'error.main'
};

/** A standard is worth a row once at least one student has a status on it. */
export const hasResults = (row) => LEVELS_ORDERED.some((level) => row.counts?.[level] > 0);

export function getLevelColor(level) {
    return LEVEL_COLORS[level] || 'default';
}

export function getLevelLabel(level, t) {
    const status = STATUS_BY_LEVEL[level];
    return status ? t(`curriculumLoop:unitResults.teaching.status.${status}`) : '';
}

export function getTrendIcon(trend) {
    return TREND_ICONS[trend] || '→';
}

export function getTrendColor(trend) {
    return TREND_COLORS[trend] || 'text.secondary';
}
