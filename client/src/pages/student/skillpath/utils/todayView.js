// What the student's first page says, worked out from what the server sent.

/** "4 to try again, 4 new ones, and 2 from before", without the empty parts. */
export const mixParts = (practice, t) => ["again", "fresh", "before"]
  .filter((part) => practice?.[part] > 0)
  .map((part) => t(`today.${part}`, { count: practice[part] }));

export const joinParts = (parts, language) => (
  new Intl.ListFormat(language, { style: "long", type: "conjunction" }).format(parts)
);

export const weekDots = (week) => Array.from({ length: week?.goal || 3 }, (_, index) => index < (week?.days || 0));

/** Work a teacher assigned before the redesign that can still be done. */
export const openAssigned = (home) => (home?.assignments || [])
  .filter((assignment) => !assignment.overdue && assignment.attemptsLeft > 0 && assignment.itemCount > 0)
  .map((assignment) => ({
    _id: String(assignment._id),
    title: assignment.pack?.title || "",
    questions: Math.min(assignment.settings?.itemCount || assignment.itemCount, assignment.itemCount),
    dueDate: assignment.dueDate || null,
    assigned: true
  }));

export const dueDay = (date, language, now = new Date()) => {
  if (!date) return "";
  const due = new Date(date);
  const days = (due - now) / 86400000;
  // A weekday alone is only clear inside the coming week.
  return due.toLocaleDateString(language, days >= 0 && days < 6
    ? { weekday: "long" }
    : { day: "numeric", month: "long" });
};

export const goalPercent = (goal) => (goal?.goal > 0 ? Math.min(100, Math.round((goal.answered / goal.goal) * 100)) : 0);
