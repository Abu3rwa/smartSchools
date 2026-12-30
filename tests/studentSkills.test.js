import assert from 'node:assert/strict';
import test from 'node:test';

import { createStudentSkillsService, isFormShown, isTestShown } from '../services/studentSkillsService.js';
import { resolveTeachingStatusSettings } from '../utils/teachingStatusSettings.js';

const id = (tail) => `507f1f77bcf86cd7994390${tail}`;
const SCHOOL = id('01');
const CLASS = id('02');
const ENGLISH = id('03');
const MATH = id('04');
const STUDENT = id('05');
const NOW = new Date('2026-12-25T09:00:00.000Z');
const YEAR = '2026-2027';

const query = (rows) => {
    const wrapper = { select: () => wrapper, lean: async () => rows };
    return wrapper;
};

const standards = [
    { _id: id('11'), code: 'L.5.1a', name: 'L.5.1a Explain conjunctions' },
    { _id: id('12'), code: 'L.5.1c', name: 'Verb tense' },
    { _id: id('13'), code: 'L.5.2a', name: 'Commas' }
];

const row = (standardId, sourceType, sourceId, percent, day, extra = {}) => ({
    studentId: STUDENT, standardId, sourceType, sourceId, percent, scale4: null, purpose: 'summative',
    date: new Date(`2026-11-${day}T08:00:00.000Z`), occasionDate: `2026-11-${day}`, ...extra
});

const build = ({ rows = [], assignments = [], entries = [], sessions = [], overrides = [], policy = {}, period = null, forms = {}, teachingStatus = {}, practice = new Map() } = {}) => {
    const calls = { evidence: [], filters: [] };
    const find = (rowsFound) => ({
        find: (filter) => {
            calls.filters.push(filter);
            return query(rowsFound);
        }
    });
    const service = createStudentSkillsService({
        models: {
            Class: { findOne: () => query({ subjects: [{ subject: ENGLISH }, { subject: MATH }, { subject: id('09') }] }) },
            Subject: find([{ _id: MATH, name: 'Math' }, { _id: ENGLISH, name: 'English' }]),
            Standard: { distinct: async () => [ENGLISH, MATH], ...find(standards) },
            StandardAssignment: { aggregate: async () => [{ _id: ENGLISH, count: 3 }], ...find(assignments) },
            StandardsGradebookEntry: find(entries),
            PracticeSession: find(sessions),
            StandardLevelOverride: find(overrides),
            Assignment: find(forms.assignments || []),
            GoogleFormSubmission: find(forms.submissions || []),
            GoogleFormGrading: find(forms.gradings || []),
            Grade: find(forms.grades || [])
        },
        evidenceLoader: async (scope) => {
            calls.evidence.push(scope);
            const includes = await scope.includesDate;
            return { rows: rows.filter((item) => !includes || includes(item.date)) };
        },
        policyLoader: async () => ({ levelCount: 4, meetsPercent: 80, developingPercent: 50, ...policy }),
        teachingStatusLoader: async () => ({ basic: { standardsPeriod: 'semester' }, ...teachingStatus }),
        skillpathLoader: async () => practice,
        periodLoader: async () => ({ includes: period }),
        passLoader: async () => new Map()
    });
    const run = (extra = {}) => service.getMySkills({
        schoolId: SCHOOL, student: { _id: STUDENT, currentClass: CLASS }, academicYear: YEAR, now: NOW, ...extra
    });
    const needs = () => service.getStandardsToPractise({
        schoolId: SCHOOL, studentId: STUDENT, classId: CLASS, subjectId: ENGLISH, academicYear: YEAR, now: NOW
    });
    return { run, needs, calls };
};

const testWork = (tail, visibility = 'immediate') => ({
    _id: id(tail), assessmentConfig: { resultsVisibility: visibility }, practiceConfig: { sessionType: 'assessment' }
});
const levelsOf = (data) => Object.fromEntries(data.skills.map(({ name, level }) => [name, level]));

test('levels follow the report rule, with names and never codes', async () => {
    const { run, calls } = build({
        rows: [
            row(id('11'), 'standards_test', id('21'), 90, '10'),
            row(id('12'), 'standards_test', id('22'), 60, '11'),
            row(id('13'), 'standards_practice', id('23'), 100, '12', { purpose: 'formative', teachingOnly: true })
        ],
        assignments: [testWork('21'), testWork('22')],
        entries: [{ assignment: id('21'), status: 'released' }, { assignment: id('22'), status: 'released' }]
    });
    const data = await run();
    assert.deepEqual(levelsOf(data), { 'Explain conjunctions': 3, 'Verb tense': 2 });
    assert.ok(!/L\.5/.test(JSON.stringify(data)));
    assert.deepEqual(data.subjects.map(({ name }) => name), ['English', 'Math']);
    assert.equal(data.subjectId, ENGLISH);
    assert.deepEqual(calls.evidence[0].studentIds, [STUDENT]);
    assert.equal(calls.evidence[0].unit.unitKey, '', 'the same view as the teacher\'s "All standards"');
    assert.equal(calls.evidence.length, 1, 'only one subject is read at a time');
});

test('a result the student may not see yet changes nothing', async () => {
    const { run } = build({
        rows: [
            row(id('11'), 'standards_test', id('21'), 90, '10'),
            row(id('11'), 'standards_test', id('22'), 10, '20'),
            row(id('12'), 'in_app_quiz', id('24'), 10, '20'),
            row(id('13'), 'in_app_quiz', id('25'), 10, '20')
        ],
        assignments: [testWork('21'), testWork('22', 'manual_release'), testWork('24'), testWork('25')],
        entries: [
            { assignment: id('21'), status: 'released' },
            { assignment: id('22'), status: 'submitted' },
            { assignment: id('24'), status: 'in_progress' },
            { assignment: id('25'), status: 'submitted', metadata: { pendingReviewCount: 1 } }
        ]
    });
    assert.deepEqual(levelsOf(await run()), { 'Explain conjunctions': 3 });
});

test('a level the teacher set is the level the student sees', async () => {
    const { run, calls } = build({
        rows: [row(id('12'), 'teacher_check', id('31'), 25, '10')],
        overrides: [{ standard: id('12'), level: 4 }]
    });
    assert.deepEqual(levelsOf(await run()), { 'Verb tense': 4 });
    const overrideFilter = calls.filters.find((filter) => filter.academicYear === YEAR && filter.student);
    assert.equal(overrideFilter.student, STUDENT);
});

test('the school\'s period and the chosen subject are followed', async () => {
    const { run, calls } = build({
        rows: [row(id('12'), 'teacher_check', id('31'), 100, '10')],
        period: (date) => date > new Date('2026-12-01')
    });
    assert.deepEqual((await run({ subjectId: MATH })).skills, []);
    assert.equal(calls.evidence[0].subjectId, MATH);
    assert.equal((await run({ subjectId: 'not-a-subject' })).subjectId, ENGLISH);
});

test('a student without a class gets an empty answer', async () => {
    const { run, calls } = build();
    assert.deepEqual(await run({ student: { _id: STUDENT } }), { subjects: [], subjectId: null, levelCount: 4, skills: [] });
    assert.equal(calls.evidence.length, 0);
});

test('a quiz with no test session counts only when it is finished', () => {
    const assignment = { practiceConfig: { sessionType: 'practice' } };
    assert.equal(isTestShown({ assignment, sessions: [{ status: 'active' }], now: NOW }), false);
    assert.equal(isTestShown({ assignment, sessions: [{ status: 'completed' }], now: NOW }), true);
    assert.equal(isTestShown({ assignment: testWork('21'), entries: [], sessions: [{ status: 'completed' }], now: NOW }), false);
});

const form = {
    assignment: { _id: id('41'), metadata: { googleForm: { questions: [
        { questionId: 'a', type: 'multiple_choice', points: 1 }, { questionId: 'b', type: 'short_answer', points: 2 }
    ] } } },
    submission: { assignment: id('41'), answers: [{ questionId: 'a', correct: true }, { questionId: 'b' }] },
    grade: { assignment: id('41') }
};
const grading = (status, approvedScore) => ({ assignment: id('41'), status, questions: [{ questionId: 'b', approvedScore }] });

test('a form counts only when every answer with points is marked', () => {
    assert.equal(isFormShown({ ...form, grading: grading('approved', 2) }), true);
    assert.equal(isFormShown({ ...form, grading: grading('suggested', null) }), false);
    assert.equal(isFormShown({ ...form, grading: grading('stale', 2) }), false);
    assert.equal(isFormShown({ ...form, grading: null }), false);
    assert.equal(isFormShown({ ...form, grade: null, grading: grading('approved', 2) }), false);
});

test('form work is matched to the student\'s own answers', async () => {
    const rows = [row(id('12'), 'google_form', id('41'), 90, '10')];
    const forms = (mark) => ({
        assignments: [form.assignment], submissions: [form.submission], gradings: [mark], grades: [form.grade]
    });
    assert.deepEqual(levelsOf(await build({ rows, forms: forms(grading('approved', 2)) }).run()), { 'Verb tense': 3 });
    assert.deepEqual(levelsOf(await build({ rows, forms: forms(grading('pending', null)) }).run()), {});
});

test('what to practise follows the current status, and never a hidden result', async () => {
    const work = {
        rows: [
            row(id('11'), 'standards_test', id('21'), 30, '10'),
            row(id('12'), 'standards_test', id('21'), 60, '10'),
            row(id('13'), 'standards_test', id('21'), 95, '10'),
            row(id('13'), 'standards_test', id('22'), 10, '20')
        ],
        assignments: [testWork('21'), testWork('22', 'manual_release')],
        entries: [{ assignment: id('21'), status: 'released' }, { assignment: id('22'), status: 'submitted' }]
    };
    assert.deepEqual(await build(work).needs(), { notYet: [id('11')], almost: [id('12')], met: [id('13')] });
    assert.deepEqual(await build().needs(), { notYet: [], almost: [], met: [] });
});

test('with the new scoring, what to practise is what the teacher\'s grid shows', async () => {
    const questions = (right, total) => Array.from({ length: total }, (_, index) => ({ isCorrect: index < right, questionType: 'multiple_choice' }));
    const quiz = (standardId, right, total) => row(standardId, 'standards_test', id('21'), (right / total) * 100, '10', { questions: questions(right, total), scoredPoints: total });
    const rows = [quiz(id('11'), 6, 20), quiz(id('12'), 13, 20), quiz(id('13'), 0, 2)];
    const work = { rows, assignments: [testWork('21')], entries: [{ assignment: id('21'), status: 'released' }] };
    const settings = (value) => resolveTeachingStatusSettings({ useNewScoring: true, ...value });
    // Two questions are too few to call the third skill "Not yet".
    assert.deepEqual(await build({ ...work, teachingStatus: settings({}) }).needs(), { notYet: [id('11')], almost: [id('12')], met: [] });
    // Free practice moves it only when the school counts it.
    const answers = Array.from({ length: 20 }, () => ({ correct: true, date: new Date('2026-11-12'), questionType: 'multiple_choice' }));
    const practice = new Map([[`${STUDENT}:${id('12')}`, answers]]);
    assert.deepEqual((await build({ ...work, practice, teachingStatus: settings({}) }).needs()).almost, [id('12')]);
    const counted = settings({ basic: { sources: { skillpath: true } } });
    assert.deepEqual((await build({ ...work, practice, teachingStatus: counted }).needs()).almost, []);
});

test('only students can ask for their skill levels', async () => {
    const { readFile } = await import('node:fs/promises');
    const routes = await readFile(new URL('../routes/practiceRoutes.js', import.meta.url), 'utf8');
    assert.match(routes, /'\/my-skills', authorize\('student'\), getMySkillLevels/);
});
