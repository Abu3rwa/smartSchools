import { getPlpDateKey } from '../../../../plp/plpDateUtils.js';

export const MAX_WORDS = 100;
const OPEN_STATUSES = ['assigned', 'in_progress', 'needs_revision'];

export const countWords = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

/** The student can still write and submit. */
export const isOpenTask = (task) => OPEN_STATUSES.includes(task.status);

const time = (value, missing) => (value ? new Date(value).getTime() : missing);

/** Late, to do and sent tasks, each with the nearest due date first. */
export const groupTasks = (tasks, today = new Date()) => {
  const todayKey = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const groups = { late: [], todo: [], sent: [] };
  [...tasks]
    .sort((a, b) => time(a.dueDate, Infinity) - time(b.dueDate, Infinity) || time(b.createdAt, 0) - time(a.createdAt, 0))
    .forEach((task) => {
      const dueKey = getPlpDateKey(task.dueDate);
      if (!isOpenTask(task)) groups.sent.push(task);
      else if (dueKey !== null && dueKey < todayKey) groups.late.push(task);
      else groups.todo.push(task);
    });
  return Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(([key, list]) => ({ key, tasks: list }));
};

/** What the boxes show: the typed words, or else what the student sent before. */
export const taskText = (task, draft = {}) => ({
  studentCompletionNote: draft.studentCompletionNote ?? task.studentCompletionNote ?? '',
  studentComment: draft.studentComment ?? task.studentComment ?? '',
});

/** The nearest check-in or target date of the goals. */
export const nextCheckIn = (goals) => goals
  .map((goal) => goal.checkInDate || goal.targetDate)
  .filter(Boolean)
  .sort((a, b) => new Date(a) - new Date(b))[0] || null;

/** Teacher feedback on the tasks of one goal. */
export const goalFeedback = (goal, tasks) => tasks.filter((task) => (
  task.teacherFeedback && String(task.plpGoal?._id || task.plpGoal) === String(goal._id)
));
