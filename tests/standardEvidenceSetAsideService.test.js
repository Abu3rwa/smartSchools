import test from 'node:test';
import assert from 'node:assert/strict';

import { createStandardEvidenceSetAsideService } from '../services/curriculumLoop/standardEvidenceSetAsideService.js';

const SCHOOL = '65f000000000000000000001';
const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const STANDARD = '65f000000000000000000004';
const STUDENT = '65f000000000000000000005';
const OTHER_SUBJECT = '65f000000000000000000006';

const req = {
    schoolId: SCHOOL,
    user: { _id: '65f0000000000000000000aa', firstName: 'Nadia', lastName: 'Saleh' }
};

const scope = {
    classId: CLASS,
    subjectId: SUBJECT,
    academicYear: '2026-2027'
};

const makeStore = () => {
    const docs = [];
    return {
        docs,
        async create(payload) {
            const doc = {
                _id: `setaside-${docs.length + 1}`,
                restored: false,
                async save() { return this; },
                ...payload
            };
            docs.push(doc);
            return doc;
        },
        findOne(query) {
            const found = docs.find((doc) => String(doc._id) === String(query._id)) || null;
            return {
                lean: async () => found,
                then: (onFulfilled, onRejected) => Promise.resolve(found).then(onFulfilled, onRejected)
            };
        }
    };
};

const makeService = (overrides = {}) => {
    const store = makeStore();
    const accessCalls = [];
    const service = createStandardEvidenceSetAsideService({
        models: {
            Standard: {
                findOne: (query) => ({
                    select: () => ({
                        lean: async () => (
                            String(query.subject) === SUBJECT
                                ? { _id: STANDARD }
                                : null
                        )
                    })
                })
            },
            StandardEvidenceSetAside: store
        },
        loadRoster: async () => [{ _id: STUDENT, firstName: 'Amy' }],
        assertAccess: async (payload) => { accessCalls.push(payload); },
        now: () => new Date('2026-12-01T10:00:00.000Z'),
        ...overrides
    });
    return { service, store, accessCalls };
};

const payload = {
    sourceType: 'gradebook_assessment',
    sourceId: 'g-1',
    sourceTitle: 'Fractions quiz',
    evidenceDate: '2026-11-10T00:00:00.000Z',
    percent: 40,
    reason: 'Student was absent for this quiz'
};

test('createSetAside stores who, when, and why for one answer set', async () => {
    const { service, store, accessCalls } = makeService();

    const result = await service.createSetAside({
        req,
        ...scope,
        studentId: STUDENT,
        standardId: STANDARD,
        ...payload
    });

    assert.equal(accessCalls[0].classId, CLASS);
    assert.equal(store.docs.length, 1);
    assert.equal(store.docs[0].school, SCHOOL);
    assert.equal(store.docs[0].reason, payload.reason);
    assert.equal(store.docs[0].setAsideByName, 'Nadia Saleh');
    assert.equal(store.docs[0].setAsideAt.toISOString(), '2026-12-01T10:00:00.000Z');
    assert.equal(result.studentId, STUDENT);
    assert.equal(result.standardId, STANDARD);
    assert.equal(result.sourceType, 'gradebook_assessment');
    assert.equal(result.sourceId, 'g-1');
    assert.equal(result.reason, payload.reason);
    assert.equal(result.setAsideByName, 'Nadia Saleh');
});

test('a second active set-aside for the same answer set is rejected', async () => {
    let created = false;
    const { service } = makeService({
        models: {
            Standard: { findOne: () => ({ select: () => ({ lean: async () => ({ _id: STANDARD }) }) }) },
            StandardEvidenceSetAside: {
                findOne: () => ({ lean: async () => ({ _id: 'existing', restored: false }) }),
                create: async () => { created = true; return {}; }
            }
        }
    });

    await assert.rejects(
        () => service.createSetAside({
            req,
            ...scope,
            studentId: STUDENT,
            standardId: STANDARD,
            ...payload
        }),
        (error) => error.statusCode === 409 && error.code === 'SET_ASIDE_EXISTS'
    );
    assert.equal(created, false);
});

test('a student outside the class and a standard outside the subject are rejected', async () => {
    const { service } = makeService();

    await assert.rejects(
        () => service.createSetAside({
            req,
            ...scope,
            studentId: '65f000000000000000000099',
            standardId: STANDARD,
            ...payload
        }),
        (error) => error.statusCode === 404 && error.code === 'STUDENT_NOT_IN_CLASS'
    );

    await assert.rejects(
        () => service.createSetAside({
            req,
            ...scope,
            subjectId: OTHER_SUBJECT,
            studentId: STUDENT,
            standardId: STANDARD,
            ...payload
        }),
        (error) => error.statusCode === 404 && error.code === 'STANDARD_NOT_FOUND'
    );
});

test('an academic year is required before anything is written', async () => {
    const { service, store } = makeService();

    await assert.rejects(
        () => service.createSetAside({
            req,
            classId: CLASS,
            subjectId: SUBJECT,
            studentId: STUDENT,
            standardId: STANDARD,
            ...payload
        }),
        (error) => error.statusCode === 400 && error.code === 'SET_ASIDE_SCOPE_REQUIRED'
    );
    assert.equal(store.docs.length, 0);
});

test('restore marks the record and is safe to call twice', async () => {
    const { service, store, accessCalls } = makeService();
    const created = await service.createSetAside({
        req,
        ...scope,
        studentId: STUDENT,
        standardId: STANDARD,
        ...payload
    });

    const restored = await service.restoreSetAside({ req, id: created.id });
    assert.equal(store.docs[0].restored, true);
    assert.equal(store.docs[0].restoredBy, req.user._id);
    assert.equal(restored.restoredAt.toISOString(), '2026-12-01T10:00:00.000Z');
    // Authorization uses the record's own class and subject.
    assert.equal(accessCalls.at(-1).classId, CLASS);
    assert.equal(accessCalls.at(-1).subjectId, SUBJECT);

    const again = await service.restoreSetAside({ req, id: created.id });
    assert.equal(again.restoredAt.toISOString(), '2026-12-01T10:00:00.000Z');
});

test('restoring an unknown record is a 404, not a silent success', async () => {
    const { service } = makeService();

    await assert.rejects(
        () => service.restoreSetAside({ req, id: 'missing' }),
        (error) => error.statusCode === 404 && error.code === 'SET_ASIDE_NOT_FOUND'
    );
});

test('a denied access check stops the write before the duplicate lookup', async () => {
    let duplicateChecked = false;
    const { service } = makeService({
        assertAccess: async () => {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        },
        models: {
            Standard: { findOne: () => { throw new Error('should not run'); } },
            StandardEvidenceSetAside: {
                findOne: () => { duplicateChecked = true; return { lean: async () => null }; },
                create: async () => { throw new Error('should not run'); }
            }
        }
    });

    await assert.rejects(
        () => service.createSetAside({ req, ...scope, studentId: STUDENT, standardId: STANDARD, ...payload }),
        (error) => error.statusCode === 403
    );
    assert.equal(duplicateChecked, false);
});
