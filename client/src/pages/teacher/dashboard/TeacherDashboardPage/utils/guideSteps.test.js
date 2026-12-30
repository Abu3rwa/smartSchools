import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { GUIDE_PARTS, GUIDE_STEPS, SUPPORT_PATH, firstStepOf, stageState } from './guideSteps.js';

const require = createRequire(import.meta.url);
const texts = {
    en: require('../../../../../i18n/locales/en/teacherGuide.json'),
    ar: require('../../../../../i18n/locales/ar/teacherGuide.json')
};

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;
const placeholders = (text) => [...text.matchAll(/{{(\w+)}}/g)].map((match) => match[1]).sort();
const tags = (text) => (text.match(/<\/?b>/g) || []).join('');

test('every step has a title and a text in both languages, and no text is left over', () => {
    const keys = GUIDE_STEPS.map((step) => step.key);
    assert.equal(new Set(keys).size, keys.length, 'a step is listed twice');
    for (const [language, { steps }] of Object.entries(texts)) {
        assert.deepEqual(Object.keys(steps), keys, language);
        for (const key of keys) {
            assert.ok(isFilled(steps[key].title) && isFilled(steps[key].text), `${language} ${key}`);
        }
    }
});

test('both languages name the same buttons in each step', () => {
    for (const { key } of GUIDE_STEPS) {
        const [en, ar] = [texts.en.steps[key].text, texts.ar.steps[key].text];
        assert.deepEqual(placeholders(ar), placeholders(en), key);
        assert.equal(tags(ar), tags(en), key);
    }
});

test('a step stays short enough to read at a glance', () => {
    for (const { key } of GUIDE_STEPS) {
        assert.ok(texts.en.steps[key].text.split(/\s+/).length <= 32, key);
    }
});

test('the parts follow each other, and each opens on its first step', () => {
    assert.deepEqual([...new Set(GUIDE_STEPS.map((step) => step.part))], GUIDE_PARTS);
    assert.deepEqual(GUIDE_PARTS.map(firstStepOf), [0, 5]);
});

test('only the support part follows the path, and every place on it is reached', () => {
    const stages = GUIDE_STEPS.filter((step) => step.stage);
    assert.ok(stages.every((step) => step.part === 'support'));
    assert.deepEqual([...new Set(stages.map((step) => step.stage))], SUPPORT_PATH);
});

test('the path shows what is behind and what is ahead', () => {
    assert.deepEqual(SUPPORT_PATH.map((stage) => stageState(stage, 'quiz')), ['past', 'past', 'now', 'next']);
});
