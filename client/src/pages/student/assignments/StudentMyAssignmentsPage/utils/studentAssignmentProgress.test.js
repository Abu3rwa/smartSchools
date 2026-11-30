import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveStudentAssignmentCard } from './studentAssignmentProgress.js';

const writingTask = (state, writingProjectId = 'project-1') => ({
  id: 'writing-1',
  feedType: 'writing',
  assessmentKind: 'writing',
  writingProjectId,
  studentProgress: { state },
});

test('a writing card opens the existing writing workspace', () => {
  const inProgress = deriveStudentAssignmentCard(writingTask('in_progress'));
  assert.equal(inProgress.actionKey, 'student.actions.continue');
  assert.equal(inProgress.destination, '/portal/writing/project/project-1');

  const completed = deriveStudentAssignmentCard(writingTask('completed'));
  assert.equal(completed.actionKey, 'student.actions.view_result');
  assert.equal(completed.destination, '/portal/writing/project/project-1');
});

test('writing without a project yet still lands on the writing workspace', () => {
  const card = deriveStudentAssignmentCard(writingTask('not_started', ''));
  assert.equal(card.actionKey, 'student.actions.start');
  assert.equal(card.destination, '/portal/writing');
});

test('writing is never treated as a practice assessment', () => {
  const card = deriveStudentAssignmentCard(writingTask('not_started'));
  assert.notEqual(card.actionKey, 'student.actions.start_assessment');
  assert.equal(card.actionType, 'writing');
});