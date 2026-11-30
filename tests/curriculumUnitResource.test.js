import assert from 'node:assert/strict';
import test from 'node:test';

import { createUnitResourceService } from '../services/curriculumLoop/unitResourceService.js';

const buildReq = (role = 'admin') => ({
    schoolId: 'school-1',
    departmentId: null,
    user: { _id: 'user-1', role }
});

const buildMap = () => ({
    _id: 'map-1',
    classId: 'class-1',
    subject: 'subject-1',
    academicYear: '2026-2027',
    status: 'published',
    createdBy: 'teacher-1',
    sections: [{
        unitKey: 'unit-1',
        title: 'Unit 1',
        items: [{
            itemKey: 'week-1',
            title: 'Week 1',
            startWeek: 1,
            endWeek: 1,
            standards: [{ standardId: 'std-in-unit', code: 'RL.5.1', title: 'Read closely' }]
        }]
    }]
});

const buildRepository = (map = buildMap()) => ({
    findCurrentCurriculumMapByScope: async () => map,
    getTeacherScope: async () => ({ classSubjectKeys: ['class-1:subject-1'] })
});

const query = (value) => ({
    select: () => query(value),
    sort: () => query(value),
    lean: async () => value
});

const buildService = ({
    map = buildMap(),
    stored = null,
    onCreate = null,
    onDelete = null,
    canTeach = async () => true
} = {}) => {
    const service = createUnitResourceService({
        repository: buildRepository(map),
        ResourceModel: {
            find: () => query([]),
            findById: () => query(stored),
            create: async (payload) => {
                if (onCreate) onCreate(payload);
                return { _id: 'resource-new', ...payload };
            },
            deleteOne: async (filter) => {
                if (onDelete) onDelete(filter);
                return { deletedCount: 1 };
            }
        },
        resolveTeacher: async () => ({ _id: 'teacher-1' }),
        canTeach
    });
    return service;
};

const addPayload = (overrides = {}) => ({
    req: buildReq(),
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    unitKey: 'unit-1',
    title: 'Unit video',
    url: 'https://example.com/video',
    kind: 'link',
    standardId: null,
    ...overrides
});

const expectError = async (promise, statusCode, code) => {
    await assert.rejects(promise, (error) => {
        assert.equal(error.statusCode, statusCode);
        if (code) assert.equal(error.code, code);
        return true;
    });
};

test('a resource link must be http or https', async () => {
    const service = buildService();
    await expectError(service.addResource(addPayload({ url: 'ftp://example.com/file' })), 400, 'RESOURCE_URL_INVALID');
});

test('a resource title is required', async () => {
    const service = buildService();
    await expectError(service.addResource(addPayload({ title: '   ' })), 400, 'RESOURCE_TITLE_REQUIRED');
});

test('a standard outside the unit cannot be attached to a resource', async () => {
    const service = buildService();
    await expectError(service.addResource(addPayload({ standardId: 'std-elsewhere' })), 400, 'RESOURCE_STANDARD_NOT_IN_UNIT');
});

test('a valid resource uses the map academic year', async () => {
    let created = null;
    const service = buildService({ onCreate: (payload) => { created = payload; } });

    const resource = await service.addResource(addPayload({ standardId: 'std-in-unit' }));

    assert.equal(resource.id, 'resource-new');
    assert.equal(resource.url, 'https://example.com/video');
    assert.equal(created.academicYear, '2026-2027');
    assert.equal(created.standardId, 'std-in-unit');
    assert.equal(created.kind, 'link');
});

test('resources can only be removed by staff of the class and subject', async () => {
    const service = buildService({
        stored: { _id: 'resource-1', school: 'school-1', unitKey: 'unit-1', class: 'class-1', subject: 'subject-1' },
        canTeach: async () => false
    });

    await expectError(
        service.removeResource({ req: buildReq('teacher'), classId: 'class-1', subjectId: 'subject-1', unitKey: 'unit-1', resourceId: 'resource-1' }),
        403
    );
});

test('a query scope cannot be used to remove a resource stored for another class', async () => {
    const service = buildService({
        stored: { _id: 'resource-1', school: 'school-1', unitKey: 'unit-1', class: 'class-2', subject: 'subject-2' },
        canTeach: async (_teacherId, classId, subjectId) => classId === 'class-1' && subjectId === 'subject-1'
    });

    await expectError(
        service.removeResource({ req: buildReq('teacher'), classId: 'class-1', subjectId: 'subject-1', unitKey: 'unit-1', resourceId: 'resource-1' }),
        403
    );
});

test('removal authorizes against the resource scope, not the query scope', async () => {
    const service = buildService({
        stored: { _id: 'resource-1', school: 'school-1', unitKey: 'unit-1', class: 'class-1', subject: 'subject-1' },
        canTeach: async (_teacherId, classId, subjectId) => classId === 'class-1' && subjectId === 'subject-1'
    });

    const result = await service.removeResource({
        req: buildReq('teacher'),
        classId: 'class-9',
        subjectId: 'subject-9',
        unitKey: 'unit-1',
        resourceId: 'resource-1'
    });
    assert.equal(result.id, 'resource-1');
});

test('a resource of another school is not found', async () => {
    const service = buildService({ stored: { _id: 'resource-1', school: 'school-2', unitKey: 'unit-1' } });
    await expectError(
        service.removeResource({ req: buildReq(), unitKey: 'unit-1', resourceId: 'resource-1' }),
        404,
        'RESOURCE_NOT_FOUND'
    );
});

test('removing a resource deletes it within the school', async () => {
    let deletedFilter = null;
    const service = buildService({
        stored: { _id: 'resource-1', school: 'school-1', unitKey: 'unit-1', class: 'class-1', subject: 'subject-1' },
        onDelete: (filter) => { deletedFilter = filter; }
    });

    const result = await service.removeResource({ req: buildReq(), unitKey: 'unit-1', resourceId: 'resource-1' });
    assert.equal(result.id, 'resource-1');
    assert.deepEqual(deletedFilter, { _id: 'resource-1', school: 'school-1' });
});
