import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { studentNavLinks } from './studentNavLinks.js';

const sourceRoot = new URL('../../../../../', import.meta.url);

test('the student dashboard offers SkillPath once, to every student', () => {
  const found = studentNavLinks.filter((item) => item.path === '/portal/skillpath');
  assert.equal(found.length, 1);
  assert.equal(found[0].labelKey, 'skillpath');
  assert.equal(typeof found[0].icon, 'function');
  assert.equal(found[0].feature, undefined);
  assert.equal(found[0].liveLessons, undefined);
});

test('every page the old dashboard opened can still be reached from it', () => {
  // My progress in the header opens My skills, which links My grades; its banner links the other progress pages.
  const page = [
    '../StudentDashboardPage.jsx', '../components/HomeWork.jsx',
    '../../../../../components/layout/header/studentNav.js', '../../../academics/StudentSkillsPage/StudentSkillsPage.jsx',
    '../../../../../components/student/ProgressLinks.jsx',
  ].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n');
  const paths = studentNavLinks.map((item) => item.path);
  for (const path of [
    '/portal/my-grades', '/portal/my-assignments', '/portal/games',
    '/portal/skillpath', '/portal/my-results', '/portal/map-test-prep/student',
    '/portal/spelling/student', '/portal/vocabulary/student', '/portal/reading', '/portal/writing',
    '/portal/tutor', '/portal/plp', '/portal/live-lessons/join',
  ]) {
    assert.ok(paths.includes(path) || page.includes(`"${path}"`) || page.includes(`'${path}'`), path);
  }
});

test('every card has English and Arabic words', () => {
  for (const language of ['en', 'ar']) {
    const locale = JSON.parse(readFileSync(new URL(`i18n/locales/${language}/layout.sidebar.json`, sourceRoot), 'utf8'));
    for (const { labelKey } of studentNavLinks) {
      assert.ok(locale.items[labelKey]?.trim(), `${language} ${labelKey}`);
      assert.ok(locale.studentDashboard.descriptions[labelKey]?.trim(), `${language} ${labelKey} text`);
    }
  }
});

test('the SkillPath card has English and Arabic labels and descriptions', () => {
  for (const language of ['en', 'ar']) {
    const locale = JSON.parse(readFileSync(new URL(`i18n/locales/${language}/layout.sidebar.json`, sourceRoot), 'utf8'));
    assert.ok(locale.items.skillpath?.trim(), `${language} label`);
    assert.ok(locale.studentDashboard.descriptions.skillpath?.trim(), `${language} description`);
  }
});
