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

export const SKILL_STATUSES = ["not_yet", "almost", "new", "strong"];
const FIRST_SHOWN = 4;

/** The skills to practise first: Not yet, then Almost. The server sends them in that order. */
export const firstSkills = (skills) => ["not_yet", "almost"]
  .flatMap((status) => skills.filter((skill) => skill.status === status))
  .slice(0, FIRST_SHOWN);

export const doneOf = (skill) => skill.right + skill.again;

export const statusChoices = (skills, t) => [
  { key: "all", word: t("status.all"), count: skills.length },
  ...SKILL_STATUSES.map((status) => ({ key: status, word: t(`status.${status}`), count: skills.filter((skill) => skill.status === status).length }))
];

export const QUESTION_STATES = ["again", "new", "right"];

/** The questions of one skill, the ones to try again first. */
export const questionsOf = (questions, skillId) => QUESTION_STATES
  .flatMap((state) => questions.filter((question) => question.skillId === skillId && question.state === state));

export const questionsPath = ({ subjectId, skillId }) => {
  const params = new URLSearchParams({ ...(subjectId ? { subject: subjectId } : {}), ...(skillId ? { skill: skillId } : {}) });
  return `/portal/skillpath/questions?${params}`;
};
