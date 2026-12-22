import assert from 'node:assert/strict';
import test from 'node:test';
import GradebookConfig from '../models/GradebookConfig.js';
import {
    cloneGradebookConfig,
    createGradebookConfig,
    getGradebookConfig,
    resolveSemesterForDate
} from '../services/gradebookConfigService.js';
import { resolveResultsPeriod } from '../services/curriculumLoop/evidence/resultsPeriod.js';
import { resolveAcademicYearDateRange } from '../utils/academicYear.js';
import { describeSemesterProblem } from '../utils/schoolPeriods.js';

const SCHOOL = '507f1f77bcf86cd799439011';
const semesters = [
    { number: 1, label: 'S1', startDate: new Date('2026-08-20'), endDate: new Date('2027-01-15') },
    { number: 2, label: 'S2', startDate: new Date('2027-01-24'), endDate: new Date('2027-06-20') }
];
const chain = (value) => {
    const query = { sort: () => query, select: () => query, lean: async () => value };
    return query;
};

test('saving a year that already has a hidden setup updates it instead of adding a second one', async (t) => {
    const hidden = { _id: '507f1f77bcf86cd799439012', academicYear: '2026-2027', isActive: false };
    t.mock.method(GradebookConfig, 'findOne', () => chain(hidden));
    const switchOff = t.mock.method(GradebookConfig, 'updateMany', async () => ({}));
    const insert = t.mock.method(GradebookConfig.prototype, 'save', async () => {
        throw Object.assign(new Error('duplicate'), { code: 11000 });
    });
    const updates = [];
    t.mock.method(GradebookConfig, 'findByIdAndUpdate', (id, update) => {
        updates.push({ id, update });
        return Object.assign(Promise.resolve(hidden), { lean: async () => hidden });
    });

    await createGradebookConfig({ school: SCHOOL, academicYear: '2026-2027', semesters, categories: [] });

    assert.equal(insert.mock.callCount(), 0);
    assert.equal(switchOff.mock.callCount(), 0);
    assert.equal(updates.length, 1);
    const set = updates[0].update.$set || updates[0].update;
    assert.equal(set.isActive, true);
    assert.equal(set.semesters.length, 2);
    assert.equal('categories' in set && set.categories !== undefined, false, 'saved categories are kept');
});

test('a hidden setup is found when its year is opened', async (t) => {
    let filter;
    t.mock.method(GradebookConfig, 'findOne', (query) => { filter = query; return chain({ semesters }); });
    await getGradebookConfig(SCHOOL, '2026-2027');
    assert.deepEqual(filter, { school: SCHOOL, academicYear: '2026-2027' });
});

test('cloning onto a year that has a setup is refused and changes nothing', async (t) => {
    t.mock.method(GradebookConfig, 'findById', () => chain({ _id: 'a', school: SCHOOL, academicYear: '2025-2026' }));
    t.mock.method(GradebookConfig, 'findOne', () => chain({ _id: 'b' }));
    const switchOff = t.mock.method(GradebookConfig, 'updateMany', async () => ({}));
    await assert.rejects(cloneGradebookConfig('a', '2026-2027', SCHOOL), { statusCode: 409 });
    assert.equal(switchOff.mock.callCount(), 0);
});

test('a date belongs to the semester whose dates cover it, including the whole last day', async (t) => {
    t.mock.method(GradebookConfig, 'findOne', () => chain({ semesters }));
    assert.equal(await resolveSemesterForDate(SCHOOL, new Date('2027-01-10T10:00:00Z')), 1);
    assert.equal(await resolveSemesterForDate(SCHOOL, new Date('2027-01-15T14:00:00Z')), 1);
    assert.equal(await resolveSemesterForDate(SCHOOL, new Date('2027-01-24T08:00:00Z')), 2);
});

test('with no semester dates the month rule still applies', async (t) => {
    t.mock.method(GradebookConfig, 'findOne', () => chain(null));
    assert.equal(await resolveSemesterForDate(SCHOOL, new Date('2026-10-10T10:00:00Z')), 1);
    assert.equal(await resolveSemesterForDate(SCHOOL, new Date('2027-03-10T10:00:00Z')), 2);
});

test('overlapping, reversed and out-of-year semesters are refused', () => {
    assert.equal(describeSemesterProblem(semesters, '2026-2027'), '');
    assert.ok(describeSemesterProblem([semesters[0], { ...semesters[1], startDate: new Date('2027-01-10') }], '2026-2027'));
    assert.ok(describeSemesterProblem([{ ...semesters[0], endDate: new Date('2026-08-01') }], '2026-2027'));
    assert.ok(describeSemesterProblem(semesters, '2024-2025'));
});

test("a new year does not inherit last year's saved dates", () => {
    const school = {
        settings: {
            currentAcademicYear: '2026-2027',
            academicYearStartDate: new Date('2025-09-01'),
            academicYearEndDate: new Date('2026-06-20')
        }
    };
    assert.equal(resolveAcademicYearDateRange('2026-2027', school).startDate.getUTCFullYear(), 2026);
});

test('standards results cover the picked semester, else the school default', async (t) => {
    t.mock.method(GradebookConfig, 'findOne', () => chain({ semesters }));
    const base = { schoolId: SCHOOL, academicYear: '2026-2027', school: {}, schoolAcademicYear: '2026-2027' };

    const full = await resolveResultsPeriod({ ...base, standardsPeriod: 'full_year' });
    assert.deepEqual(full, { key: 'full_year', includes: null });

    const second = await resolveResultsPeriod({ ...base, requested: 'semester_2', standardsPeriod: 'full_year' });
    assert.equal(second.key, 'semester_2');
    assert.equal(second.includes(new Date('2027-01-10')), false);
    assert.equal(second.includes(new Date('2027-02-10')), true);

    const byDefault = await resolveResultsPeriod({ ...base, standardsPeriod: 'semester' });
    assert.match(byDefault.key, /^semester_[12]$/);
    const pastYear = await resolveResultsPeriod({ ...base, academicYear: '2025-2026', standardsPeriod: 'semester' });
    assert.equal(pastYear.key, 'full_year');
});
