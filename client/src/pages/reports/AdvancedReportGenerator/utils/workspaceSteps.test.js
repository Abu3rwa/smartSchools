import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAFT_STATUSES } from '../constants.js';
import { barActions, canOpenStep, compactPane, stepBlocker } from './workspaceSteps.js';

test('a step says what is missing before it lets the teacher continue', () => {
  assert.equal(stepBlocker(1, { studentId: '' }), 'needStudent');
  assert.equal(stepBlocker(1, { studentId: 's1' }), null);
  assert.equal(stepBlocker(2, { studentId: 's1', sources: [] }), 'needSource');
  assert.equal(stepBlocker(2, { studentId: 's1', sources: ['grades'] }), null);
});

test('completed steps can be reopened, later ones only with a draft', () => {
  assert.equal(canOpenStep(1, 3, false), true);
  assert.equal(canOpenStep(3, 1, false), false);
  assert.equal(canOpenStep(3, 1, true), true);
  assert.equal(canOpenStep(2, 2, true), false);
});

test('narrow screens show no preview before the review step', () => {
  assert.equal(compactPane({ step: 1, hasPreview: true, pane: 'preview' }), 'details');
  assert.equal(compactPane({ step: 3, hasPreview: false, pane: 'preview' }), 'details');
  assert.equal(compactPane({ step: 3, hasPreview: true, pane: 'preview' }), 'preview');
});

test('the one action bar holds Back and the next step together', () => {
  assert.deepEqual(barActions({ step: 1 }), { back: false, primary: 'continue', secondary: [], message: null });
  assert.deepEqual(barActions({ step: 3, hasDraft: false }), { back: true, primary: 'generate', secondary: [], message: null });

  const draft = barActions({ step: 3, hasDraft: true, status: DRAFT_STATUSES.DRAFT });
  assert.equal(draft.back, true);
  assert.equal(draft.primary, 'approve');
  assert.deepEqual(draft.secondary, ['regenerate', 'cancelDraft']);

  const sent = barActions({ step: 3, hasDraft: true, status: DRAFT_STATUSES.SENT });
  assert.equal(sent.back, true);
  assert.equal(sent.primary, 'startNew');
  assert.equal(sent.message, 'sentBanner');
});

test('sending is offered only after approval, and never when delivery is unclear', () => {
  const primaryFor = (status) => barActions({ step: 3, hasDraft: true, status }).primary;
  assert.equal(primaryFor(DRAFT_STATUSES.APPROVED), 'send');
  assert.equal(primaryFor(DRAFT_STATUSES.FAILED), 'send');
  assert.equal(primaryFor(DRAFT_STATUSES.PARTIAL), 'retryFailed');
  assert.equal(primaryFor(DRAFT_STATUSES.UNKNOWN), 'checkDelivery');
  assert.equal(primaryFor(DRAFT_STATUSES.SENDING), null);
  assert.equal(primaryFor(DRAFT_STATUSES.CANCELLED), null);
});

test('no action is offered twice in the same bar', () => {
  for (const status of Object.values(DRAFT_STATUSES)) {
    const { primary, secondary } = barActions({ step: 3, hasDraft: true, status });
    const all = [primary, ...secondary].filter(Boolean);
    assert.equal(new Set(all).size, all.length, status);
  }
});
