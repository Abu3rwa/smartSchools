import assert from 'node:assert/strict';
import test from 'node:test';
import {
    MIN_ANSWERS,
    aggregateQuestionStats,
    selectQuestionsForPrompt,
    buildMisconceptionSummaryPrompt,
    questionFingerprint,
    createMisconceptionSummaryService
} from '../services/curriculumLoop/misconceptionSummaryService.js';

const STUDENT_ID = '65f0000000000000000000aa';
const FREE_TEXT_ANSWER = 'my classmate Ahmed went to the mall';

const attempt = (overrides = {}) => ({
    questionText: 'Choose the past tense of go.',
    correctAnswer: 'went',
    options: [
        { label: 'A', text: 'went' },
        { label: 'B', text: 'goed' },
        { label: 'C', text: 'gone' }
    ],
    studentAnswer: 'B',
    isCorrect: false,
    ...overrides
});

test('aggregateQuestionStats carries counts and authored wording only', () => {
    const rows = aggregateQuestionStats([
        attempt({ isCorrect: false, studentAnswer: 'B' }), // authored option label
        attempt({ isCorrect: false, studentAnswer: 'gone' }), // authored option text
        attempt({ isCorrect: false, studentAnswer: FREE_TEXT_ANSWER, student: STUDENT_ID }), // free text
        attempt({ isCorrect: true, studentAnswer: 'A' })
    ]);

    assert.equal(rows.length, 1);
    const [question] = rows;
    assert.equal(question.answers, 4);
    assert.equal(question.incorrect, 3);
    assert.equal(question.correctAnswer, 'went');
    assert.deepEqual(
        question.wrongChoices.map((choice) => choice.text).sort(),
        ['goed', 'gone']
    );
    assert.equal(question.otherWrong, 1);

    const serialised = JSON.stringify(rows);
    assert.equal(serialised.includes(STUDENT_ID), false, 'no student id in output');
    assert.equal(serialised.includes('Ahmed'), false, 'no student free text in output');
});

test('selectQuestionsForPrompt ignores thin questions and orders by miss rate', () => {
    const stats = [
        { questionText: 'thin', answers: MIN_ANSWERS - 1, incorrect: 2, incorrectPercent: 100 },
        { questionText: 'clean', answers: 10, incorrect: 0, incorrectPercent: 0 },
        { questionText: 'worst', answers: 4, incorrect: 4, incorrectPercent: 100 },
        { questionText: 'mild', answers: 10, incorrect: 3, incorrectPercent: 30 }
    ];
    const selected = selectQuestionsForPrompt(stats);
    assert.deepEqual(selected.map((entry) => entry.questionText), ['worst', 'mild']);
});

test('buildMisconceptionSummaryPrompt never includes a student id or free-text answer', () => {
    const questions = selectQuestionsForPrompt(aggregateQuestionStats([
        attempt({ student: STUDENT_ID, studentAnswer: 'B' }),
        attempt({ student: STUDENT_ID, studentAnswer: FREE_TEXT_ANSWER }),
        attempt({ student: STUDENT_ID, studentAnswer: 'B' })
    ]));
    const prompt = buildMisconceptionSummaryPrompt({
        standard: { code: 'L.5.1', name: 'Past tense' },
        questions
    });

    assert.match(prompt, /L\.5\.1/);
    assert.match(prompt, /Choose the past tense of go\./);
    assert.match(prompt, /Correct answer: went/);
    assert.match(prompt, /goed/);
    assert.equal(prompt.includes(STUDENT_ID), false);
    assert.equal(prompt.includes('Ahmed'), false);
});

test('questionFingerprint is stable and changes with the evidence', () => {
    const base = [{ questionText: 'Q', answers: 5, incorrect: 2, wrongChoices: [] }];
    assert.equal(questionFingerprint(base), questionFingerprint([...base]));
    const changed = [{ questionText: 'Q', answers: 5, incorrect: 3, wrongChoices: [] }];
    assert.notEqual(questionFingerprint(base), questionFingerprint(changed));
});

const chain = (rows) => ({ select: () => ({ lean: async () => rows }) });
const fakeModels = ({ assignments, standardDoc = { _id: 'std1', category: '' }, attempts }) => ({
    StandardAssignment: { find: () => chain(assignments) },
    Standard: { findOne: () => chain(standardDoc) },
    PracticeAttempt: { find: () => chain(attempts) }
});

const unitWithStandard = () => ({
    map: { academicYear: '2025-2026' },
    unit: { items: [{ standards: [{ standardId: 'std1', code: 'L.5.1', title: 'Past tense', isPriority: true }] }] }
});

const buildService = (overrides = {}) => {
    const calls = [];
    const service = createMisconceptionSummaryService({
        models: overrides.models || fakeModels({
            assignments: [{ _id: 'assign1', practiceConfig: { sessionType: 'assessment' } }],
            attempts: [
                attempt({ student: STUDENT_ID, studentAnswer: 'B' }),
                attempt({ student: STUDENT_ID, studentAnswer: 'C' }),
                attempt({ student: STUDENT_ID, studentAnswer: 'B' })
            ]
        }),
        ai: async (prompt) => {
            calls.push(prompt);
            return {
                text: JSON.stringify({
                    summary: 'Most students confuse the simple past with the participle.',
                    questions: [{ number: 1, likelyMisconception: 'They treat "goed" as regular.', teachingMove: 'Sort regular and irregular verbs.' }]
                })
            };
        },
        loadUnit: async () => unitWithStandard(),
        assertAccess: async () => {},
        now: () => new Date('2026-11-30T00:00:00Z'),
        cache: new Map(),
        ...overrides
    });
    return { service, calls };
};

const scope = {
    req: { schoolId: 'school1', user: { uiPreferences: { academicExcellenceAiExplain: true } } },
    classId: 'class1',
    subjectId: 'subject1',
    academicYear: '2025-2026',
    unitKey: 'unit1',
    standardId: 'std1'
};

test('getSummary builds a summary, merges questions by number and caches the result', async () => {
    const { service, calls } = buildService();

    const first = await service.getSummary(scope);
    assert.equal(first.available, true);
    assert.equal(first.cached, false);
    assert.equal(first.questionsAnalysed, 1);
    assert.equal(first.summary, 'Most students confuse the simple past with the participle.');
    assert.equal(first.misconceptions[0].question, 'Choose the past tense of go.');
    assert.equal(first.misconceptions[0].correctAnswer, 'went');
    assert.equal(first.misconceptions[0].teachingMove, 'Sort regular and irregular verbs.');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].includes(STUDENT_ID), false);

    const second = await service.getSummary(scope);
    assert.equal(second.cached, true);
    assert.equal(calls.length, 1, 'identical evidence reuses the cache');
});

test('getSummary returns available:false and makes no AI call without question evidence', async () => {
    let called = false;
    const { service } = buildService({
        models: fakeModels({
            assignments: [{ _id: 'assign1', practiceConfig: { sessionType: 'assessment' } }],
            attempts: [attempt({ student: STUDENT_ID, studentAnswer: 'B' })] // only 1 answer < MIN_ANSWERS
        }),
        ai: async () => {
            called = true;
            return { text: '{}' };
        }
    });

    const result = await service.getSummary(scope);
    assert.equal(result.available, false);
    assert.equal(result.questionsAnalysed, 0);
    assert.equal(called, false);
});

test('getSummary rejects a standard that is not part of the unit', async () => {
    const { service } = buildService();
    await assert.rejects(
        () => service.getSummary({ ...scope, standardId: 'missing' }),
        (error) => error.code === 'UNIT_STANDARD_NOT_FOUND' && error.statusCode === 404
    );
});

test('getSummary rejects an unreadable AI reply instead of returning empty text', async () => {
    const { service } = buildService({ ai: async () => ({ text: 'not json' }) });
    await assert.rejects(
        () => service.getSummary(scope),
        (error) => error.code === 'MISCONCEPTION_SUMMARY_INVALID'
    );
});

test('the server refuses AI explanations while the teacher switch is off', async () => {
    let called = false;
    const { service } = buildService({
        ai: async () => {
            called = true;
            return { text: '{}' };
        }
    });
    const offScope = {
        ...scope,
        req: { schoolId: 'school1', user: { uiPreferences: { academicExcellenceAiExplain: false } } }
    };

    await assert.rejects(
        () => service.getSummary(offScope),
        (error) => error.code === 'AE_AI_EXPLAIN_OFF' && error.statusCode === 403
    );
    assert.equal(called, false, 'no AI call is made while the switch is off');
});

test('question stats cover every PracticeAttempt-based item, not only tests', async () => {
    const queried = [];
    const models = {
        StandardAssignment: { find: () => chain([{ _id: 'test1' }, { _id: 'practice1' }, { _id: 'quiz1' }]) },
        PracticeAttempt: {
            find: (query) => {
                queried.push(query);
                return chain([
                    attempt({ studentAnswer: 'B' }),
                    attempt({ studentAnswer: 'C' }),
                    attempt({ studentAnswer: 'B' })
                ]);
            }
        }
    };
    const { service } = buildService({ models });

    const result = await service.getSummary(scope);
    assert.equal(result.questionsAnalysed, 1);
    assert.deepEqual(
        [...queried[0].assignment.$in].sort(),
        ['practice1', 'quiz1', 'test1'],
        'practice and quiz assignments are included alongside the test'
    );
});
