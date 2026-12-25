import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// The build can put studentPortal.css after the reading CSS, so one class is not enough.
test('the reading screens keep their own look when .sp-page loads last', () => {
  const story = css('./story/ReadingStory.css');
  const aloud = css('./ReadingFluencyPracticePage.css');
  assert.match(story, /\.sp-page\.rs-screen \{ margin: 0; border-radius: 0; background: var\(--sp-soft\); \}/);
  assert.match(story, /\.sp-page\.rs-screen--message \{[^}]*background: var\(--sp-surface\)/);
  assert.match(aloud, /\.sp-page\.rs-screen\.ra-screen \{ background: #0e5a72; \}/);
});
