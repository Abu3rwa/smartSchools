export const formatTaskDate = (value, locale = "en-GB") => {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(locale, { month: "short", day: "numeric" });
};

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (value) => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

/**
 * The server enforces practiceConfig.availability but not dueDate, so a closed
 * window is a hard block while a passed due date is only a warning.
 */
export const getScheduleView = (assignment, now = new Date(), locale = "en-GB") => {
  const availability = assignment?.practiceConfig?.availability || {};
  const startAt = availability.startAt ? new Date(availability.startAt) : null;
  const endAt = availability.endAt ? new Date(availability.endAt) : null;
  const dueDate = assignment?.dueDate ? new Date(assignment.dueDate) : null;

  if (startAt && Number.isFinite(startAt.getTime()) && now < startAt) {
    return { key: "dashboard.opensOn", params: { date: formatTaskDate(startAt, locale) }, tone: "muted", blocked: true };
  }
  if (endAt && Number.isFinite(endAt.getTime()) && now > endAt) {
    return { key: "dashboard.windowClosed", params: {}, tone: "urgent", blocked: true };
  }
  if (!dueDate || !Number.isFinite(dueDate.getTime())) return null;

  const dayDiff = Math.round((startOfDay(dueDate) - startOfDay(now)) / DAY_MS);
  if (dayDiff === 0) {
    return { key: "dashboard.dueToday", params: {}, tone: "urgent", blocked: false };
  }
  if (now > dueDate) {
    return { key: "dashboard.pastDue", params: { date: formatTaskDate(dueDate, locale) }, tone: "warn", blocked: false };
  }
  if (dayDiff === 1) {
    return { key: "dashboard.dueTomorrow", params: {}, tone: "warn", blocked: false };
  }
  return { key: "dashboard.dueOn", params: { date: formatTaskDate(dueDate, locale) }, tone: "muted", blocked: false };
};

export const getMasteryColor = (confidenceOrPct) => {
  if (confidenceOrPct >= 80) return "green";
  if (confidenceOrPct >= 40) return "yellow";
  if (confidenceOrPct > 0) return "red";
  return "gray";
};

/** Nothing is left to answer. Finished does not mean the skill is mastered. */
export const isFinished = (assignment) => Boolean(
  assignment.assessmentProgress?.isComplete ||
  assignment.practiceProgress?.isComplete ||
  (assignment.mastery?.isMastered && !assignment.mastery?.needsReview)
);

/**
 * How far a student is: the questions answered out of the ones the server will
 * really ask, which can be fewer than the teacher's limit.
 */
export const getQuestionProgress = (assignment) => {
  const practice = assignment.practiceProgress;
  const lifetime = assignment.mastery?.lifetimeStats?.totalAttempts ?? assignment.mastery?.totalAttempts ?? 0;
  const total = Number(practice ? practice.questionCount : assignment.practiceConfig?.questionLimit) || 0;
  const answered = practice ? practice.answered : lifetime;
  const done = total > 0 ? Math.min(answered, total) : answered;
  return { total, done, percent: total > 0 ? Math.round((done / total) * 100) : null };
};

export const getStatusBadge = (assignment) => {
  if (isFinished(assignment)) {
    return { labelKey: "dashboard.status.completed", className: "status-mastered-gold" };
  }
  if (
    assignment.mastery?.masteryStatus === "needs_review" ||
    (assignment.mastery?.isMastered && assignment.mastery?.needsReview)
  ) {
    return { labelKey: "dashboard.status.needsReview", className: "status-needs-review" };
  }
  if (assignment.mastery?.totalAttempts > 0) {
    return { labelKey: "dashboard.status.inProgress", className: "status-in-progress" };
  }
  return { labelKey: "dashboard.status.notStarted", className: "status-not-started" };
};

export const buildPracticeBuckets = (assignments) => {
  const completed = assignments.filter(isFinished);
  const active = assignments.filter((assignment) => !isFinished(assignment));
  const isNeedingReview = (assignment) =>
    assignment.mastery?.masteryStatus === "needs_review" ||
    (assignment.mastery?.isMastered && assignment.mastery?.needsReview);
  const needsReview = active.filter(isNeedingReview);
  const started = active.filter((assignment) => !isNeedingReview(assignment));
  const isStarted = (assignment) =>
    assignment.mastery?.masteryStatus === "in_progress" || assignment.mastery?.totalAttempts > 0;
  const inProgress = started.filter(isStarted);
  const notStarted = started.filter((assignment) => assignment.mastery && !isStarted(assignment));

  return { active, completed, needsReview, inProgress, notStarted };
};
