import { getPlpDateKey } from '../../../../plp/plpDateUtils.js';

export const MAX_WORDS = 100;
const OPEN_STATUSES = ['assigned', 'in_progress', 'needs_revision'];
const DONE_STATUSES = ['completed', 'reviewed'];

export const countWords = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

/** The student still has to do it. Nothing can be sent in a closed round. */
export const isOpenTask = (task) => OPEN_STATUSES.includes(task.status) && !task.roundClosed;

/** Finishing this work ends the task by itself, so there is nothing to send. */
export const hasOpenWork = (task) => Boolean(task.work) && !['done', 'handed_in', 'closed'].includes(task.work.state);

const time = (value, missing) => (value ? new Date(value).getTime() : missing);

/** Late, to do, sent and closed tasks, each with the nearest due date first. */
export const groupTasks = (tasks, today = new Date()) => {
  const todayKey = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const groups = { late: [], todo: [], sent: [], closed: [] };
  [...tasks]
    .sort((a, b) => time(a.dueDate, Infinity) - time(b.dueDate, Infinity) || time(b.createdAt, 0) - time(a.createdAt, 0))
    .forEach((task) => {
      const dueKey = getPlpDateKey(task.dueDate);
      if (task.roundClosed && OPEN_STATUSES.includes(task.status)) groups.closed.push(task);
      else if (!isOpenTask(task)) groups.sent.push(task);
      else if (dueKey !== null && dueKey < todayKey) groups.late.push(task);
      else groups.todo.push(task);
    });
  return Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(([key, list]) => ({ key, tasks: list }));
};

/** The one task to do now: the late ones first. */
export const nextTask = (tasks, today) => groupTasks(tasks.filter(isOpenTask), today)[0]?.tasks[0] || null;

/** How far a goal is, from its tasks or else from its steps. */
export const goalProgress = (goal, tasks) => {
  const own = tasks.filter((task) => String(task.plpGoal?._id || task.plpGoal) === String(goal._id));
  const steps = goal.milestones || [];
  const [key, done, total] = own.length > 0
    ? ['tasksDone', own.filter((task) => DONE_STATUSES.includes(task.status)).length, own.length]
    : ['stepsDone', steps.filter((step) => step.status === 'achieved').length, steps.length];
  return total > 0 ? { key, done, total, percent: Math.round((done / total) * 100) } : null;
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
