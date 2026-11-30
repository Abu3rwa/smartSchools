import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import { createGradebookAssessmentCatalog } from '../services/curriculumLoop/gradebookAssessmentCatalog.js';

const SCHOOL_ID = '64b000000000000000000001';
const CLASS_ID = '64b000000000000000000002';
const SUBJECT_ID = '64b000000000000000000003';

const buildReq = (role = 'admin') => ({
    schoolId: SCHOOL_ID,
    departmentId: null,
    academicYear: '2026-2027',
    user: { _id: 'user-1', role }
});

const query = (value) => ({
    select: () => query(value),
    lean: async () => value
});

const buildCatalog = ({ rows = [], mappings = [], canTeach = async () => true } = {}) => {
    let pipeline = null;
    let mappingQuery = null;
    const catalog = createGradebookAssessmentCatalog({
        GradeModel: {
            aggregate: async (stages) => {
                pipeline = stages;
                return rows;
            }
        },
        MappingModel: {
            find: (filter) => {
                mappingQuery = filter;
                return query(mappings);
            }
        },
        resolveTeacher: async () => ({ _id: 'teacher-1' }),
        canTeach
    });

    return {
        catalog,
        getPipeline: () => pipeline,
        getMappingQuery: () => mappingQuery
    };
};

test('the catalog groups grade rows by assessment group and flags tagged quizzes', async () => {
    const date = new Date('2026-10-03T00:00:00.000Z');
    const { catalog } = buildCatalog({
        rows: [
            {
                assessmentGroupId: 'grp-1',
                title: 'Fractions quiz',
                category: 'quiz',
                gradeType: 'quiz',
                date,
                maxMarks: 10,
                studentCount: 24
            },
            {
                assessmentGroupId: 'grp-2',
                title: '',
                category: 'classwork',
                gradeType: 'classwork',
                date: null,
                maxMarks: 5,
                studentCount: 20
            }
        ],
        mappings: [{ assessmentGroupId: 'grp-1', standards: [{ standard: 'std-1', maxPoints: null }] }]
    });

    const result = await catalog.listAssessments({
        req: buildReq(),
        classId: CLASS_ID,
        subjectId: SUBJECT_ID,
        academicYear: '2026-2027'
    });

    assert.equal(result.assessments.length, 2);
    assert.equal(result.assessments[0].assessmentGroupId, 'grp-1');
    assert.equal(result.assessments[0].title, 'Fractions quiz');
    assert.equal(result.assessments[0].studentCount, 24);
    assert.equal(result.assessments[0].hasStandards, true);
    // Untitled quizzes fall back to the category for display.
    assert.equal(result.assessments[1].title, 'classwork');
    assert.equal(result.assessments[1].hasStandards, false);
});

test('the aggregation only reads named groups of this class, subject and year', async () => {
    const { catalog, getPipeline, getMappingQuery } = buildCatalog({ rows: [] });

    await catalog.listAssessments({
        req: buildReq(),
        classId: CLASS_ID,
        subjectId: SUBJECT_ID,
        academicYear: '2026-2027'
    });

    const match = getPipeline()[0].$match;
    assert.equal(match.academicYear, '2026-2027');
    assert.ok(match.class instanceof mongoose.Types.ObjectId);
    assert.ok(match.subject instanceof mongoose.Types.ObjectId);
    assert.ok(match.school instanceof mongoose.Types.ObjectId);
    assert.deepEqual(match.assessmentGroupId, { $nin: [null, ''] });
    assert.equal(getMappingQuery(), null, 'no mapping lookup is needed when nothing is grouped');
});

test('the catalog falls back to the request academic year', async () => {
    const { catalog, getPipeline } = buildCatalog({ rows: [] });
    await catalog.listAssessments({ req: buildReq(), classId: CLASS_ID, subjectId: SUBJECT_ID });
    assert.equal(getPipeline()[0].$match.academicYear, '2026-2027');
});

test('a teacher outside the class and subject cannot read the catalog', async () => {
    const { catalog, getPipeline } = buildCatalog({ canTeach: async () => false });

    await assert.rejects(
        catalog.listAssessments({
            req: buildReq('teacher'),
            classId: CLASS_ID,
            subjectId: SUBJECT_ID,
            academicYear: '2026-2027'
        }),
        (error) => error.statusCode === 403
    );
    assert.equal(getPipeline(), null, 'the aggregation must not run for a refused teacher');
});
