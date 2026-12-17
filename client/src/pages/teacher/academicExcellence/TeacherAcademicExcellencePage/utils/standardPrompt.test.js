import test from 'node:test';
import assert from 'node:assert/strict';

import { STANDARD_PROMPT_KINDS, copyPromptText, promptGroupsFor } from './standardPrompt.js';

test('offers the full pack first and every format', () => {
  assert.deepEqual(STANDARD_PROMPT_KINDS, ['full_pack', 'live_lesson', 'google_form', 'in_app', 'study_guide']);
});

test('counts the Not yet and Approaching groups', () => {
  assert.deepEqual(promptGroupsFor({ notYetStudentIds: ['a', 'b'], approachingStudentIds: ['c'] }), { not_yet: 2, approaching: 1 });
  assert.deepEqual(promptGroupsFor({}), { not_yet: 0, approaching: 0 });
});

test('copying nothing reports failure', async () => {
  assert.equal(await copyPromptText(''), false);
});
