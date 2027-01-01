import assert from 'node:assert/strict';
import test from 'node:test';
import { countWords, goalFeedback, goalProgress, groupTasks, hasOpenWork, nextCheckIn, nextTask, taskText } from './studentPlp.js';

test('tasks are late, to do or sent, with the nearest due date first', () => {
  const groups = groupTasks([
    { _id: 'none', status: 'assigned' },
    { _id: 'today', status: 'needs_revision', dueDate: '2026-12-25T00:00:00.000Z' },
    { _id: 'late', status: 'in_progress', dueDate: '2026-12-24T00:00:00.000Z' },
    { _id: 'sent', status: 'submitted_by_student', dueDate: '2026-12-01T00:00:00.000Z' },
  ], new Date(2026, 11, 25, 9));
  assert.deepEqual(groups.map(({ key, tasks }) => [key, tasks.map((task) => task._id)]), [
    ['late', ['late']],
    ['todo', ['today', 'none']],
    ['sent', ['sent']],
  ]);
});

test('a returned task keeps the words that the student does not change', () => {
  const task = { studentCompletionNote: 'My note', studentComment: 'My comment' };
  assert.deepEqual(taskText(task, { studentCompletionNote: 'New note' }), {
    studentCompletionNote: 'New note',
    studentComment: 'My comment',
  });
  assert.equal(taskText(task, { studentComment: '' }).studentComment, '');
});

test('words are counted without extra spaces', () => {
  assert.equal(countWords('  one   two\nthree '), 3);
  assert.equal(countWords(''), 0);
});

test('a goal shows its next check-in and the feedback on its own tasks', () => {
  assert.equal(nextCheckIn([{ checkInDate: '2026-12-30' }, { targetDate: '2026-12-28' }, {}]), '2026-12-28');
  assert.equal(nextCheckIn([]), null);
  const tasks = [{ plpGoal: 'g1', teacherFeedback: 'Good' }, { plpGoal: 'g1' }, { plpGoal: 'g2', teacherFeedback: 'Other' }];
  assert.deepEqual(goalFeedback({ _id: 'g1' }, tasks), [tasks[0]]);
});

test('the next task is the latest one still to do, and never one from a closed round', () => {
  const today = new Date(2026, 11, 25, 9);
  const tasks = [
    { _id: 'closed', status: 'assigned', dueDate: '2026-12-01T00:00:00.000Z', roundClosed: true },
    { _id: 'done', status: 'completed', dueDate: '2026-12-02T00:00:00.000Z' },
    { _id: 'late', status: 'assigned', dueDate: '2026-12-20T00:00:00.000Z' },
    { _id: 'soon', status: 'assigned', dueDate: '2026-12-28T00:00:00.000Z' },
  ];
  assert.equal(nextTask(tasks, today)._id, 'late');
  assert.equal(nextTask(tasks.slice(0, 2), today), null);
  assert.deepEqual(groupTasks(tasks, today).map(({ key }) => key), ['late', 'todo', 'sent', 'closed']);
});

test('a goal counts its tasks, or its steps when it has no tasks', () => {
  const goal = { _id: 'g1', milestones: [{ status: 'achieved' }, { status: 'pending' }] };
  const tasks = [{ plpGoal: { _id: 'g1' }, status: 'completed' }, { plpGoal: 'g1', status: 'assigned' }, { plpGoal: 'g1', status: 'assigned' }, { plpGoal: 'g2', status: 'completed' }];
  assert.deepEqual(goalProgress(goal, tasks), { key: 'tasksDone', done: 1, total: 3, percent: 33 });
  assert.deepEqual(goalProgress(goal, []), { key: 'stepsDone', done: 1, total: 2, percent: 50 });
  assert.equal(goalProgress({ _id: 'g3' }, []), null);
});

test('a student sends a note only when no work can end the task', () => {
  assert.equal(hasOpenWork({ work: { state: 'not_started' } }), true);
  for (const state of ['done', 'handed_in', 'closed']) assert.equal(hasOpenWork({ work: { state } }), false, state);
  assert.equal(hasOpenWork({ work: null }), false);
});
