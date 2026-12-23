import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cycleLoad,
  hasAnyClasses,
  metPercentText,
  rowStatus
} from './adminSummaryPresentation.js';

test('a row with no evidence is status no_evidence regardless of cycles', () => {
  assert.equal(rowStatus({ hasEvidence: false, openReteach: 2 }).tone, 'no_evidence');
  assert.equal(rowStatus({}).labelKey, 'adminSummary.status.noEvidence');
});

test('a row with evidence and any open cycle needs attention', () => {
  assert.equal(rowStatus({ hasEvidence: true, openReteach: 1 }).tone, 'attention');
  assert.equal(rowStatus({ hasEvidence: true, openSupport: 1 }).tone, 'attention');
  assert.equal(
    rowStatus({ hasEvidence: true, openSupport: 1 }).labelKey,
    'adminSummary.status.supportOpen'
  );
});

test('a row with evidence and no open cycle is on track', () => {
  assert.equal(rowStatus({ hasEvidence: false, unavailable: true }).labelKey, "adminSummary.status.unavailable");
  assert.equal(rowStatus({ hasEvidence: true }).tone, 'on_track');
  assert.equal(
    rowStatus({ hasEvidence: true, openReteach: 0, openSupport: 0 }).labelKey,
    'adminSummary.status.onTrack'
  );
});

test('cycle load adds reteach and support cycles', () => {
  assert.equal(cycleLoad({}), 0);
  assert.equal(cycleLoad({ openReteach: 2, openSupport: 3 }), 5);
});

test('met percent is rounded and clamped to 0-100', () => {
  assert.equal(metPercentText({ metPercent: 33.6 }), '34%');
  assert.equal(metPercentText({ metPercent: -5 }), '0%');
  assert.equal(metPercentText({ metPercent: 140 }), '100%');
  assert.equal(metPercentText({}), '0%');
});

test('a summary has classes only when the total is above zero', () => {
  assert.equal(hasAnyClasses({ totals: { classes: 2 } }), true);
  assert.equal(hasAnyClasses({ totals: { classes: 0 } }), false);
  assert.equal(hasAnyClasses(null), false);
});
