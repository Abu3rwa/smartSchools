import assert from 'node:assert/strict';
import test from 'node:test';

import { createFormQuestionTagsService } from '../services/curriculumLoop/formQuestionTagsService.js';

const buildReq = (role = 'admin') => ({
    schoolId: 'school-1',
    departmentId: null,
    user: { _id: 'user-1', role }
});

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const formAssignment = (overrides = {}) => ({
    _id: 'form-1',
    title: 'Fractions Form quiz',
    academicYear: '2026-2027',
    metadata: {
        googleForm: {
            questions: [
                { questionId: 'q1', title: 'Add fractions', type: 'multiple_choice', points: 2 },
                { questionId: 'q2', title: 'Subtract fractions', type: 'short_answer', points: 1 }
            ]
        }
    },
    ...overrides
});

const standardDocs = [
    { _id: 'std-1', code: '5.NF.A.1', name: 'Add fractions', gradeLevel: 5, subject: 'subject-1', isActive: true },
    { _id: 'std-2', code: '5.NF.A.2', name: 'Subtract fractions', gradeLevel: 5, subject: 'subject-1', isActive: true },
    { _id: 'std-3', code: '5.NF.A.3', name: 'Other subject', gradeLevel: 5, subject: 'subject-2', isActive: true },
    { _id: 'std-4', code: '5.NF.A.4', name: 'Archived', gradeLevel: 5, subject: 'subject-1', isActive: false }
];

const buildModels = ({
    assignment = formAssignment(),
    standards = standardDocs,
    stored = [],
    classDoc = { grade: 5 }
} = {}) => {
    const calls = { deleted: [], upserts: [] };
    return {
        calls,
        models: {
            Assignment: {
                findOne: (query) => {
                    calls.formQuery = query;
                    return chain(assignment);
                }
            },
            Class: {
                findById: () => chain(classDoc)
            },
            Standard: {
                find: (filter) => {
                    const ids = (filter?._id?.$in || []).map((id) => String(id));
                    return chain(standards.filter((doc) => ids.includes(String(doc._id))));
                }
            },
            GoogleFormQuestionStandard: {
                find: () => chain(stored),
                deleteMany: async (filter) => {
                    calls.deleted.push(filter);
                    return { deletedCount: 1 };
                },
                findOneAndUpdate: async (filter, update) => {
                    calls.upserts.push({ filter, update });
                    return { _id: 'tag-1' };
                }
            }
        }
    };
};

const buildService = (models, overrides = {}) => createFormQuestionTagsService({
    models,
    resolveTeacher: async () => ({ _id: 'teacher-1' }),
    canTeach: async () => true,
    ...overrides
});

const setPayload = (overrides = {}) => ({
    req: buildReq(),
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    assignmentId: 'form-1',
    tags: [
        { questionId: 'q1', standardId: 'std-1' },
        { questionId: 'q2', standardId: null }
    ],
    ...overrides
});

const expectError = async (promise, statusCode, code) => {
    await assert.rejects(promise, (error) => {
        assert.equal(error.statusCode, statusCode);
        if (code) assert.equal(error.code, code);
        return true;
    });
};

test('tagging stores one row per tagged question and clears untagged ones', async () => {
    const stored = [{ _id: 'old-1', questionId: 'q2', standard: 'std-2' }];
    const { calls, models } = buildModels({ stored });
    const service = buildService(models);

    const result = await service.setTags(setPayload());

    assert.equal(calls.formQuery.assignmentTypeKey, 'google_form');
    assert.equal(calls.formQuery.school, 'school-1');
    assert.equal(calls.formQuery.class, 'class-1');
    assert.deepEqual(calls.deleted, [{ _id: { $in: ['old-1'] }, school: 'school-1' }]);
    assert.equal(calls.upserts.length, 1);
    assert.equal(calls.upserts[0].filter.questionId, 'q1');
    assert.equal(calls.upserts[0].update.$set.standard, 'std-1');

    assert.deepEqual(result.questions.map((question) => question.standardId), ['std-1', null]);
    assert.deepEqual(result.standards.map((standard) => standard.standardId), ['std-1']);
    assert.deepEqual(result.warnings, []);
});

test('a question outside the form is rejected', async () => {
    const { models } = buildModels();
    const service = buildService(models);

    await expectError(
        service.setTags(setPayload({ tags: [{ questionId: 'q9', standardId: 'std-1' }] })),
        400,
        'FORM_TAG_QUESTION_UNKNOWN'
    );
});

test('a standard from another subject is rejected', async () => {
    const { models } = buildModels();
    const service = buildService(models);

    await expectError(
        service.setTags(setPayload({ tags: [{ questionId: 'q1', standardId: 'std-3' }] })),
        400,
        'TAG_STANDARD_SUBJECT_MISMATCH'
    );
});

test('an archived standard is rejected', async () => {
    const { models } = buildModels();
    const service = buildService(models);

    await expectError(
        service.setTags(setPayload({ tags: [{ questionId: 'q1', standardId: 'std-4' }] })),
        400,
        'TAG_STANDARD_INACTIVE'
    );
});

test('a standard missing from the school is rejected', async () => {
    const { models } = buildModels();
    const service = buildService(models);

    await expectError(
        service.setTags(setPayload({ tags: [{ questionId: 'q1', standardId: 'std-9' }] })),
        400,
        'TAG_STANDARD_NOT_FOUND'
    );
});

test('a form from another class is not found', async () => {
    const { models } = buildModels({ assignment: null });
    const service = buildService(models);

    await expectError(
        service.setTags(setPayload()),
        404,
        'FORM_NOT_FOUND'
    );
});

test('reading tags merges stored rows into the form questions', async () => {
    const stored = [{ questionId: 'q2', standard: 'std-2' }];
    const { models } = buildModels({ stored });
    const service = buildService(models);

    const result = await service.getTags({
        req: buildReq(),
        classId: 'class-1',
        subjectId: 'subject-1',
        academicYear: '2026-2027',
        assignmentId: 'form-1'
    });

    assert.equal(result.title, 'Fractions Form quiz');
    assert.deepEqual(result.questions.map((question) => [question.questionId, question.points]), [['q1', 2], ['q2', 1]]);
    assert.deepEqual(result.questions.map((question) => question.standardId), [null, 'std-2']);
    assert.deepEqual(result.standards.map((standard) => standard.standardId), ['std-2']);
});
