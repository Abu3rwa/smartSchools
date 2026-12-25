import assert from 'node:assert/strict';
import test from 'node:test';
import { countWords, goalFeedback, groupTasks, nextCheckIn, taskText } from './studentPlp.js';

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
