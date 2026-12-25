/**
 * Below this many levels a class percent says more about one student than about
 * the class: with 10 levels, one result still moves it by 10 points.
 */
export const MIN_LEVELS_FOR_CLASS_LEVEL = 10;

export const isTooFew = (total) => total > 0 && total < MIN_LEVELS_FOR_CLASS_LEVEL;

export const percentOf = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);
