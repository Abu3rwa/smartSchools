import assert from 'node:assert/strict';
import test from 'node:test';

import { createGradebookEvidenceSource } from '../services/curriculumLoop/evidence/gradebookEvidenceSource.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const buildModels = ({ maps = [], grades = [], scores = [] } = {}) => {
    const queries = {};
    return {
        queries,
        models: {
            AssessmentStandardMap: {
                find: (query) => {
                    queries.maps = query;
                    return chain(maps);
                }
            },
            Grade: {
                find: (query) => {
                    queries.grades = query;
                    return chain(grades);
                }
            },
            AssessmentStandardScore: {
                find: (query) => {
                    queries.scores = query;
                    return chain(scores);
                }
            }
        }
    };
};

const scope = {
    schoolId: 'school-1',
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    standardIds: ['std-1', 'std-2'],
    studentIds: ['stu-1', 'stu-2'],
    evidence: { gradebookMarks: true }
};

const grade = (overrides = {}) => ({
    assessmentGroupId: 'g-1',
    student: 'stu-1',
    date: '2026-11-10T00:00:00.000Z',
    marks: 6,
    maxMarks: 10,
    title: 'Fractions quiz',
    ...overrides
});

test('a single tagged standard uses the whole score as a standard_section row', async () => {
    const { models } = buildModels({
        maps: [{ assessmentGroupId: 'g-1', standards: [{ standard: 'std-1', maxPoints: null }] }],
        grades: [grade()]
    });
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].standardId, 'std-1');
    assert.equal(result.rows[0].percent, 60);
    assert.equal(result.rows[0].earned, 6);
    assert.equal(result.rows[0].possible, 10);
    assert.equal(result.rows[0].precision, 'standard_section');
    assert.equal(result.rows[0].sourceId, 'g-1');
    assert.equal(result.rows[0].purpose, 'unclassified');
    assert.equal(result.rows[0].scoredPoints, 1);
    assert.equal(result.sources.length, 1);
});

test('a test/exam grade type makes the row summative', async () => {
    const { models } = buildModels({
        maps: [{ assessmentGroupId: 'g-3', standards: [{ standard: 'std-1', maxPoints: null }] }],
        grades: [grade({ assessmentGroupId: 'g-3', gradeType: 'monthly_test' })]
    });
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows[0].purpose, 'summative');
});

test('per-standard points produce standard_section rows and skip students without points', async () => {
    const { models } = buildModels({
        maps: [{ assessmentGroupId: 'g-2', standards: [
            { standard: 'std-1', maxPoints: 5 },
            { standard: 'std-2', maxPoints: 5 }
        ] }],
        grades: [
            grade({ assessmentGroupId: 'g-2', student: 'stu-1', marks: 7 }),
            grade({ assessmentGroupId: 'g-2', student: 'stu-2', marks: 3 })
        ],
        scores: [
            { assessmentGroupId: 'g-2', student: 'stu-1', scores: [
                { standard: 'std-1', points: 4 },
                { standard: 'std-2', points: 3 }
            ] }
        ]
    });
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect(scope);

    const stu1 = result.rows.filter((row) => row.studentId === 'stu-1');
    assert.equal(stu1.length, 2);
    const byStandard = new Map(stu1.map((row) => [row.standardId, row]));
    assert.equal(byStandard.get('std-1').percent, 80);
    assert.equal(byStandard.get('std-1').precision, 'standard_section');
    assert.equal(byStandard.get('std-2').percent, 60);

    // stu-2 has a Grade row but no per-standard points: never fabricate them.
    assert.equal(result.rows.filter((row) => row.studentId === 'stu-2').length, 0);
});

test('several standards without points share the whole-assessment percent', async () => {
    const { models } = buildModels({
        maps: [{ assessmentGroupId: 'g-3', standards: [
            { standard: 'std-1', maxPoints: null },
            { standard: 'std-2', maxPoints: null }
        ] }],
        grades: [grade({ assessmentGroupId: 'g-3', marks: 8 })]
    });
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 2);
    for (const row of result.rows) {
        assert.equal(row.percent, 80);
        assert.equal(row.precision, 'whole_assessment');
    }
});

test('only the standards in the unit are emitted from a quiz tagged with more', async () => {
    const { models } = buildModels({
        maps: [{ assessmentGroupId: 'g-4', standards: [
            { standard: 'std-1', maxPoints: null },
            { standard: 'std-9', maxPoints: null }
        ] }],
        grades: [grade({ assessmentGroupId: 'g-4', marks: 8 })]
    });
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].standardId, 'std-1');
    assert.equal(result.rows[0].precision, 'whole_assessment');
});

test('untagged quizzes, non-numeric marks and deleted grade rows are ignored', async () => {
    const { models } = buildModels({
        maps: [{ assessmentGroupId: 'g-5', standards: [{ standard: 'std-1', maxPoints: null }] }],
        grades: [
            grade({ assessmentGroupId: 'g-5', student: 'stu-1', marks: 'absent' }),
            grade({ assessmentGroupId: 'g-5', student: 'stu-2', marks: 5, maxMarks: 0 })
        ]
    });
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
});

test('the latest grade row wins when a student has more than one', async () => {
    const { models } = buildModels({
        maps: [{ assessmentGroupId: 'g-6', standards: [{ standard: 'std-1', maxPoints: null }] }],
        grades: [
            grade({ assessmentGroupId: 'g-6', marks: 4, date: '2026-11-09T00:00:00.000Z' }),
            grade({ assessmentGroupId: 'g-6', marks: 9, date: '2026-11-11T00:00:00.000Z' })
        ]
    });
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].percent, 90);
});

test('no tagged quiz for the unit returns nothing', async () => {
    const { models } = buildModels({ maps: [] });
    const source = createGradebookEvidenceSource({ models });

    assert.deepEqual(await source.collect(scope), { rows: [], sources: [] });
});

test('gradebook marks are off by default and read nothing', async () => {
    const { queries, models } = buildModels();
    const source = createGradebookEvidenceSource({ models });

    const result = await source.collect({ ...scope, evidence: null });

    assert.deepEqual(result, { rows: [], sources: [] });
    assert.equal(queries.maps, undefined);
});
