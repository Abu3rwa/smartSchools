import assert from 'node:assert/strict';
import test from 'node:test';

import { buildTeacherMenus } from './teacherMenus.js';

const items = (...paths) => paths.map((path) => ({ path: `/portal/${path}` }));

test('a tab with nothing to show is left out', () => {
    const { tabs } = buildTeacherMenus(items('dashboard', 'lessons'));
    assert.deepEqual(tabs.map((tab) => tab.key), ['home', 'teach']);
});

test('a page outside every group is still reachable', () => {
    const { rest } = buildTeacherMenus(items('dashboard', 'notifications', 'lessons', 'settings', 'log-lesson-time'));
    assert.deepEqual(rest.map((item) => item.path), ['/portal/settings', '/portal/log-lesson-time']);
});
