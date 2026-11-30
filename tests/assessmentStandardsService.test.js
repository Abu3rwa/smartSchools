import assert from 'node:assert/strict';
import test from 'node:test';

import { createAssessmentStandardsService } from '../services/curriculumLoop/assessmentStandardsService.js';

const buildReq = (role = 'admin') => ({
    schoolId: 'school-1',
    departmentId: null,
    user: { _id: 'user-1', role }
});

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        populate: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const groupRow = (overrides = {}) => ({
    title: 'Fractions quiz',
    category: 'quiz',
    gradeType: 'quiz',
    date: '2026-11-10T00:00:00.000Z',
    maxMarks: 20,
    academicYear: '2026-2027',
    ...overrides
});

const standardDocs = (overrides = {}) => ([
    { _id: 'std-1', code: '5.NF.A.1', name: 'Add fractions', gradeLevel: 5, subject: 'subject-1', isActive: true, ...overrides }
]);

const buildModels = ({
    group = groupRow(),
    roster = [],
    standards = standardDocs(),
    map = null,
    savedMap = null,
    scoreDocs = [],
    scoreCount = 0,
    classDoc = { grade: 5 },
    onMapSave = null,
    onScoreUpsert = null,
    onScoreUpdate = null
} = {}) => {
    const gradeWrites = [];
    const recordGradeWrite = (name) => (...args) => {
        gradeWrites.push({ name, args });
        throw new Error(`Grade.${name} must not be called`);
    };

    return {
        gradeWrites,
        models: {
            Grade: {
                findOne: () => chain(group),
                find: () => chain(roster),
                create: recordGradeWrite('create'),
                updateOne: recordGradeWrite('updateOne'),
                updateMany: recordGradeWrite('updateMany'),
                findOneAndUpdate: recordGradeWrite('findOneAndUpdate'),
                deleteOne: recordGradeWrite('deleteOne'),
                insertMany: recordGradeWrite('insertMany')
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
            AssessmentStandardMap: {
                findOne: () => chain(map),
                findOneAndUpdate: (filter, update) => {
                    if (onMapSave) onMapSave({ filter, update });
                    return chain(savedMap);
                }
            },
            AssessmentStandardScore: {
                countDocuments: async () => scoreCount,
                find: () => chain(scoreDocs),
                findOneAndUpdate: async (filter, update) => {
                    if (onScoreUpsert) onScoreUpsert({ filter, update });
                    return { _id: `score-${filter.student}` };
                },
                updateOne: async (filter, update) => {
                    if (onScoreUpdate) onScoreUpdate({ filter, update });
                    return { modifiedCount: 1 };
                },
                deleteOne: async () => ({ deletedCount: 1 })
            }
        }
    };
};

const buildService = (overrides = {}) => createAssessmentStandardsService({
    resolveTeacher: async () => ({ _id: 'teacher-1' }),
    canTeach: async () => true,
    ...overrides
});

const tagPayload = (overrides = {}) => ({
    req: buildReq(),
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    assessmentGroupId: 'grp-1',
    standards: [{ standardId: 'std-1', maxPoints: 10 }],
    ...overrides
});

const expectError = async (promise, statusCode, code) => {
    await assert.rejects(promise, (error) => {
        assert.equal(error.statusCode, statusCode);
        if (code) assert.equal(error.code, code);
        return true;
    });
};

test('a group missing from the gradebook is not found', async () => {
    const service = buildService({ models: buildModels({ group: null }).models });
    await expectError(service.getTags(tagPayload()), 404, 'GROUP_NOT_FOUND');
});

test('tagging more than ten standards is rejected', async () => {
    const service = buildService({ models: buildModels().models });
    const standards = Array.from({ length: 11 }, (_, index) => ({ standardId: `std-${index + 1}`, maxPoints: 1 }));
    await expectError(service.setTags(tagPayload({ standards })), 400, 'TAG_COUNT_INVALID');
});

test('the same standard cannot be tagged twice', async () => {
    const service = buildService({ models: buildModels().models });
    await expectError(
        service.setTags(tagPayload({
            standards: [{ standardId: 'std-1', maxPoints: 5 }, { standardId: 'std-1', maxPoints: 5 }]
        })),
        400,
        'TAG_DUPLICATE_STANDARD'
    );
});

test('mixing blank and set points is rejected', async () => {
    const standards = standardDocs().concat([
        { _id: 'std-2', code: '5.NF.A.2', name: 'Subtract fractions', gradeLevel: 5, subject: 'subject-1', isActive: true }
    ]);
    const service = buildService({ models: buildModels({ standards }).models });
    await expectError(
        service.setTags(tagPayload({
            standards: [{ standardId: 'std-1', maxPoints: 5 }, { standardId: 'std-2', maxPoints: null }]
        })),
        400,
        'TAG_POINTS_MIXED'
    );
});

test('standard points may not exceed the assessment maximum', async () => {
    const standards = standardDocs().concat([
        { _id: 'std-2', code: '5.NF.A.2', name: 'Subtract fractions', gradeLevel: 5, subject: 'subject-1', isActive: true }
    ]);
    const service = buildService({ models: buildModels({ standards }).models });
    await expectError(
        service.setTags(tagPayload({
            standards: [{ standardId: 'std-1', maxPoints: 15 }, { standardId: 'std-2', maxPoints: 10 }]
        })),
        400,
        'TAG_POINTS_OVER_MAX'
    );
});

test('a standard from another subject is rejected', async () => {
    const standards = standardDocs({ subject: 'subject-2' });
    const service = buildService({ models: buildModels({ standards }).models });
    await expectError(service.setTags(tagPayload()), 400, 'TAG_STANDARD_SUBJECT_MISMATCH');
});

test('an archived standard is rejected', async () => {
    const standards = standardDocs({ isActive: false });
    const service = buildService({ models: buildModels({ standards }).models });
    await expectError(service.setTags(tagPayload()), 400, 'TAG_STANDARD_INACTIVE');
});

test('a standard that is missing from the school is rejected', async () => {
    const service = buildService({ models: buildModels({ standards: [] }).models });
    await expectError(service.setTags(tagPayload()), 400, 'TAG_STANDARD_NOT_FOUND');
});

test('a successful tag stores the map and warns when a standard sits outside the grade', async () => {
    let savedUpdate = null;
    const { models } = buildModels({
        classDoc: { grade: 4 },
        standards: standardDocs({ gradeLevel: 5 }),
        savedMap: { standards: [{ standard: 'std-1', maxPoints: 10 }] },
        onMapSave: ({ update }) => { savedUpdate = update; }
    });
    const service = buildService({ models });

    const result = await service.setTags(tagPayload());

    assert.equal(savedUpdate.$set.standards[0].standard, 'std-1');
    assert.equal(savedUpdate.$set.standards[0].maxPoints, 10);
    assert.equal(result.standards[0].code, '5.NF.A.1');
    assert.equal(result.pointsConfigured, true);
    assert.deepEqual(result.warnings, [{ code: 'STANDARD_OUTSIDE_GRADE', standardIds: ['std-1'] }]);
    assert.equal(result.removedScoreEntries, 0);
});

test('removing a scored tag prunes its stored points', async () => {
    let scoreUpdate = null;
    const { models, gradeWrites } = buildModels({
        map: { standards: [{ standard: 'std-1', maxPoints: 5 }, { standard: 'std-2', maxPoints: 5 }] },
        savedMap: { standards: [{ standard: 'std-1', maxPoints: 5 }] },
        scoreDocs: [{ _id: 'score-s1', scores: [{ standard: 'std-1', points: 3 }, { standard: 'std-2', points: 4 }] }],
        onScoreUpdate: (payload) => { scoreUpdate = payload; }
    });
    const service = buildService({ models });

    const result = await service.setTags(tagPayload({
        standards: [{ standardId: 'std-1', maxPoints: 5 }]
    }));

    assert.equal(result.removedScoreEntries, 1);
    assert.equal(scoreUpdate.update.$set.scores.length, 1);
    assert.equal(String(scoreUpdate.update.$set.scores[0].standard), 'std-1');
    assert.equal(gradeWrites.length, 0);
});

test('scores cannot be read before standards are tagged', async () => {
    const service = buildService({ models: buildModels({ map: null }).models });
    await expectError(service.getScores(tagPayload()), 404, 'TAGS_REQUIRED');
});

test('scores cannot be read until every tag has points', async () => {
    const { models } = buildModels({ map: { standards: [{ standard: 'std-1', maxPoints: null }] } });
    const service = buildService({ models });
    await expectError(service.getScores(tagPayload()), 400, 'STANDARD_POINTS_NOT_CONFIGURED');
});

test('reading scores returns the roster and the standard columns', async () => {
    const { models } = buildModels({
        map: { standards: [{ standard: 'std-1', maxPoints: 10 }] },
        roster: [{ student: { _id: 'stu-1', firstName: 'Mona', lastName: 'Ali' }, marks: 8, maxMarks: 20 }],
        scoreDocs: [{ student: 'stu-1', scores: [{ standard: 'std-1', points: 7 }] }],
        scoreCount: 1
    });
    const service = buildService({ models });

    const result = await service.getScores(tagPayload());

    assert.equal(result.students[0].name, 'Mona Ali');
    assert.equal(result.students[0].marks, 8);
    assert.equal(result.standards[0].code, '5.NF.A.1');
    assert.equal(result.scores[0].scores[0].points, 7);
    assert.equal(result.hasScores, true);
});

test('a student outside the assessment cannot be scored', async () => {
    const { models } = buildModels({
        map: { standards: [{ standard: 'std-1', maxPoints: 10 }] },
        roster: [{ student: 'stu-1' }]
    });
    const service = buildService({ models });
    await expectError(
        service.setScores(tagPayload({
            entries: [{ studentId: 'stu-9', scores: [{ standardId: 'std-1', points: 5 }] }]
        })),
        400,
        'SCORE_STUDENT_NOT_IN_GROUP'
    );
});

test('a score for an untagged standard is rejected', async () => {
    const { models } = buildModels({
        map: { standards: [{ standard: 'std-1', maxPoints: 10 }] },
        roster: [{ student: 'stu-1' }]
    });
    const service = buildService({ models });
    await expectError(
        service.setScores(tagPayload({
            entries: [{ studentId: 'stu-1', scores: [{ standardId: 'std-2', points: 5 }] }]
        })),
        400,
        'SCORE_STANDARD_NOT_TAGGED'
    );
});

test('a score above the standard points is rejected', async () => {
    const { models } = buildModels({
        map: { standards: [{ standard: 'std-1', maxPoints: 10 }] },
        roster: [{ student: 'stu-1' }]
    });
    const service = buildService({ models });
    await expectError(
        service.setScores(tagPayload({
            entries: [{ studentId: 'stu-1', scores: [{ standardId: 'std-1', points: 11 }] }]
        })),
        400,
        'SCORE_OUT_OF_RANGE'
    );
});

test('scores are stored without writing to the gradebook', async () => {
    const upserts = [];
    const { models, gradeWrites } = buildModels({
        map: { standards: [{ standard: 'std-1', maxPoints: 10 }] },
        roster: [{ student: 'stu-1' }],
        onScoreUpsert: (payload) => { upserts.push(payload); }
    });
    const service = buildService({ models });

    const result = await service.setScores(tagPayload({
        entries: [{ studentId: 'stu-1', scores: [{ standardId: 'std-1', points: 7 }] }]
    }));

    assert.equal(result.updatedStudents, 1);
    assert.equal(upserts.length, 1);
    assert.equal(upserts[0].filter.student, 'stu-1');
    assert.equal(upserts[0].update.$set.academicYear, '2026-2027');
    assert.equal(gradeWrites.length, 0);
});

test('a teacher outside the class and subject is refused', async () => {
    const { models } = buildModels();
    const service = buildService({
        models,
        resolveTeacher: async () => ({ _id: 'teacher-2' }),
        canTeach: async () => false
    });
    await expectError(service.getTags(tagPayload({ req: buildReq('teacher') })), 403);
});
