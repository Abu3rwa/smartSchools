import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const en = require('../../../../../i18n/locales/en/curriculumLoop.json');
const ar = require('../../../../../i18n/locales/ar/curriculumLoop.json');
const enPractice = require('../../../../../i18n/locales/en/studentPractice.json');
const arPractice = require('../../../../../i18n/locales/ar/studentPractice.json');

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;

test('the student practice lock label exists in both languages', () => {
  assert.ok(isFilled(enPractice.dashboard.actions.supportLocked), 'en supportLocked is missing');
  assert.ok(isFilled(arPractice.dashboard.actions.supportLocked), 'ar supportLocked is missing');
});

test('the locked quick check notice has every string and placeholder in both languages', () => {
  for (const key of ['finishFirst', 'progress', 'start', 'continue', 'askTeacher']) {
    assert.ok(isFilled(enPractice.supportLock[key]), `en supportLock.${key} is missing`);
    assert.ok(isFilled(arPractice.supportLock[key]), `ar supportLock.${key} is missing`);
    assert.notEqual(arPractice.supportLock[key], enPractice.supportLock[key], `ar supportLock.${key} is still English`);
  }
  for (const { supportLock } of [enPractice, arPractice]) {
    assert.match(supportLock.finishFirst, /\{\{title\}\}/);
    assert.match(supportLock.progress, /\{\{done\}\}.*\{\{total\}\}/);
  }
});

const PROMPT_KEYS = [
  'menuButton', 'title', 'intro', 'close', 'kind', 'kindQuestions', 'kindLesson', 'kindTask',
  'lang', 'langEn', 'langAr', 'count', 'promptLabel', 'getPrompt', 'loading', 'loadFailed',
  'copy', 'copied', 'refKeyTitle', 'refKeyHint', 'refUnknown', 'noRefs', 'pasteTitle',
  'pasteHint', 'pastePlaceholder', 'check', 'downloadCsv', 'validSummary', 'invalidLines',
  'fatalEmpty', 'fatalMissingHeaders', 'fatalNoRows', 'fatalTooManyRows', 'pasteError'
];

test('the copy AI prompt panel has every string in both languages', () => {
  assert.ok(en.prompt && ar.prompt, 'prompt block is missing');
  for (const key of PROMPT_KEYS) {
    assert.ok(isFilled(en.prompt[key]), `en prompt.${key} is missing`);
    assert.ok(isFilled(ar.prompt[key]), `ar prompt.${key} is missing`);
  }
});

test('the copy AI prompt panel is translated without stray English in Arabic', () => {
  const shared = ['title', 'kind', 'lang', 'copy', 'check', 'pasteTitle', 'downloadCsv'];
  shared.forEach((key) => {
    assert.notEqual(ar.prompt[key], en.prompt[key], `ar prompt.${key} is still English`);
  });
});


const LIVE_GROUP_KEYS = [
  'button', 'title', 'close', 'loading', 'loadFailed', 'members', 'inGroup', 'skippedHint_one', 'skippedHint_other',
  'skippedToast_one', 'skippedToast_other', 'noneLeft', 'nameLabel', 'defaultName', 'make', 'making', 'made',
  'saveFailed', 'cancel'
];

test('the live-lesson group dialog has every string in both languages', () => {
  assert.ok(en.liveGroup && ar.liveGroup, 'liveGroup block is missing');
  for (const key of LIVE_GROUP_KEYS) {
    assert.ok(isFilled(en.liveGroup[key]), `en liveGroup.${key} is missing`);
    assert.ok(isFilled(ar.liveGroup[key]), `ar liveGroup.${key} is missing`);
  }
});

test('the compact grid controls have every string in both languages', () => {
  const enKeys = [
    ['tools', 'filters'],
    ['tools', 'more'],
    ['mode', 'currentShort'],
    ['tools', 'focusMode'],
    ['tools', 'exitFocusMode']
  ];
  for (const [group, key] of enKeys) {
    assert.ok(isFilled(en.unitResults?.[group]?.[key]), `en ${group}.${key} is missing`);
    assert.ok(isFilled(ar.unitResults?.[group]?.[key]), `ar ${group}.${key} is missing`);
    assert.notEqual(
      en.unitResults[group][key],
      ar.unitResults[group][key],
      `ar ${group}.${key} is still English`
    );
  }
});

test('the live-lesson group dialog is translated without stray English in Arabic', () => {
  const shared = ['title', 'nameLabel', 'make', 'cancel', 'close', 'made', 'noneLeft'];
  shared.forEach((key) => {
    assert.notEqual(ar.liveGroup[key], en.liveGroup[key], `ar liveGroup.${key} is still English`);
  });
});

test('the live-group dialog keeps its number, count and name placeholders in both languages', () => {
  for (const block of [en.liveGroup, ar.liveGroup]) {
    assert.match(block.members, /\{\{chosen\}\}.*\{\{total\}\}/);
    assert.match(block.inGroup, /\{\{name\}\}/);
    assert.match(block.skippedHint_other, /\{\{count\}\}/);
    assert.match(block.skippedToast_other, /\{\{count\}\}/);
  }
});

test('the suggested group name is neutral, because students see it', () => {
  assert.equal(en.liveGroup.defaultName, 'Group {{number}}');
  assert.equal(ar.liveGroup.defaultName, 'المجموعة {{number}}');
});
