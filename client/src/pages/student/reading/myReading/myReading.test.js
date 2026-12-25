import test from 'node:test';
import assert from 'node:assert/strict';
import { hasQuestions, isPastDue, pickKeepReading, readingSteps, statusOf, storyPath } from './myReading.js';
import { coverName } from './coverName.js';

const chapter = (id, extra = {}) => ({
  _id: id,
  locked: false,
  completed: false,
  text: { _id: `text-${id}`, title: id },
  dueDate: null,
  questionCounts: { comprehension: 4, criticalThinking: 2 },
  fluency: { enabled: false },
  readingGate: { enabled: false },
  ...extra,
});
const aloud = (partsDone, parts) => ({ enabled: true, partsDone, parts, readings: partsDone, minReadings: 1 });

test('a chapter in progress comes before one that is due sooner', () => {
  const pick = pickKeepReading([
    chapter('due', { dueDate: '2026-11-01' }),
    chapter('started', { hasSavedAnswers: true, dueDate: '2026-12-01' }),
  ]);
  assert.equal(pick.kind, 'continue');
  assert.equal(pick.chapter._id, 'started');
});

test('a place saved on this device counts as started', () => {
  const pick = pickKeepReading([chapter('a'), chapter('b')], (item) => (item._id === 'b' ? { page: 2, total: 6 } : null));
  assert.deepEqual([pick.kind, pick.chapter._id], ['continue', 'b']);
});

test('then the unfinished chapter due soonest, then the oldest new one', () => {
  assert.equal(pickKeepReading([
    chapter('none'),
    chapter('later', { dueDate: '2026-12-20' }),
    chapter('soon', { dueDate: '2026-12-02' }),
    chapter('done', { completed: true, dueDate: '2026-01-01' }),
  ]).chapter._id, 'soon');
  const oldest = pickKeepReading([chapter('done', { completed: true }), chapter('first'), chapter('second')]);
  assert.deepEqual([oldest.kind, oldest.chapter._id], ['start', 'first']);
});

test('when all are finished it offers a chapter with parts left to read aloud', () => {
  const done = chapter('done', { completed: true, fluency: aloud(2, 2) });
  const left = chapter('left', { completed: true, fluency: aloud(1, 3) });
  const next = { _id: 'next', locked: true, publishAt: '2027-01-10' };
  assert.deepEqual(pickKeepReading([done, left, next]), { kind: 'readAloud', chapter: left });
  assert.deepEqual(pickKeepReading([done, next]), { kind: 'finished', chapter: null });
});

test('with only locked chapters it names the one that opens first', () => {
  const pick = pickKeepReading([
    { _id: 'no-date', locked: true, publishAt: null },
    { _id: 'dated', locked: true, publishAt: '2027-01-10' },
  ]);
  assert.deepEqual([pick.kind, pick.chapter._id], ['waiting', 'dated']);
  assert.equal(pickKeepReading([]).kind, 'empty');
});

test('a chapter whose text was removed is never offered', () => {
  assert.equal(pickKeepReading([chapter('gone', { text: null }), chapter('ok')]).chapter._id, 'ok');
});

test('steps a chapter does not have are hidden', () => {
  assert.deepEqual(readingSteps(chapter('a', { questionCounts: { comprehension: 0, criticalThinking: 0 } })).map((step) => step.id), ['read']);
  assert.deepEqual(readingSteps(chapter('a', { fluency: aloud(1, 9) })).map((step) => step.id), ['read', 'think', 'check', 'aloud']);
});

test('a step is done only when the server says so', () => {
  const started = readingSteps(chapter('a', { readingGate: { enabled: true, readStartedAt: '2026-12-01' } }));
  assert.deepEqual(started.map((step) => step.done), [false, false, false]);
  assert.equal(started[0].current, true);
  const read = readingSteps(chapter('a', { readingGate: { enabled: true, readFinishedAt: '2026-12-01' } }));
  assert.deepEqual(read.map((step) => step.done), [true, false, false]);
  assert.equal(read[1].current, true);
  const finished = readingSteps(chapter('a', { completed: true, fluency: aloud(1, 9) }));
  assert.deepEqual(finished.map((step) => step.done), [true, true, true, false]);
  assert.equal(finished[3].current, true);
});

test('status follows the server, then this device', () => {
  assert.equal(statusOf(chapter('a')), 'new');
  assert.equal(statusOf(chapter('a'), { page: 1, total: 4 }), 'inProgress');
  assert.equal(statusOf(chapter('a', { completed: true }), { page: 1, total: 4 }), 'completed');
  assert.equal(statusOf({ _id: 'x', locked: true }, { page: 1, total: 4 }), 'locked');
});

test('a reading is late only when its day is over', () => {
  const due = new Date(2026, 10, 3, 0, 0);
  assert.equal(isPastDue(due, new Date(2026, 10, 3, 20, 0).getTime()), false);
  assert.equal(isPastDue(due, new Date(2026, 10, 4, 0, 1).getTime()), true);
  assert.equal(isPastDue(null), false);
});

test('links keep the address that older links use', () => {
  assert.equal(storyPath(chapter('a')), '/portal/reading/view/text-a?assignmentId=a');
  assert.equal(hasQuestions(chapter('a')), true);
  assert.equal(hasQuestions({}), false);
});

test('covers follow the tags, then the subject, then the id', () => {
  const cover = (topicTags, subjectArea, id = 'x') => coverName({ _id: id, text: { topicTags, subjectArea } });
  assert.equal(cover(['American colonies', 'nature'], 'Science'), 'history');
  assert.equal(cover(['Electronic devices'], 'ELA'), 'technology');
  assert.equal(cover(['photosynthesis'], 'Science'), 'science');
  assert.equal(cover([], 'Social Studies'), 'history');
  assert.equal(cover(['البيئة'], ''), 'nature');
  assert.equal(cover(['warm soup'], 'Cooking', 'one'), cover([], '', 'one'));
  assert.equal(coverName({ _id: 'x', locked: true }), 'locked');
});

test('chapters with no match do not all get the same cover', () => {
  const names = new Set(Array.from({ length: 40 }, (_, index) => coverName({ _id: `65f0${index}`, text: {} })));
  assert.equal(names.size, 6);
});
