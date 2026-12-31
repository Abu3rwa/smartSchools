import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../../', import.meta.url));
const page = (file) => path.join(src, 'pages', file);

const DASHBOARDS = {
  student: page('student/dashboard/StudentDashboardPage/StudentDashboardPage.jsx'),
  teacher: page('teacher/dashboard/TeacherDashboardPage/TeacherDashboardPage.jsx'),
  parent: page('ParentDashboardPage.jsx'),
  admin: page('admin/dashboard/SchoolAdminDashboard/SchoolAdminDashboard.jsx'),
  fallback: page('dashboard/DashboardPage/FallbackDashboard.jsx'),
};
const CHARTS = /^(recharts|d3-)/;

const isFile = (file) => existsSync(file) && statSync(file).isFile();

function resolveImport(from, specifier) {
  let target;
  if (specifier.startsWith('@/')) target = path.join(src, specifier.slice(2));
  else if (specifier.startsWith('.')) target = path.resolve(path.dirname(from), specifier);
  else return null;
  const found = ['', '.js', '.jsx', '.json', '/index.js', '/index.jsx'].map((end) => target + end).find(isFile);
  assert.ok(found, `${specifier} in ${path.relative(src, from)} was not found`);
  return found;
}

/** Every file and package that loads together with `entry`; lazy import() calls are left out. */
function loadedWith(entry) {
  const files = new Set();
  const packages = new Set();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop();
    if (files.has(file)) continue;
    files.add(file);
    if (!/\.jsx?$/.test(file)) continue;
    const code = readFileSync(file, 'utf8');
    const statements = code.matchAll(/^\s*(?:import|export)\s+(?:[\w*{][^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/gm);
    for (const [, specifier] of statements) {
      const found = resolveImport(file, specifier);
      if (found) queue.push(found);
      else packages.add(specifier);
    }
  }
  return { files, packages };
}

const chartPackages = ({ packages }) => [...packages].filter((name) => CHARTS.test(name));

test('the import check follows files and sees the charts library', () => {
  assert.ok(chartPackages(loadedWith(DASHBOARDS.admin)).length > 0);
});

test('opening the dashboard route loads no role dashboard and no charts', () => {
  const route = loadedWith(page('dashboard/DashboardPage/DashboardPage.jsx'));
  for (const [role, file] of Object.entries(DASHBOARDS)) {
    assert.ok(isFile(file), `${role} dashboard file`);
    assert.ok(!route.files.has(file), `${role} dashboard must stay lazy`);
  }
  assert.deepEqual(chartPackages(route), []);
});

test('the student dashboard loads no charts and no other role dashboard', () => {
  const student = loadedWith(DASHBOARDS.student);
  for (const [role, file] of Object.entries(DASHBOARDS)) {
    if (role !== 'student') assert.ok(!student.files.has(file), `${role} dashboard`);
  }
  assert.deepEqual(chartPackages(student), []);
});

test('the PLP page loads the student page only when it is opened', () => {
  const hub = loadedWith(page('plp/PlpHubPage.jsx'));
  const file = page('student/plp/StudentPlpPage/StudentPlpPage.jsx');
  assert.ok(isFile(file));
  assert.ok(!hub.files.has(file));
});

// The staff tabs of the PLP page are now tabs of Student growth.
test('the Student growth page loads no tab until it is opened', () => {
  const growth = loadedWith(page('studentGrowth/StudentGrowthPage.jsx'));
  const tabs = [
    ...['WriteTab', 'FollowUpTab', 'StudentsTab', 'StudentView', 'SuggestedGoals', 'AwardsTab', 'SettingsTab'].map((tab) => `studentGrowth/${tab}`),
    'plp/PlpTeacherClassboardPage', 'plp/PlpSupervisorDashboard', 'plp/PlpAdminConfigPage', 'plp/PlpSupervisorAssignmentsPage',
    'behavior/BehaviorManagementPage/BehaviorLogWorkspace'
  ];
  for (const tab of tabs) {
    const file = page(`${tab}.jsx`);
    assert.ok(isFile(file), tab);
    assert.ok(!growth.files.has(file), `${tab} must stay lazy`);
  }
});
