import assert from 'node:assert/strict';
import test from 'node:test';
import {
  replayDurationSeconds,
  replayMomentAt,
  replayNeighbours,
  stopsForQuestion
} from './liveLessonReplay.js';

const change = (seconds, index) => ({ type: 'slide:changed', offsetMs: seconds * 1000, payload: { index } });
const replay = {
  session: { durationMs: 59_400 },
  lesson: { slides: [{ _id: 's0' }, { _id: 's1', question: { kind: 'mcq' } }, { _id: 's2' }] },
  events: [
    change(10, 1),
    { type: 'answer:submitted', offsetMs: 12_000, payload: { slideId: 's1', studentId: 'ada' } },
    { type: 'answer:submitted', offsetMs: 13_000, payload: { slideId: 's1', studentId: 'ben' } },
    { type: 'results:revealed', offsetMs: 15_000, payload: { slideId: 's1' } },
    { type: 'session:paused', offsetMs: 16_000 },
    { type: 'session:resumed', offsetMs: 18_000 },
    change(20, 2),
    { type: 'slide:hidden', offsetMs: 25_000, payload: { hidden: true } }
  ]
};

test('a moment reads the slide, the pause and the released answers from the log', () => {
  assert.equal(replayMomentAt(null, 0), null);
  assert.equal(replayMomentAt(replay, 0).slide._id, 's0');
  const question = replayMomentAt(replay, 14);
  assert.equal(question.slide._id, 's1');
  assert.equal(question.revealed, false);
  assert.equal(question.answers.length, 2);
  assert.equal(replayMomentAt(replay, 14, 'ada').answers.length, 1);
  assert.equal(replayMomentAt(replay, 17).paused, true);
  assert.equal(replayMomentAt(replay, 17).revealed, true);
  assert.equal(replayMomentAt(replay, 19).paused, false);
  assert.equal(replayMomentAt(replay, 30).slideHidden, true);
  assert.equal(replayDurationSeconds(replay), 60);
});

test('Previous and Next follow the slides the teacher showed', () => {
  const at = (seconds) => replayNeighbours(replay, replayMomentAt(replay, seconds));
  assert.equal(at(0).previous, undefined);
  assert.equal(at(0).next.payload.index, 1);
  assert.equal(at(12).previous.offsetMs, 0, 'the first slide has no slide change of its own');
  assert.equal(at(22).previous.payload.index, 1);
  assert.equal(at(22).next, undefined);
});

test('playing stops on a new question once, and not after the student has tried it', () => {
  assert.equal(stopsForQuestion(replay, 8, 9), false);
  assert.equal(stopsForQuestion(replay, 9, 10), true);
  assert.equal(stopsForQuestion(replay, 10, 11), false, 'Play goes on when the student skips it');
  assert.equal(stopsForQuestion(replay, 9, 10, new Set(['s1'])), false);
  assert.equal(stopsForQuestion(replay, 19, 20), false);
});
