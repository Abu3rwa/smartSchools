import test from 'node:test';
import assert from 'node:assert/strict';

import { createStandardLevelOverrideService } from '../services/curriculumLoop/standardLevelOverrideService.js';

const SCHOOL = '65f000000000000000000001';
const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const STANDARD = '65f000000000000000000004';
const STUDENT = '65f000000000000000000005';

const makeStore = () => {
    const rows = [];
    let deleteFilter = null;
    return {
        rows,
        get deleteFilter() { return deleteFilter; },
        async findOneAndUpdate(filter, update) {
            let doc = rows.find((row) => row.student === filter.student && row.standard === filter.standard);
            if (!doc) {
                doc = {
                    school: filter.school,
                    class: filter.class,
                    subject: filter.subject,
                    academicYear: filter.academicYear,
                    standard: filter.standard,
                    student: filter.student,
                    ...update.$setOnInsert
                };
                rows.push(doc);
            }
            Object.assign(doc, update.$set);
            return doc;
        },
        async deleteOne(filter) {
            deleteFilter = filter;
            return { deletedCount: 1 };
        },
        find() {
            return { lean: async () => rows };
        }
    };
};

const makeService = (overrides = {}) => {
    const store = makeStore();
    const service = createStandardLevelOverrideService({
        models: { StandardLevelOverride: store },
        assertAccess: async () => {},
        policyLoader: async () => ({ levelCount: 4 }),
        ...overrides
    });
    return { service, store };
};

const req = { schoolId: SCHOOL, user: { _id: '65f0000000000000000000aa' } };
const scope = { classId: CLASS, subjectId: SUBJECT, academicYear: '2026-2027', standardId: STANDARD, studentId: STUDENT };

test('setOverride stores a level with its reason and audit trail', async () => {
    const { service, store } = makeService();

    const result = await service.setOverride({ req, ...scope, level: 3, reason: 'Teacher judgement' });

    assert.equal(result.override.level, 3);
    assert.equal(result.override.reason, 'Teacher judgement');
    assert.equal(store.rows.length, 1);
    assert.equal(store.rows[0].createdBy, req.user._id);
    assert.equal(store.rows[0].updatedBy, req.user._id);
});

test('setOverride updates an existing override in place', async () => {
    const { service, store } = makeService();
    await service.setOverride({ req, ...scope, level: 2, reason: 'First pass' });
    await service.setOverride({ req, ...scope, level: 4, reason: 'Revisited' });

    assert.equal(store.rows.length, 1);
    assert.equal(store.rows[0].level, 4);
    assert.equal(store.rows[0].reason, 'Revisited');
});

test('a reason is required', async () => {
    const { service } = makeService();
    await assert.rejects(
        () => service.setOverride({ req, ...scope, level: 3, reason: '  ' }),
        (error) => error.statusCode === 400 && error.code === 'STANDARD_OVERRIDE_REASON_REQUIRED'
    );
});

test('the level must be inside the school scale', async () => {
    const { service } = makeService();
    await assert.rejects(
        () => service.setOverride({ req, ...scope, level: 5, reason: 'Too high' }),
        (error) => error.statusCode === 400 && error.code === 'STANDARD_OVERRIDE_INVALID_LEVEL'
    );
});

test('clearOverride deletes the matching override', async () => {
    const { service, store } = makeService();
    await service.setOverride({ req, ...scope, level: 3, reason: 'Teacher judgement' });

    const result = await service.clearOverride({ req, ...scope });

    assert.equal(result.removed, true);
    assert.equal(store.deleteFilter.standard, STANDARD);
    assert.equal(store.deleteFilter.student, STUDENT);
});

test('listOverrides serializes the stored rows', async () => {
    const { service } = makeService();
    await service.setOverride({ req, ...scope, level: 3, reason: 'Teacher judgement' });

    const { overrides } = await service.listOverrides({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027'
    });
    assert.equal(overrides.length, 1);
    assert.equal(overrides[0].level, 3);
    assert.equal(overrides[0].standardId, STANDARD);
});
