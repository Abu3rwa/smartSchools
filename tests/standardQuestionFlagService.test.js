import test from 'node:test';
import assert from 'node:assert/strict';

import { createStandardQuestionFlagService } from '../services/curriculumLoop/standardQuestionFlagService.js';

const SCHOOL = '65f000000000000000000001';
const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const STANDARD = '65f000000000000000000004';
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
                _id: `flag-${docs.length + 1}`,
                restored: false,
                async save() { return this; },
                ...payload
            };
            docs.push(doc);
            return doc;
        },
        findOne(query) {
            const found = docs.find((doc) => (
                (query._id && String(doc._id) === String(query._id))
                || (!query._id
                    && String(doc.school) === String(query.school)
                    && String(doc.standard) === String(query.standard)
                    && String(doc.questionKey) === String(query.questionKey)
                    && doc.restored === false)
            )) || null;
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
    const service = createStandardQuestionFlagService({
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
            StandardQuestionFlag: store
        },
        assertAccess: async (payload) => { accessCalls.push(payload); },
        now: () => new Date('2026-12-01T10:00:00.000Z'),
        ...overrides
    });
    return { service, store, accessCalls };
};

const payload = {
    standardId: STANDARD,
    questionKey: 'q-14',
    questionText: 'Which sentence is correct?',
    reason: 'Two options are defensible'
};

test('createQuestionFlag stores who, when, and why for one question', async () => {
    const { service, store, accessCalls } = makeService();

    const result = await service.createQuestionFlag({ req, ...scope, ...payload });

    assert.equal(accessCalls[0].classId, CLASS);
    assert.equal(store.docs.length, 1);
    assert.equal(store.docs[0].school, SCHOOL);
    assert.equal(store.docs[0].questionKey, 'q-14');
    assert.equal(store.docs[0].reason, payload.reason);
    assert.equal(store.docs[0].flaggedByName, 'Nadia Saleh');
    assert.equal(store.docs[0].flaggedAt.toISOString(), '2026-12-01T10:00:00.000Z');
    assert.equal(result.standardId, STANDARD);
    assert.equal(result.questionKey, 'q-14');
    assert.equal(result.questionText, payload.questionText);
    assert.equal(result.reason, payload.reason);
    assert.equal(result.flaggedByName, 'Nadia Saleh');
});

test('a second active flag for the same question is rejected', async () => {
    let created = false;
    const { service } = makeService({
        models: {
            Standard: { findOne: () => ({ select: () => ({ lean: async () => ({ _id: STANDARD }) }) }) },
            StandardQuestionFlag: {
                findOne: () => ({ lean: async () => ({ _id: 'existing', restored: false }) }),
                create: async () => { created = true; return {}; }
            }
        }
    });

    await assert.rejects(
        () => service.createQuestionFlag({ req, ...scope, ...payload }),
        (error) => error.statusCode === 409 && error.code === 'QUESTION_FLAG_EXISTS'
    );
    assert.equal(created, false);
});

test('a standard outside the subject is rejected and an academic year is required', async () => {
    const { service, store } = makeService();

    await assert.rejects(
        () => service.createQuestionFlag({ req, ...scope, subjectId: OTHER_SUBJECT, ...payload }),
        (error) => error.statusCode === 404 && error.code === 'STANDARD_NOT_FOUND'
    );

    await assert.rejects(
        () => service.createQuestionFlag({
            req,
            classId: CLASS,
            subjectId: SUBJECT,
            ...payload
        }),
        (error) => error.statusCode === 400 && error.code === 'QUESTION_FLAG_SCOPE_REQUIRED'
    );

    await assert.rejects(
        () => service.createQuestionFlag({ req, ...scope, ...payload, questionKey: '   ' }),
        (error) => error.statusCode === 400 && error.code === 'QUESTION_FLAG_QUESTION_REQUIRED'
    );
    assert.equal(store.docs.length, 0);
});

test('restore marks the flag and is safe to call twice', async () => {
    const { service, store, accessCalls } = makeService();
    const created = await service.createQuestionFlag({ req, ...scope, ...payload });

    const restored = await service.restoreQuestionFlag({ req, id: created.id });
    assert.equal(store.docs[0].restored, true);
    assert.equal(store.docs[0].restoredBy, req.user._id);
    assert.equal(restored.restoredAt.toISOString(), '2026-12-01T10:00:00.000Z');
    assert.equal(accessCalls.at(-1).classId, CLASS);
    assert.equal(accessCalls.at(-1).subjectId, SUBJECT);

    const again = await service.restoreQuestionFlag({ req, id: created.id });
    assert.equal(again.restoredAt.toISOString(), '2026-12-01T10:00:00.000Z');
});

test('restoring an unknown flag is a 404, not a silent success', async () => {
    const { service } = makeService();

    await assert.rejects(
        () => service.restoreQuestionFlag({ req, id: 'missing' }),
        (error) => error.statusCode === 404 && error.code === 'QUESTION_FLAG_NOT_FOUND'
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
            StandardQuestionFlag: {
                findOne: () => { duplicateChecked = true; return { lean: async () => null }; },
                create: async () => { throw new Error('should not run'); }
            }
        }
    });

    await assert.rejects(
        () => service.createQuestionFlag({ req, ...scope, ...payload }),
        (error) => error.statusCode === 403
    );
    assert.equal(duplicateChecked, false);
});
