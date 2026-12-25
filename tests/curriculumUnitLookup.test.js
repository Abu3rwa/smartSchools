import assert from 'node:assert/strict';
import test from 'node:test';

import { buildUnitSummaries, getUnitStandards, listCurrentUnits, loadUnitForRequest, assertClassSubjectStaffAccess, schoolWeekOf } from '../services/curriculumLoop/unitLookup.js';
import { normalizeSections } from '../services/curriculum/curriculumMapServiceHelpers.js';

const buildStandard = (overrides = {}) => ({
    standardId: null,
    sourceType: 'custom_entry',
    code: '',
    title: '',
    description: '',
    framework: '',
    ...overrides
});

test('unit standards are the union across items without duplicates', () => {
    const unit = {
        items: [
            { standards: [buildStandard({ code: 'RL.5.1' }), buildStandard({ code: 'RL.5.2' })] },
            { standards: [buildStandard({ code: 'rl.5.2' }), buildStandard({ code: 'RL.5.3' })] }
        ]
    };

    const standards = getUnitStandards(unit);
    assert.deepEqual(standards.map((standard) => standard.code), ['RL.5.1', 'RL.5.2', 'RL.5.3']);
});

test('a standard is a priority when any item marks it', () => {
    const unit = {
        items: [
            { standards: [buildStandard({ code: 'RL.5.1' }), buildStandard({ code: 'RL.5.2' })] },
            { standards: [buildStandard({ code: 'RL.5.2', isPriority: true })] }
        ]
    };

    const byCode = Object.fromEntries(getUnitStandards(unit).map((standard) => [standard.code, standard]));
    assert.equal(byCode['RL.5.1'].isPriority, false);
    assert.equal(byCode['RL.5.2'].isPriority, true);
});

test('standard ids and codes both identify a standard', () => {
    const id = '507f1f77bcf86cd799439011';
    const unit = {
        items: [
            { standards: [buildStandard({ standardId: id, code: 'RL.5.1' })] },
            { standards: [buildStandard({ standardId: id, code: 'RL.5.1', isPriority: true })] }
        ]
    };

    const standards = getUnitStandards(unit);
    assert.equal(standards.length, 1);
    assert.equal(standards[0].id, id);
    assert.equal(standards[0].isPriority, true);
});

test('entries without an id or code are ignored', () => {
    const unit = {
        items: [{ standards: [buildStandard({ title: 'Unnamed' }), buildStandard({ code: 'SL.5.1' })] }]
    };

    const standards = getUnitStandards(unit);
    assert.equal(standards.length, 1);
    assert.equal(standards[0].code, 'SL.5.1');
});

test('normalising a saved map keeps the priority flag on standard links', () => {
    const sections = normalizeSections([{
        title: 'Unit 1',
        items: [{ title: 'Week 1', standards: [buildStandard({ code: 'RL.5.1', isPriority: true })] }]
    }]);

    assert.equal(sections[0].items[0].standards[0].isPriority, true);
});

test('unit summaries expose weeks, standards and planned lessons', () => {
    const sections = [{
        unitKey: 'unit-1',
        title: 'Unit 1',
        items: [
            { itemKey: 'week-1', title: 'Week 1', startWeek: 3, endWeek: 3, standards: [buildStandard({ code: 'RL.5.1', isPriority: true })], plannedLessons: [{ lessonKey: 'lesson-1', title: 'Lesson A' }] },
            { itemKey: 'week-2', title: 'Week 2', startWeek: 4, endWeek: 5, standards: [buildStandard({ code: 'RL.5.2' })] }
        ]
    }];

    const [unit] = buildUnitSummaries({ sections });
    assert.equal(unit.key, 'unit-1');
    assert.equal(unit.startWeek, 3);
    assert.equal(unit.endWeek, 5);
    assert.deepEqual(unit.standards.map((standard) => standard.code), ['RL.5.1', 'RL.5.2']);
    assert.equal(unit.standards[0].isPriority, true);
    assert.equal(unit.items[0].plannedLessons[0].lessonKey, 'lesson-1');
});

const buildLookupRequest = (overrides = {}) => ({
    schoolId: 'school-1',
    departmentId: null,
    user: { _id: 'admin-1', role: 'admin' },
    query: { classId: 'class-1', subjectId: 'subject-1', academicYear: '2026-2027' },
    ...overrides
});

const buildLookupRepository = (map, { teacherScopes = [] } = {}) => ({
    findCurrentMapUnits: async () => map,
    getTeacherScope: async () => ({ classSubjectKeys: teacherScopes })
});

const buildLookupMap = (overrides = {}) => ({
    _id: 'map-1',
    classId: 'class-1',
    subject: 'subject-1',
    academicYear: '2026-2027',
    status: 'published',
    createdBy: 'teacher-1',
    sections: [{ unitKey: 'unit-1', title: 'Unit 1', items: [{ itemKey: 'week-1', title: 'Week 1', startWeek: 1, endWeek: 1 }] }],
    ...overrides
});

test('one unit is read by its key, and the list reads them all', async () => {
    const asked = [];
    const repository = {
        ...buildLookupRepository(null),
        findCurrentMapUnits: async ({ unitKey }) => { asked.push(unitKey); return buildLookupMap(); }
    };
    const scope = { classId: 'class-1', subjectId: 'subject-1', academicYear: '2026-2027' };
    const { unit } = await loadUnitForRequest({ req: buildLookupRequest(), ...scope, unitKey: 'unit-1', repository });
    await listCurrentUnits({ req: buildLookupRequest(), repository });
    assert.equal(unit.title, 'Unit 1');
    assert.deepEqual(asked, ['unit-1', null]);
});

test('a yes on class access is remembered for that request, class and subject only', async () => {
    let asked = 0;
    const check = (req, classId, allowed = true) => assertClassSubjectStaffAccess({
        req, classId, subjectId: 's1', resolveTeacher: async () => ({ _id: 't1' }), canTeach: async () => { asked += 1; return allowed; }
    });
    const teacherRequest = () => ({ schoolId: 'school-1', user: { _id: 'u1', role: 'teacher' } });
    const req = teacherRequest();

    await check(req, 'c1');
    await check(req, 'c1');
    assert.equal(asked, 1);
    await assert.rejects(check(req, 'c2', false), { statusCode: 403 });
    await assert.rejects(check(req, 'c2', false), { statusCode: 403 });
    await assert.rejects(check(teacherRequest(), 'c1', false), { statusCode: 403 });
    assert.equal(asked, 4);
});

test('listing units returns an empty set when there is no current map', async () => {
    const result = await listCurrentUnits({ req: buildLookupRequest(), repository: buildLookupRepository(null) });
    assert.deepEqual(result, { mapId: null, academicYear: '2026-2027', units: [] });
});

test('listing units returns the current map summaries for viewers', async () => {
    const result = await listCurrentUnits({ req: buildLookupRequest(), repository: buildLookupRepository(buildLookupMap()) });
    assert.equal(result.mapId, 'map-1');
    assert.equal(result.units.length, 1);
    assert.equal(result.units[0].key, 'unit-1');
});

test('listing units includes the unit the teacher marked as current', async () => {
    const result = await listCurrentUnits({
        req: buildLookupRequest(),
        repository: buildLookupRepository(buildLookupMap({ currentUnitKey: 'unit-1' }))
    });
    assert.equal(result.currentUnitKey, 'unit-1');
});

test('teachers only see published maps or their own drafts', async () => {
    const teacherReq = buildLookupRequest({ user: { _id: 'teacher-1', role: 'teacher' }, departmentId: null });

    await assert.rejects(
        listCurrentUnits({
            req: teacherReq,
            repository: buildLookupRepository(buildLookupMap({ status: 'draft', createdBy: 'someone-else' }), { teacherScopes: ['class-1:subject-1'] })
        }),
        (error) => error.statusCode === 403
    );

    const own = await listCurrentUnits({
        req: teacherReq,
        repository: buildLookupRepository(buildLookupMap({ status: 'draft', createdBy: 'teacher-1' }), { teacherScopes: ['class-1:subject-1'] })
    });
    assert.equal(own.units.length, 1);
});

test('a department scoped user cannot read another department map', async () => {
    await assert.rejects(
        listCurrentUnits({
            req: buildLookupRequest({ departmentId: 'dept-1' }),
            repository: buildLookupRepository(buildLookupMap({ department: 'dept-2' }))
        }),
        (error) => error.statusCode === 403
    );
});

test('the school week is counted from the first day of the year, like the weeks of a unit', () => {
    const school = { settings: { academicYearDateOverrides: { '2026-2027': { startDate: '2026-08-31', endDate: '2027-06-30' } } } };
    const weekOn = (date) => schoolWeekOf({ academicYear: '2026-2027', school, now: new Date(date) });
    assert.equal(weekOn('2026-08-31T08:00:00Z'), 1);
    assert.equal(weekOn('2026-09-06T08:00:00Z'), 1);
    assert.equal(weekOn('2026-09-07T08:00:00Z'), 2);
    assert.equal(weekOn('2026-08-01T08:00:00Z'), 0, 'no unit has started before the year does');
});
