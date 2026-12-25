import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import i18next from 'i18next';

const load = (language) => JSON.parse(
  readFileSync(new URL(`../../../../i18n/locales/${language}/reading.json`, import.meta.url), 'utf8'),
);

const i18n = i18next.createInstance();
await i18n.init({
  lng: 'en',
  resources: { en: { reading: load('en') }, ar: { reading: load('ar') } },
  interpolation: { escapeValue: false },
});

const goal = (lng, count) => i18n.t('reading:fluency.goal', { lng, count });

test('the reading goal is singular for one and plural after that', () => {
  assert.equal(goal('en', 1), 'Goal: read each part 1 time');
  assert.equal(goal('en', 3), 'Goal: read each part 3 times');
});

test('the Arabic goal uses every Arabic number form', () => {
  assert.equal(goal('ar', 1), 'الهدف: قراءة كل جزء مرة واحدة');
  assert.equal(goal('ar', 2), 'الهدف: قراءة كل جزء مرتين');
  assert.equal(goal('ar', 3), 'الهدف: قراءة كل جزء 3 مرات');
  assert.equal(goal('ar', 11), 'الهدف: قراءة كل جزء 11 مرة');
});

test('the other counted sentences never fall back to a key or an empty number', () => {
  for (const key of ['capTitle', 'capReached', 'goalMet']) {
    for (const lng of ['en', 'ar']) {
      for (const count of [0, 1, 2, 3, 11, 100]) {
        const text = i18n.t(`reading:fluency.${key}`, { lng, count });
        assert.doesNotMatch(text, /\{\{|fluency\./);
        assert.ok(count === 1 || count === 2 || text.includes(String(count)));
      }
    }
  }
  assert.equal(i18n.t('reading:fluency.capTitle', { count: 1 }), "You've read this part 1 time.");
});
