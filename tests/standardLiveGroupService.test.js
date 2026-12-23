import test from 'node:test';
import assert from 'node:assert/strict';

import { createStandardLiveGroupService } from '../services/curriculumLoop/standardLiveGroupService.js';

const chain = (value) => ({ select: () => chain(value), lean: async () => value });

const unit = {
    map: { academicYear: '2026/2027' },
    unit: { items: [{ standards: [{ standardId: 'std1', code: 'RL.5.1', title: 'Quote accurately' }] }] }
};

const req = {
    schoolId: 'school-1',
    user: { _id: 'user-1', role: 'teacher' }
};

const build = ({ students = [], groups = [], assertAccess = async () => {}, loadUnit = async () => unit } = {}) => {
    const service = createStandardLiveGroupService({
        models: { Student: { find: () => chain(students) }, LiveGroup: { find: () => chain(groups) } },
        loadUnit,
        assertAccess
    });
    return service;
};

const baseArgs = {
    req,
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026/2027',
    unitKey: 'unit-1',
    standardId: 'std1'
};

test('maps students to their app accounts and lists those without one', async () => {
    const service = build({
        students: [
            { _id: 's1', user: 'u1', firstName: 'Aisha', lastName: 'Khan' },
            { _id: 's2', user: null, firstName: 'Bilal', lastName: 'Omar' },
            { _id: 's3', user: 'u3', firstName: 'Cyra', lastName: '' }
        ]
    });

    const result = await service.getMembers({ ...baseArgs, studentIds: ['s1', 's2', 's3'] });

    assert.deepEqual(result.userStudentIds, ['u1', 'u3']);
    assert.deepEqual(result.members, [
        { userId: 'u1', name: 'Aisha Khan', groupName: '' },
        { userId: 'u3', name: 'Cyra', groupName: '' }
    ]);
    assert.deepEqual(result.skipped, [{ id: 's2', name: 'Bilal Omar' }]);
});

test('names the live group a student is already in, and the names in use', async () => {
    const service = build({
        students: [{ _id: 's1', user: 'u1', firstName: 'Aisha', lastName: 'Khan' }],
        groups: [{ name: 'Group 1', studentIds: ['u1', 'u9'] }]
    });
    const result = await service.getMembers({ ...baseArgs, studentIds: ['s1'] });
    assert.equal(result.members[0].groupName, 'Group 1');
    assert.deepEqual(result.groupNames, ['Group 1']);
});

test('a student missing from the school is reported, not dropped', async () => {
    const service = build({ students: [] });
    const result = await service.getMembers({ ...baseArgs, studentIds: ['ghost'] });
    assert.deepEqual(result.members, []);
    assert.deepEqual(result.skipped, [{ id: 'ghost', name: 'Student' }]);
});

test('deduplicates repeated user accounts and blanks', async () => {
    const service = build({
        students: [{ _id: 's1', user: 'u1', firstName: 'A', lastName: 'K' }]
    });
    const result = await service.getMembers({ ...baseArgs, studentIds: ['s1', 's1', '', 's1'] });
    assert.deepEqual(result.members.map((member) => member.userId), ['u1']);
    assert.deepEqual(result.skipped, []);
});

test('a standard outside the unit is a 404', async () => {
    const service = build();
    await assert.rejects(
        () => service.getMembers({ ...baseArgs, standardId: 'other', studentIds: ['s1'] }),
        (error) => error.code === 'UNIT_STANDARD_NOT_FOUND' && error.statusCode === 404
    );
});

test('access is checked before any student lookup', async () => {
    let looked = false;
    const service = createStandardLiveGroupService({
        models: { Student: { find: () => { looked = true; return chain([]); } } },
        loadUnit: async () => unit,
        assertAccess: async () => { throw Object.assign(new Error('no'), { statusCode: 403 }); }
    });

    await assert.rejects(() => service.getMembers({ ...baseArgs, studentIds: ['s1'] }));
    assert.equal(looked, false);
});
