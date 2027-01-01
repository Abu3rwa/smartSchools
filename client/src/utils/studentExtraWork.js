// Rows for work that lives in its own part of the portal: MAP practice,
// SkillPath, reading and PLP tasks. Same shape as buildWorkRow, so one
// component shows them all.
import { getMapPracticeSetProgress } from '../pages/student/mapTestPrep/studentMapPracticeProgress.js';
import { dueView } from './studentWork.js';

const PLP_TO_DO = ['assigned', 'in_progress', 'needs_revision'];

const row = ({ id, type, title, dueDate = null, done = false, status = null, part, whole, action, to }) => ({
  id: String(id),
  title: title || '',
  skill: '',
  subject: '',
  category: type,
  statusKey: status,
  sync: null,
  done,
  due: done ? null : dueView({ dueDate }),
  lock: null,
  progress: whole > 0
    ? { key: 'done', values: { part, whole }, percent: Math.round((part / whole) * 100) }
    : { key: null, values: {}, percent: null },
  action: { key: action, to, external: false },
});

const toDoFirst = (rows) => [...rows.filter((item) => !item.done), ...rows.filter((item) => item.done)];
const list = (value) => (Array.isArray(value) ? value : []);
const finishedOrStarted = (done, started) => (done ? 'completed' : started ? 'in_progress' : 'not_started');
const actionFor = (done, started) => (done ? 'student.actions.view_result' : started ? 'student.actions.continue' : 'student.actions.start');

export const mapPracticeRows = (home) => {
  const attempts = [...list(home?.activeAttempts), ...list(home?.attempts)];
  return toDoFirst(list(home?.assignedSets).filter((item) => item.set).map((item) => {
    const { answered, total } = getMapPracticeSetProgress(attempts, item.set._id, item.set.questionCount);
    const attempt = attempts.find((entry) => String(entry.set?._id || entry.set) === String(item.set._id));
    const done = ['submitted', 'reviewed'].includes(attempt?.status);
    return row({
      id: item._id,
      type: 'map',
      title: item.set.title,
      dueDate: item.dueDate,
      done,
      status: `student.status.${finishedOrStarted(done, answered > 0)}`,
      part: answered,
      whole: total,
      action: actionFor(done, answered > 0),
      to: done
        ? `/portal/map-test-prep/student?attemptId=${attempt._id}`
        : `/portal/map-test-prep/student?assignmentId=${item._id}`,
    });
  }));
};

export const skillPathRows = (home) => toDoFirst(list(home?.assignments).map((item) => {
  const done = item.completed > 0 || item.attemptsLeft === 0;
  return row({
    id: item._id,
    type: 'skillpath',
    title: item.pack?.title,
    dueDate: item.dueDate,
    done,
    status: `student.status.${finishedOrStarted(done, item.sessions > 0)}`,
    // The SkillPath page starts the round, because starting uses up a try.
    action: 'work.open',
    to: '/portal/skillpath',
  });
}));

export const readingRows = (assignments) => toDoFirst(list(assignments).filter((item) => item.text).map((item) => {
  const { fluency, score } = item;
  const part = fluency?.enabled ? fluency.partsDone : 0;
  return row({
    id: item._id,
    type: 'reading',
    title: item.text.title,
    dueDate: item.dueDate,
    done: Boolean(item.completed),
    status: `student.status.${finishedOrStarted(item.completed, part > 0)}`,
    part: item.completed && score ? score.correctCount : part,
    whole: item.completed ? score?.totalCount : fluency?.enabled ? fluency.parts : 0,
    action: item.completed ? 'student.actions.view' : 'work.read',
    to: `/portal/reading/view/${item.text._id}?assignmentId=${encodeURIComponent(item._id)}`,
  });
})).map((item) => (item.done && item.progress.key ? { ...item, progress: { ...item.progress, key: 'correct' } } : item));

// A task left open in a closed round cannot be done any more.
export const plpTaskRows = (tasks) => toDoFirst(list(tasks).filter((task) => !(task.roundClosed && PLP_TO_DO.includes(task.status))).map((task) => {
  const done = !PLP_TO_DO.includes(task.status);
  const fix = task.status === 'needs_revision';
  return row({
    id: task._id,
    type: 'plp',
    title: task.title,
    dueDate: task.dueDate,
    done,
    status: fix ? 'work.fixAsked' : `student.status.${done ? 'submitted' : finishedOrStarted(false, task.status === 'in_progress')}`,
    action: fix ? 'work.fix' : done ? 'student.actions.view' : 'work.open',
    to: '/portal/plp?tab=my-tasks',
  });
}));
