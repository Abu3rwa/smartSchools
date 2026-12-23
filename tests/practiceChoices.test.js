import test from 'node:test';
import assert from 'node:assert/strict';

import standardsPracticeAIService from '../services/standardsPracticeAiService.js';
import { sanitizeInAppQuizQuestions } from '../services/inAppQuizService.js';
import { sanitizeImportedQuestions } from '../services/standardAssignmentService.js';

const choices = (texts, correctAnswer, asAuthored) => standardsPracticeAIService._normalizeMultipleChoicePayload({
    options: texts.map((text, index) => ({ label: 'ABCD'[index], text })),
    correctAnswer,
    optionMaxLength: 180,
    seed: 'seed',
    asAuthored
});
const textOf = ({ options, correctAnswer }) => options.find((option) => option.label === correctAnswer).text;

test('a stored question keeps only the choices its author wrote', () => {
    for (const texts of [
        ['Yes, I can.', 'Yes I can.', 'Yes I, can.'],
        ['we met Mr. Ali.', 'We met Mr. Ali.'],
        ['Ran', 'Run', 'None of the above']
    ]) {
        texts.forEach((text, index) => {
            const served = choices(texts, 'ABCD'[index], true);
            assert.deepEqual(served.options.map((option) => option.text).sort(), [...texts].sort());
            assert.equal(textOf(served), text);
        });
    }
});

test('a written question with missing or repeated choices is written again, never padded', () => {
    assert.throws(() => choices(['One', 'Two', 'Three'], 'A'), /four different options/);
    assert.throws(() => choices(['One', 'one', 'Three', 'Four'], 'A'), /four different options/);
    assert.throws(() => choices(['One', 'Two', 'Three', 'All of the above'], 'A'), /four different options/);
    assert.equal(textOf(choices(['One', 'Two', 'Three', 'Four'], 'C')), 'Three');
});

test('directions stay with an imported question', () => {
    const { questions } = sanitizeImportedQuestions([{
        instruction: 'Choose the correct sentence.',
        questionText: 'Read the following sentences carefully.',
        questionType: 'multiple_choice',
        options: [{ label: 'A', text: 'We ran.' }, { label: 'B', text: 'We runned.' }],
        correctAnswer: 'A'
    }]);
    assert.equal(questions[0].instruction, 'Choose the correct sentence.');
});

test('an in-app quiz refuses new filler but still opens with an old question', () => {
    const filler = {
        questionText: 'Which option best matches the key idea in ELA.5.L.1.A?',
        questionType: 'multiple_choice',
        options: [{ label: 'A', text: 'One' }, { label: 'B', text: 'Two' }],
        correctAnswer: 'A'
    };
    assert.match(sanitizeInAppQuizQuestions([filler]).error, /^Question 1 cannot be used/);
    assert.equal(sanitizeInAppQuizQuestions([filler], [filler]).error, null);
});
