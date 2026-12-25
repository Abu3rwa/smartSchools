// What the leaderboard page says and draws, worked out from what the server sent.

// Under this many points the first boat has not crossed the whole sea yet.
export const FULL_SEA_POINTS = 100;

/** How far across the water each boat is, from 0 to 1. */
export const boatPosition = (points, firstPoints) => (
  Math.min(1, Math.max(0, points || 0) / Math.max(firstPoints || 0, FULL_SEA_POINTS))
);

export const placeText = (place, t) => t("race.place", { count: place, ordinal: true });

export const raceTitle = (place, t) => {
  if (!place) return t("race.titleStart");
  return t(place === 1 ? "race.titleFirst" : "race.title", { place: placeText(place, t) });
};

export const nextStepText = (next, t) => {
  switch (next?.kind) {
    case "gap": return t("race.gap", { count: next.points, place: placeText(next.place, t) });
    case "tie": return t("race.tie");
    case "front": return t("race.front", { count: next.points });
    case "frontTie": return t("race.frontTie", { place: placeText(2, t) });
    case "alone": return t("race.alone");
    default: return t("race.start");
  }
};

/** Each subject's bar is measured against the student's best one. */
export const subjectBars = (subjects = []) => {
  const best = Math.max(1, ...subjects.map((subject) => subject.points));
  return subjects.map((subject) => ({ ...subject, percent: Math.round((subject.points / best) * 100) }));
};

/** The day a reward was given, with the year when it was not this year. */
export const rewardDay = (date, language, now = new Date()) => {
  const given = new Date(date);
  return given.toLocaleDateString(language, {
    day: "numeric",
    month: "long",
    ...(given.getFullYear() === now.getFullYear() ? {} : { year: "numeric" })
  });
};
