import test from 'node:test';
import assert from 'node:assert/strict';

import { createMistakeQuestionService } from '../services/curriculumLoop/mistakeQuestionService.js';

const SCOPE = { classId: 'c1', subjectId: 'sub1', academicYear: '2026-2027', unitKey: 'u1', standardId: 'std1' };
const req = { schoolId: 'school1', user: { _id: 'user1' } };
const options = [{ label: 'A', text: 'Ana is kind.' }, { label: 'B', text: 'Both help.' }];

const row = (studentId, chosenOption, isCorrect) => ({
    studentId,
    standardId: 'std1',
    sourceType: 'in_app_quiz',
    sourceId: 'quiz1',
    questions: [{
        questionKey: 'q1', questionText: 'How are Lina Saad and Omar alike?', options, correctAnswer: 'B', chosenOption, isCorrect
    }]
});

const written = (text, extra = {}) => ({
    mistake: 'M1',
    questionText: text,
    questionType: 'multiple_choice',
    options: ['w', 'x', 'y', 'z'].map((value, index) => ({ label: 'ABCD'[index], text: value })),
    correctAnswer: 'B',
    explanation: 'Because.',
    ...extra
});

const harness = ({ questions = [], teaching = {}, fail = false, rows } = {}) => {
    const prompts = [];
    const usage = [];
    const service = createMistakeQuestionService({
        shuffle: (list) => list,
        results: {
            getUnitResults: async () => ({
                students: [{ id: 's1', name: 'Lina Saad' }, { id: 's2', name: 'Omar Haddad' }, { id: 's3', name: 'Maya Nour' }],
                standards: [{ id: 'std1' }],
                cells: [{ studentId: 's1', standardId: 'std1', latest: { percent: 40 } }],
                evidence: { rows: rows || [row('s1', 'A', false), row('s2', 'my friend Lina', false), row('s3', 'A', false)] }
            })
        },
        materials: {
            loadStandardContext: async () => ({
                standard: { code: 'RL.5.3', name: 'Compare two characters' }, classDoc: { grade: 5 }, subjectName: 'English'
            }),
            loadMissedTexts: async () => new Set(['already missed'])
        },
        ai: {
            generateStructuredJson: async ({ prompt }) => {
                prompts.push(prompt);
                if (fail) throw new Error('down');
                return { parsed: { questions, ...teaching }, tokenUsage: { input: 1, output: 2, total: 3 } };
            }
        },
        logUsage: async (entry) => { usage.push(entry); }
    });
    return { service, prompts, usage };
};

test('the AI never gets a name, a typed answer, or a student who was not chosen', async () => {
    const { service, prompts } = harness({ questions: [written('New one')] });
    await service.writeQuestions({ req, ...SCOPE, studentIds: ['s1', 's2'], count: 1 });

    const [prompt] = prompts;
    assert.doesNotMatch(prompt, /Lina|Saad|Omar|Haddad|Maya|my friend/);
    assert.doesNotMatch(prompt, /RL\.5\.3/);
    assert.match(prompt, /Student 1: not yet, latest 40%/);
    assert.match(prompt, /missed in 2 of 2 answers/);
    assert.match(prompt, /"A\. Ana is kind\." \(1\)/);
});

test('each question says which mistake it answers', async () => {
    const { service, usage } = harness({ questions: [written('New one')] });
    const { questions } = await service.writeQuestions({ req, ...SCOPE, studentIds: ['s1', 's3'], count: 1 });
    assert.deepEqual(questions[0].reason, { kind: 'choice', count: 2, answered: 2, choice: 'A. Ana is kind.' });
    assert.equal(usage[0].feature, 'support_practice_questions');
});

test('repeated, broken and unsafe questions are left out and the good ones kept', async () => {
    const { service } = harness({
        questions: [
            written('Already missed'),
            written('Good one'),
            written('good  ONE'),
            written('No right answer', { correctAnswer: 'Z' }),
            written('You are stupid'),
            written('Wanted no more')
        ]
    });
    const result = await service.writeQuestions({
        req, ...SCOPE, studentIds: ['s1'], count: 6, avoid: ['Wanted no more']
    });
    assert.deepEqual(result.questions.map((question) => question.questionText), ['Good one']);
    assert.equal(result.requested, 6);
});

test('an AI failure is an error, never an empty success', async () => {
    const down = harness({ fail: true });
    await assert.rejects(
        down.service.writeQuestions({ req, ...SCOPE, studentIds: ['s1'], count: 6 }),
        { code: 'AI_GENERATION_FAILED', statusCode: 502 }
    );
});

test('students outside the class are refused, and total marks alone give no mistakes', async () => {
    const { service } = harness({ rows: [] });
    await assert.rejects(service.getMistakes({ req, ...SCOPE, studentIds: ['x'] }), { code: 'RESPOND_NO_STUDENTS' });
    assert.deepEqual((await service.getMistakes({ req, ...SCOPE, studentIds: ['s1'] })).mistakes, []);
});

test('the AI writes an explanation and a worked example without names, and its credits are recorded', async () => {
    const { service, prompts, usage } = harness({ teaching: {
        explanation: ' First, find what both do. \n\nThen say it in one sentence. ',
        example: { question: 'How are Sam and Ali alike?', steps: ['Both share food.'], answer: 'Both are kind.' }
    } });
    const teaching = await service.writeTeaching({ req, ...SCOPE, studentIds: ['s1', 's2'] });
    assert.deepEqual(teaching, {
        explanation: 'First, find what both do.\nThen say it in one sentence.',
        example: 'How are Sam and Ali alike?\nBoth share food.\nAnswer: Both are kind.'
    });
    assert.doesNotMatch(prompts[0], /Lina|Saad|Omar|Haddad|my friend|RL\.5\.3/);
    assert.equal(usage[0].feature, 'support_lesson_teaching');
});

test('Markdown the model adds is removed, and blanks and sums are left as written', async () => {
    const { service, prompts } = harness({
        teaching: {
            explanation: 'Add **-s** or **-es**: *carry* becomes `carries`.',
            example: { question: 'She ___ and he ___.', steps: ['2*3*4 and 3 * 4 * 5 stay.'], answer: '**runs**' }
        },
        questions: [written('Pick the **best** word.', { options: ['*is*', 'x', 'y', 'z'].map((text, index) => ({ label: 'ABCD'[index], text })) })]
    });

    assert.deepEqual(await service.writeTeaching({ req, ...SCOPE, studentIds: ['s1'] }), {
        explanation: 'Add -s or -es: carry becomes carries.',
        example: 'She ___ and he ___.\n2*3*4 and 3 * 4 * 5 stay.\nAnswer: runs'
    });
    const { questions: [question] } = await service.writeQuestions({ req, ...SCOPE, studentIds: ['s1'], count: 1 });
    assert.equal(question.questionText, 'Pick the best word.');
    assert.equal(question.options[0].text, 'is');
    assert.ok(prompts.every((prompt) => /no Markdown/.test(prompt)));
});

test('teaching that shows a code or is missing a part is refused', async () => {
    const example = { question: 'Q?', steps: [], answer: 'A' };
    for (const teaching of [{ explanation: 'This is RL.5.3.', example }, { explanation: 'Good.', example: {} }]) {
        const { service } = harness({ teaching });
        await assert.rejects(service.writeTeaching({ req, ...SCOPE, studentIds: ['s1'] }), { code: 'AI_GENERATION_FAILED' });
    }
    await assert.rejects(harness({ fail: true }).service.writeTeaching({ req, ...SCOPE, studentIds: ['s1'] }), { code: 'AI_GENERATION_FAILED' });
});
