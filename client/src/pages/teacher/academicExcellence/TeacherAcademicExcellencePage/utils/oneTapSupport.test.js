import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addableStudentIds,
  oneTapStateFor,
  supportDraftErrorKey,
  supportLessonPath
} from './oneTapSupport.js';

const on = { enabled: true };

test('one tap is offered only with the switch on and a Not yet group', () => {
  const summary = { notYetStudentIds: ['a', 'b'] };
  assert.equal(oneTapStateFor({ teachingStatus: on, summary }), 'start');
  assert.equal(oneTapStateFor({ teachingStatus: { enabled: false }, summary }), 'off');
  assert.equal(oneTapStateFor({ teachingStatus: null, summary }), 'off');
  assert.equal(oneTapStateFor({ teachingStatus: on, summary, readOnly: true }), 'off');
  assert.equal(oneTapStateFor({ teachingStatus: on, summary: { notYetStudentIds: [] } }), 'off');
  // A closed round does not block a new one.
  assert.equal(oneTapStateFor({ teachingStatus: on, summary, cycle: { status: 'closed' } }), 'start');
});

test('a running round shows review, redraft or running', () => {
  const summary = { notYetStudentIds: ['a'] };
  assert.equal(oneTapStateFor({ teachingStatus: on, summary, cycle: { status: 'open', hasDraft: true, actions: [] } }), 'review');
  assert.equal(oneTapStateFor({ teachingStatus: on, summary, cycle: { status: 'open', hasDraft: false, actions: [] } }), 'redraft');
  assert.equal(oneTapStateFor({
    teachingStatus: on,
    summary,
    cycle: { status: 'open', actions: [{ type: 'practice' }, { type: 'recheck' }] }
  }), 'running');
});

test('students who can join a running round', () => {
  const summary = { notYetStudentIds: ['a', 'b', 'c'], approachingStudentIds: ['d', 'a'] };
  assert.deepEqual(addableStudentIds({ summary, cycle: { status: 'open', studentIds: ['a'] } }), ['b', 'c', 'd']);
  assert.deepEqual(addableStudentIds({ summary, cycle: { status: 'closed', studentIds: [] } }), []);
  assert.deepEqual(addableStudentIds({ summary }), []);
});

test('the support lesson address carries only the standard, never students', () => {
  const path = supportLessonPath({
    standard: { code: 'RL.5.1', name: 'Quote accurately', description: 'Quote from a text.' },
    subjectName: 'English',
    title: 'Support: RL.5.1',
    language: 'en'
  });
  assert.ok(path.startsWith('/portal/live-lessons/ai-builder?'));
  const params = new URLSearchParams(path.split('?')[1]);
  assert.equal(params.get('from'), 'support');
  assert.equal(params.get('title'), 'Support: RL.5.1');
  assert.equal(params.get('subject'), 'English');
  assert.equal(params.get('source'), 'RL.5.1 Quote accurately\nQuote from a text.');
  assert.equal(params.get('lang'), 'en');
});

test('error codes map to messages', () => {
  assert.equal(supportDraftErrorKey('AI_GENERATION_FAILED'), 'supportPack.draftFailed');
  assert.equal(supportDraftErrorKey('SUPPORT_DRAFT_EMPTY'), 'oneTap.keepOne');
  assert.equal(supportDraftErrorKey('anything'), 'oneTap.draftFailed');
});
