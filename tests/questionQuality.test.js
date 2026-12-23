import test from 'node:test';
import assert from 'node:assert/strict';

import {
    balanceTrueFalse,
    findFirstQuestionProblem,
    findNewQuestionProblem,
    findQuestionProblem,
    findRepeatedQuestion
} from '../utils/questionQuality.js';

const choice = (questionText, options = ['It was raining, so we stayed in.', 'It was raining we stayed in.'], extra = {}) => ({
    questionType: 'multiple_choice',
    questionText,
    options: options.map((text, index) => ({ label: 'ABCD'[index], text })),
    correctAnswer: 'A',
    ...extra
});
const trueFalse = (questionText, correctAnswer, extra = {}) => ({ questionType: 'true_false', questionText, correctAnswer, options: [], ...extra });

test('the filler seen in 5-Z and 5-R is refused', () => {
    const seen = [
        choice('Which option best matches the key idea in ELA.5.L.1.A: Conjunctions?'),
        trueFalse('True or false: ELA.5.L.1.A: Conjunctions means students should ignore evidence and rely only on guesses.', 'False'),
        choice('Choose the best evidence-based interpretation of ELA.5.L.1.A: Conjunctions.'),
        choice('Which sentence is correct?', ['We ran.', 'A vague statement without standard alignment.']),
        choice('Read the following sentences carefully.')
    ];
    assert.deepEqual(seen.map((question) => findQuestionProblem(question)), [
        'stock_wording', 'stock_wording', 'stock_wording', 'stock_wording', 'no_question'
    ]);
});

test('stock wording is refused without a code too', () => {
    assert.equal(findQuestionProblem(choice('Which option best matches the key idea in Conjunctions?')), 'stock_wording');
    assert.equal(findQuestionProblem(choice('Pick one.', ['Yes', 'Alternative option 2'])), 'stock_wording');
    assert.equal(findQuestionProblem(trueFalse('True or false: Commas focuses on lists.', 'True', {
        explanation: 'This is true because Commas centers on lists.'
    })), 'stock_wording');
});

test('codes are found in every text a student reads', () => {
    for (const code of ['ELA.5.L.2.B', 'CCSS.ELA-LITERACY.L.5.1', 'RL.5.1', 'L.5.2b', '5.NBT.B.7', '4.NF.1', '5-PS1-1', 'MS-LS2-3']) {
        assert.equal(findQuestionProblem(choice(`Which sentence shows ${code}?`)), 'standard_code', code);
        assert.equal(findQuestionProblem(choice('Which is right?', ['One', `Two ${code}`])), 'standard_code', code);
    }
    assert.equal(findQuestionProblem(choice('Which is right?', undefined, { explanation: 'See RL.5.1.' })), 'standard_code');
    assert.equal(findQuestionProblem(choice('What does AMLY-G5-7 ask?'), { standardCode: 'AMLY-G5-7' }), 'standard_code');
});

test('ordinary questions are kept', () => {
    const good = [
        choice('Which sentence uses a comma correctly?'),
        choice('Read the following sentences carefully. Which one is correct?'),
        choice('Read the following sentences carefully.', undefined, { instruction: 'Choose the correct sentence.' }),
        choice('What is 3.5 + 1.25?', ['4.75', '4.5']),
        choice('Which section is 2.4.1 in the table of contents?'),
        trueFalse('True or false: The passage focuses on bees.', 'True', { explanation: 'The first line says so.' }),
        choice('What does H2O stand for?', ['Water', 'Salt']),
        choice('أي جملة صحيحة؟', ['ذهب الولد إلى المدرسة.', 'ذهبت الولد إلى المدرسة.'])
    ];
    for (const question of good) assert.equal(findQuestionProblem(question), '', question.questionText);
    assert.equal(findFirstQuestionProblem(good), null);
});

test('the message names the question and what is wrong', () => {
    const found = findFirstQuestionProblem([choice('Which is right?'), choice('Which shows RL.5.1?')]);
    assert.equal(found.index, 1);
    assert.match(found.message, /^Question 2 cannot be used: it shows a standard code/);
});

test('an old stored question does not block an edit, but a new one like it is refused', () => {
    const old = choice('Which option best matches the key idea in ELA.5.L.1.A?');
    assert.equal(findNewQuestionProblem([old, choice('Which is right?')], [old]), null);
    assert.equal(findNewQuestionProblem([choice('Which is right?'), old], []).index, 1);
});

test('a repeated question is found whatever its spacing or capitals', () => {
    assert.ok(findRepeatedQuestion([choice('Which  is right?')], [choice('which is RIGHT?')]));
    assert.equal(findRepeatedQuestion([choice('Which is wrong?')], [choice('Which is right?')]), null);
});

test('true/false answers take turns and extra same answers are left out', () => {
    const answers = (list) => balanceTrueFalse(list).filter((question) => question.questionType === 'true_false').map((question) => question.correctAnswer);
    assert.deepEqual(answers(['False', 'False', 'False'].map((answer, index) => trueFalse(`S${index}`, answer))), ['False']);
    assert.deepEqual(answers(['False', 'False', 'True', 'False', 'True'].map((answer, index) => trueFalse(`S${index}`, answer))), ['False', 'True', 'False', 'True', 'False']);
    const mixed = balanceTrueFalse([choice('One?'), trueFalse('T1', 'True'), choice('Two?')]);
    assert.deepEqual(mixed.map((question) => question.questionText), ['One?', 'T1', 'Two?']);
});
