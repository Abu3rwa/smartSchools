import test from 'node:test';
import assert from 'node:assert/strict';
import { actsAsAdmin, hasRoleFor, isAdminOnly } from './adminAccess.js';

test('an admin-only list is one whose every role is admin or super admin', () => {
  assert.equal(isAdminOnly(['admin']), true);
  assert.equal(isAdminOnly(['admin', 'super_admin']), true);
  assert.equal(isAdminOnly(['admin', 'teacher']), false);
  assert.equal(isAdminOnly([]), false);
  assert.equal(isAdminOnly(undefined), false);
});

test('a page for the acting role stays closed to an assigned role that is switched away', () => {
  const teacher = { role: 'teacher', roles: ['teacher', 'admin'] };
  const pageRoles = ['admin', 'department_principal'];
  assert.equal(hasRoleFor(teacher, pageRoles, { activeRoleOnly: true }), false);
  assert.equal(hasRoleFor({ role: 'admin' }, pageRoles, { activeRoleOnly: true }), true);
  assert.equal(hasRoleFor(teacher, pageRoles), true);
  assert.equal(hasRoleFor(teacher, ['admin']), false);
  assert.equal(hasRoleFor(null, pageRoles), false);
});

test('administration follows the acting role, not the assigned role list', () => {
  assert.equal(actsAsAdmin({ role: 'admin', roles: ['admin', 'teacher'] }), true);
  assert.equal(actsAsAdmin({ role: 'teacher', roles: ['teacher', 'admin'] }), false);
  assert.equal(actsAsAdmin({ role: 'super_admin' }), true);
  assert.equal(actsAsAdmin(null), false);
});
