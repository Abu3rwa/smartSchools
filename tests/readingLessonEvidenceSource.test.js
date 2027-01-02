import assert from 'node:assert/strict';
import test from 'node:test';

import { createCollectUnitEvidence } from '../services/curriculumLoop/evidence/collectUnitEvidence.js';
import { createReadingLessonEvidenceSource } from '../services/curriculumLoop/evidence/readingLessonEvidenceSource.js';
import { evidenceSourceKey, scoreCell } from '../services/curriculumLoop/decisions/scoreCell.js';
import { reportedLevelFor } from '../services/curriculumLoop/decisions/standardLevelPolicy.js';
import { doneChanges } from '../services/curriculumLoop/decisions/supportOutcome.js';
import { buildReportPicture, publicReport } from '../services/curriculumLoop/reportPicture.js';
import { normalizeTeachingStatusSettings } from '../utils/teachingStatusSettings.js';

const matches = (doc, filter) => Object.entries(filter).every(([key, wanted]) => {
    const value = key.split('.').reduce((current, part) => (
        Array.isArray(current) ? current.map((item) => item[part]) : current?.[part]
    ), doc);
    const values = (Array.isArray(value) ? value : [value]).map(String);
    const allowed = (wanted?.$in || [wanted]).map(String);
    return values.some((item) => allowed.includes(item));
});

// A small store that really applies the filters, so a missing school or
// student filter shows up as a wrong result.
const store = (data, queries = []) => Object.fromEntries(Object.entries(data).map(([name, docs]) => [name, {
    find: (filter) => {
        queries.push({ name, filter });
        const chain = { select: () => chain, lean: async () => docs.filter((doc) => matches(doc, filter)) };
        return chain;
    }
}]));

const question = (id, standardCode, extra = {}) => ({
    _id: id, question: `${id}?`, type: 'multiple_choice', options: ['Red', 'Blue'], correctIndex: 0, order: 1, standardCode, ...extra
});

const world = (overrides = {}) => ({
    Standard: [
        { _id: 'std-1', school: 'school-1', code: 'RL.5.1' },
        { _id: 'std-2', school: 'school-1', code: 'RL.5.2' }
    ],
    ReadingAssignment: [{
        _id: 'a-1', school: 'school-1', academicYear: '2026-2027', text: 'text-1', students: ['stu-1', 'stu-2']
    }],
    SimplifiedText: [{
        _id: 'text-1',
        school: 'school-1',
        title: 'The Bird',
        comprehensionQuestions: [
            question('q-1', 'RL.5.1', { order: 1 }),
            question('q-2', 'RL.5.2', { order: 3, type: 'true_false', options: ['True', 'False'] }),
            question('q-3', 'RL.5.1', { order: 4 }),
            question('q-4', 'MATH.1', { order: 5 }),
            question('q-5', '', { order: 6 })
        ],
        criticalThinkingQuestions: [{ _id: 't-1', type: 'short_answer', order: 2, standardCode: 'RL.5.1' }]
    }],
    ReadingCompletion: [{
        school: 'school-1',
        student: 'stu-1',
        assignment: 'a-1',
        completedAt: '2026-11-10T09:00:00.000Z',
        correctCount: 4,
        totalCount: 5,
        responses: [
            { questionId: 'q-1', answer: '0' }, { questionId: 'q-2', answer: '0' }, { questionId: 'q-3', answer: '1' },
            { questionId: 'q-4', answer: '0' }, { questionId: 'q-5', answer: '0' }, { questionId: 't-1', answer: 'Because.' }
        ]
    }],
    ...overrides
});

const scope = {
    schoolId: 'school-1', classId: 'class-1', subjectId: 'subject-1', academicYear: '2026-2027',
    standardIds: ['std-1', 'std-2'], studentIds: ['stu-1', 'stu-2']
};

const collect = (data = world(), extra = {}, queries = []) => createReadingLessonEvidenceSource({
    models: store(data, queries)
}).collect({ ...scope, ...extra });

const withAssignment = (fields) => {
    const data = world();
    Object.assign(data.ReadingAssignment[0], fields);
    return data;
};

test('right and wrong answers make one row for each standard, teaching status only', async () => {
    const queries = [];
    const { rows, sources } = await collect(world(), {}, queries);

    assert.deepEqual(rows.map((row) => [row.standardId, row.earned, row.possible, row.scoredPoints, row.percent]), [
        ['std-1', 1, 2, 2, 50], ['std-2', 1, 1, 1, 100]
    ]);
    const [row] = rows;
    assert.equal(row.studentId, 'stu-1');
    assert.equal(row.sourceType, 'reading_lesson');
    assert.equal(row.sourceId, 'a-1');
    assert.equal(row.sourceTitle, 'The Bird');
    assert.equal(row.date.toISOString(), '2026-11-10T09:00:00.000Z');
    assert.equal(row.precision, 'question');
    assert.equal(row.purpose, 'formative');
    assert.equal(row.teachingOnly, true);
    assert.deepEqual(row.questions[1], {
        questionKey: 'q-3', isCorrect: false, chosenOption: 'Blue', correctAnswer: 'Red', earned: 0, possible: 1,
        questionText: 'q-3?', questionType: 'multiple_choice', questionNumber: 4,
        options: [{ label: 'A', text: 'Red' }, { label: 'B', text: 'Blue' }]
    });
    assert.deepEqual(rows[1].questions[0].options, [{ label: 'True', text: 'True' }, { label: 'False', text: 'False' }]);
    assert.deepEqual(sources.map(({ sourceType, sourceId, workType }) => [sourceType, sourceId, workType]), [
        ['reading_lesson', 'a-1', 'classwork']
    ]);
    assert.equal(queries.length, 4);
    queries.forEach(({ filter }) => assert.equal(filter.school, 'school-1'));
});

test('short answers, untagged questions and codes outside the unit give no evidence', async () => {
    const { rows } = await collect();
    const keys = rows.flatMap((row) => row.questions.map((item) => item.questionKey));
    assert.deepEqual(keys.sort(), ['q-1', 'q-2', 'q-3']);

    const onlyShort = world();
    onlyShort.SimplifiedText[0].comprehensionQuestions.forEach((item) => { item.standardCode = ''; });
    assert.deepEqual(await collect(onlyShort), { rows: [], sources: [] });
});

test('work handed in before the questions changed is skipped', async () => {
    const data = world();
    data.SimplifiedText[0].comprehensionQuestions[0].correctIndex = 1;
    assert.deepEqual(await collect(data), { rows: [], sources: [] });
});

test('a removed assignment and one without a class still count', async () => {
    assert.equal((await collect(withAssignment({ isActive: false }))).rows.length, 2);
    assert.equal((await collect(withAssignment({ class: null }))).rows.length, 2);
});

test('another school, another year or a student outside the class is never read', async () => {
    for (const name of ['Standard', 'ReadingAssignment', 'SimplifiedText', 'ReadingCompletion']) {
        const data = world();
        data[name].forEach((doc) => { doc.school = 'school-2'; });
        assert.deepEqual(await collect(data), { rows: [], sources: [] }, name);
    }
    assert.deepEqual(await collect(withAssignment({ academicYear: '2025-2026' })), { rows: [], sources: [] });
    assert.deepEqual(await collect(world(), { studentIds: ['stu-2'] }), { rows: [], sources: [] });
});

test('nothing is collected when the school switched reading lessons off', async () => {
    const queries = [];
    assert.deepEqual(await collect(world(), { evidence: { readingLessons: false } }, queries), { rows: [], sources: [] });
    assert.equal(queries.length, 0);
});

const empty = { collect: async () => ({ rows: [], sources: [] }) };
const none = { find: () => { const chain = { select: () => chain, lean: async () => [] }; return chain; } };

const collectUnit = (data, extra = {}) => createCollectUnitEvidence({
    testSource: empty, practiceSource: empty, quizSource: empty, formSource: empty, inAppQuizSource: empty,
    liveLessonSource: empty, teacherCheckSource: empty,
    readingLessonSource: createReadingLessonEvidenceSource({ models: store(data) }),
    loadRoster: async () => [{ _id: 'stu-1', firstName: 'Amy' }, { _id: 'stu-2', firstName: 'Ben' }],
    evidenceSettingsLoader: async () => ({}),
    models: { CurriculumUnitAssessment: none, StandardEvidenceSetAside: none, StandardQuestionFlag: none }
}).collectUnitEvidence({
    ...scope,
    unit: { unitKey: 'u1', items: [{ standards: [{ standardId: 'std-1', code: 'RL.5.1' }, { standardId: 'std-2', code: 'RL.5.2' }] }] },
    ...extra
});

const levelOf = (rows) => reportedLevelFor({
    evidenceRows: rows.filter((row) => row.standardId === 'std-2'),
    standard: { id: 'std-2' },
    policy: { sufficiency: { reportedMinPoints: 1, reportedMinOccasions: 1 } }
}).level;

const teachingCell = (rows) => scoreCell(
    rows.filter((row) => row.standardId === 'std-2'),
    normalizeTeachingStatusSettings({}),
    { now: '2026-11-12T09:00:00.000Z', standardId: 'std-2' }
);

const supportDone = (rows) => doneChanges({
    cycle: { standard: 'std-2', status: 'open', students: ['stu-1'], baseline: { at: '2026-11-01T00:00:00.000Z' } },
    evidenceRows: rows,
    policy: { sufficiency: { reportedMinPoints: 1, reportedMinOccasions: 1 } }
}).added.map((entry) => entry.student);

test('a teaching-only reading moves the teaching status and never the report', async () => {
    const { rows, sources } = await collectUnit(world());
    assert.equal(teachingCell(rows).percent, 100);
    assert.equal(evidenceSourceKey(rows[0]), 'classwork');
    assert.equal(levelOf(rows), null);
    assert.deepEqual(supportDone(rows), []);
    assert.equal(sources[0].countsForReport, false);
    assert.equal(buildReportPicture({ sources }).quizCount, 0);
});

test('a reported-level reading moves both, and switching back takes it out again', async () => {
    const { rows, sources } = await collectUnit(withAssignment({ evidenceUse: 'reported_level' }));
    assert.equal(teachingCell(rows).percent, 100);
    assert.equal(evidenceSourceKey(rows[0]), 'in_app');
    assert.ok(levelOf(rows) >= 3);
    assert.deepEqual(supportDone(rows), ['stu-1']);

    const report = buildReportPicture({ sources });
    assert.equal(report.quizCount, 1);
    assert.equal(report.includesEverydayWork, false);
    const [quiz] = publicReport(report, () => { throw new Error('a reading has no gradebook marks'); }).quizzes;
    assert.deepEqual(
        [quiz.studentCount, quiz.averagePercent, quiz.averageMarks, quiz.maxMarks],
        [1, 66.7, 2, 3]
    );
    assert.equal('sourceId' in quiz || 'marks' in quiz, false);

    const back = await collectUnit(withAssignment({ evidenceUse: 'teaching_only' }));
    assert.equal(levelOf(back.rows), null);
});

test('hand-ins in two semesters each show in their own period', async () => {
    const data = withAssignment({ evidenceUse: 'reported_level' });
    data.ReadingCompletion.push({ ...data.ReadingCompletion[0], student: 'stu-2', completedAt: '2027-03-01T09:00:00.000Z' });
    const before = new Date('2027-01-01T00:00:00.000Z');
    const first = await collectUnit(data, { includesDate: (date) => new Date(date) < before });
    assert.equal(first.sources.length, 1);
    assert.equal(first.sources[0].marks.studentCount, 1);
    const year = await collectUnit(data);
    assert.equal(year.sources.length, 1);
    assert.equal(year.sources[0].date.toISOString(), '2027-03-01T09:00:00.000Z');
    assert.equal(year.sources[0].marks.studentCount, 2);
});
