import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const enGuide = require('../../i18n/locales/en/curriculumLoop.json').guide;
const arGuide = require('../../i18n/locales/ar/curriculumLoop.json').guide;

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;

test('the guide has its chrome strings in both languages', () => {
  for (const key of ['open', 'title', 'subtitle', 'close', 'tocLabel']) {
    assert.ok(isFilled(enGuide[key]), `en guide.${key} is missing`);
    assert.ok(isFilled(arGuide[key]), `ar guide.${key} is missing`);
  }
});

test('the guide has the same sections in both languages', () => {
  assert.ok(Array.isArray(enGuide.sections) && enGuide.sections.length > 0, 'en guide.sections is empty');
  assert.equal(arGuide.sections.length, enGuide.sections.length, 'ar/en section count differs');
});

test('every section is complete and mirrors its translation', () => {
  enGuide.sections.forEach((enSection, index) => {
    const arSection = arGuide.sections[index];
    assert.ok(isFilled(enSection.heading), `en section ${index} has no heading`);
    assert.ok(isFilled(arSection.heading), `ar section ${index} has no heading`);
    assert.ok(Array.isArray(enSection.points) && enSection.points.length > 0, `en section ${index} has no points`);
    assert.equal(arSection.points.length, enSection.points.length, `section ${index} point count differs`);
    enSection.points.forEach((point) => assert.ok(isFilled(point), `en section ${index} has an empty point`));
    arSection.points.forEach((point) => assert.ok(isFilled(point), `ar section ${index} has an empty point`));
    if (enSection.intro !== undefined) {
      assert.ok(isFilled(arSection.intro), `ar section ${index} is missing its intro`);
    }
    assert.equal(Boolean(arSection.numbered), Boolean(enSection.numbered), `section ${index} numbering differs`);
  });
});
