// The geometry of a class level ring, in degrees clockwise from the top. It only
// places numbers that `classLevels` has already counted; it changes none of them.

/** The order around the ring, under it and in the legend. */
export const RING_LEVELS = ['beginning', 'developing', 'meets', 'exceeds'];

const FULL = 360;
const GAP = 4;
// One result among very many must still be seen.
const MIN_ARC = 6;

/** A school with three levels has none above Meets. */
export const ringLevelsOf = (entry) => (
    entry.levelCount === 3 ? RING_LEVELS.filter((level) => level !== 'exceeds') : RING_LEVELS
);

/** Gives small parts the smallest arc, and shares the rest by size. */
const shareArcs = (parts, room) => {
    const total = parts.reduce((sum, part) => sum + part.count, 0);
    const small = parts.filter((part) => (part.count / total) * room < MIN_ARC);
    if (small.length === 0) return new Map(parts.map(({ level, count }) => [level, (count / total) * room]));
    const large = parts.filter((part) => !small.includes(part));
    return new Map([
        ...small.map(({ level }) => [level, MIN_ARC]),
        ...shareArcs(large, room - small.length * MIN_ARC)
    ]);
};

/** One arc for each level that has results; none at all for a class without results. */
export const ringArcs = (levels, order = RING_LEVELS) => {
    const parts = order.map((level) => ({ level, count: levels[level] || 0 })).filter((part) => part.count > 0);
    if (parts.length === 0) return [];
    if (parts.length === 1) return [{ level: parts[0].level, start: 0, length: FULL }];

    const lengths = shareArcs(parts, FULL - parts.length * GAP);
    let start = GAP / 2;
    return parts.map(({ level }) => {
        const arc = { level, start, length: lengths.get(level) };
        start += arc.length + GAP;
        return arc;
    });
};
