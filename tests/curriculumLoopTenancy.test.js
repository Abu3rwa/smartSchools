import assert from 'node:assert/strict';
import test from 'node:test';

import { createFormQuestionTagsService } from '../services/curriculumLoop/formQuestionTagsService.js';
import { createMisconceptionSummaryService } from '../services/curriculumLoop/misconceptionSummaryService.js';
import { createUnitResultsService } from '../services/curriculumLoop/unitResultsService.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const request = (schoolId = 'school-a') => ({
    schoolId,
    departmentId: null,
    user: { _id: 'admin-1', role: 'admin' }
});

// --- Form question tags -----------------------------------------------------

const formAssignment = {
    _id: 'form-1',
    school: 'school-a',
    title: 'Quiz',
    metadata: {
        googleForm: {
            questions: [{ questionId: 'q1', title: 'Past tense', type: 'multiple_choice', points: 1 }]
        }
    }
};

const standards = [
    { _id: 'std-a', school: 'school-a', code: 'L.5.1', name: 'Past tense', gradeLevel: 5, subject: 'subject-1', isActive: true },
    { _id: 'std-b', school: 'school-b', code: 'L.5.1', name: 'Past tense', gradeLevel: 5, subject: 'subject-1', isActive: true }
];

const filterBySchool = (rows) => (filter = {}) => chain(
    rows.filter((row) => !filter.school || String(row.school) === String(filter.school))
);

const buildFormTagsService = () => {
    const calls = { upserts: [], deletes: [] };
    const service = createFormQuestionTagsService({
        models: {
            Assignment: { findOne: () => chain(formAssignment) },
            Class: { findOne: () => chain({ grade: 5 }) },
            Standard: { find: filterBySchool(standards) },
            GoogleFormQuestionStandard: {
                find: () => chain([]),
                deleteMany: async (filter) => {
                    calls.deletes.push(filter);
                    return { deletedCount: 0 };
                },
                findOneAndUpdate: async (filter, update) => {
                    calls.upserts.push({ filter, update });
                    return { _id: 'tag-1' };
                }
            }
        },
        resolveTeacher: async () => ({ _id: 'teacher-1' }),
        canTeach: async () => true
    });
    return { service, calls };
};

const tagPayload = (standardId) => ({
    req: request(),
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    assignmentId: 'form-1',
    tags: [{ questionId: 'q1', standardId }]
});

test('a question cannot be tagged with another school\'s standard', async () => {
    const { service, calls } = buildFormTagsService();

    await assert.rejects(
        service.setTags(tagPayload('std-b')),
        (error) => error.code === 'TAG_STANDARD_NOT_FOUND'
    );
    assert.equal(calls.upserts.length, 0, 'nothing is stored for a foreign standard');
});

test('form tag writes stay inside the requesting school', async () => {
    const { service, calls } = buildFormTagsService();

    await service.setTags(tagPayload('std-a'));

    assert.equal(calls.upserts.length, 1);
    assert.equal(calls.upserts[0].filter.school, 'school-a');
    assert.equal(calls.upserts[0].filter.assignment, 'form-1');
});

// --- AI misconception cache -------------------------------------------------

const attempt = () => ({
    questionText: 'Choose the past tense of go.',
    correctAnswer: 'went',
    options: [
        { label: 'A', text: 'went' },
        { label: 'B', text: 'goed' }
    ],
    studentAnswer: 'B',
    isCorrect: false
});

const buildMisconceptionService = () => {
    let aiCalls = 0;
    const service = createMisconceptionSummaryService({
        models: {
            StandardAssignment: { find: () => chain([{ _id: 'assign-1', practiceConfig: { sessionType: 'assessment' } }]) },
            Standard: { findOne: () => chain({ _id: 'std1', category: '' }) },
            PracticeAttempt: { find: () => chain([attempt(), attempt(), attempt()]) }
        },
        ai: async () => {
            aiCalls += 1;
            return { text: JSON.stringify({ summary: 'Summary', questions: [] }) };
        },
        loadUnit: async () => ({
            map: { academicYear: '2026-2027' },
            unit: { items: [{ standards: [{ standardId: 'std1', code: 'L.5.1', title: 'Past tense' }] }] }
        }),
        assertAccess: async () => {},
        cache: new Map()
    });
    return { service, aiCallCount: () => aiCalls };
};

const summaryScope = (schoolId) => {
    const base = request(schoolId);
    const user = { ...base.user, uiPreferences: { academicExcellenceAiExplain: true } };
    return {
        req: { ...base, user },
        classId: 'class-1',
        subjectId: 'subject-1',
        academicYear: '2026-2027',
        unitKey: 'unit-1',
        standardId: 'std1'
    };
};

test('identical evidence in two schools never shares one AI summary', async () => {
    const { service, aiCallCount } = buildMisconceptionService();

    await service.getSummary(summaryScope('school-a'));
    await service.getSummary(summaryScope('school-b'));
    assert.equal(aiCallCount(), 2);

    await service.getSummary(summaryScope('school-a'));
    assert.equal(aiCallCount(), 2, 'the repeat within a school still hits its own cache');
});

// --- Unit results -----------------------------------------------------------

const unit = {
    unitKey: 'unit-1',
    title: 'Fractions',
    items: [{
        startWeek: 1,
        endWeek: 2,
        standards: [{ standardId: 'std-1', code: '5.NF.1', title: 'Fractions' }]
    }]
};

test('the results grid reads standards and overrides for the requesting school only', async () => {
    const filters = { standards: null, overrides: null };
    const service = createUnitResultsService({
        teachingStatusLoader: async () => null,
        models: {
            Standard: {
                find: (filter) => {
                    filters.standards = filter;
                    return chain([{ _id: 'std-1', masteryThreshold: 80 }]);
                }
            }
        },
        loadUnit: async () => ({ map: { academicYear: '2026-2027' }, unit }),
        evidenceLoader: async () => ({
            students: [{ id: 'stu-1', name: 'Amy' }],
            rows: [],
            sources: []
        }),
        settingsLoader: async () => ({ wholeClassPercent: 50, individualMaxStudents: 3 }),
        policyLoader: async () => ({}),
        overrideLoader: async ({ schoolId }) => {
            filters.overrides = schoolId;
            return new Map();
        },
        flagsLoader: async () => new Map()
    });

    await service.getUnitResults({
        req: request('school-a'),
        classId: 'class-1',
        subjectId: 'subject-1',
        academicYear: '2026-2027',
        unitKey: 'unit-1'
    });

    assert.equal(filters.standards.school, 'school-a');
    assert.equal(filters.overrides, 'school-a');
});
