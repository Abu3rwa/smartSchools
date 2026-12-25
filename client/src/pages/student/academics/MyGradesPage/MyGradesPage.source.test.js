import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const selectorsOf = (css) => css
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/@media[^{]*\{/g, '')
  .replace(/\{[^{}]*\}/g, '{}')
  .split(/\{\}|\}/)
  .flatMap((part) => part.split(/,(?![^(]*\))/))
  .map((selector) => selector.trim())
  .filter(Boolean);

// The build can put studentPortal.css and SkillPath's .sp-page after this file.
test('every rule names the page, so the CSS wins in any load order', () => {
  const selectors = selectorsOf(read('./MyGradesPage.css'));
  assert.ok(selectors.length > 40);
  for (const selector of selectors) assert.match(selector, /\.sp-page\.my-grades/);
});

test('students get their own page, and the staff route keeps the gradebook', () => {
  const routes = read('../../../../App.jsx').split(/<Route\s+/);
  const elementOf = (path) => routes.find((part) => part.startsWith(`path="${path}"`));
  assert.match(elementOf('my-grades'), /<MyGradesPage \/>/);
  assert.match(elementOf('grades/student/:studentId'), /<StudentGradesPage \/>/);
});
