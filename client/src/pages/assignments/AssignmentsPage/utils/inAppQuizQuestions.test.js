import assert from 'node:assert/strict';
import test from 'node:test';
import {
    createInAppQuestion,
    getBlankTokenIds,
    getInAppQuizError,
    normalizeInAppOptions,
    normalizeInAppQuestion,
    toggleMultipleChoiceAnswer,
    toggleMultipleSelectAnswer,
} from './inAppQuizQuestions.js';

test('a new multiple-choice question starts with two labelled options', () => {
    const question = createInAppQuestion('multiple_choice');
    assert.equal(question.questionType, 'multiple_choice');
    assert.deepEqual(question.options.map((option) => option.label), ['A', 'B']);
});

test('option rows are relabelled in order and capped by the requested maximum', () => {
    const rows = normalizeInAppOptions(
        [{ text: 'one' }, { text: 'two' }, { text: 'three' }, { text: 'four' }, { text: 'five' }],
        { max: 4 },
    );
    assert.deepEqual(rows.map((row) => row.label), ['A', 'B', 'C', 'D']);
    assert.deepEqual(rows.map((row) => row.text), ['one', 'two', 'three', 'four']);
});

test('multiple-choice and multi-select answers toggle by label', () => {
    assert.equal(toggleMultipleChoiceAnswer('A', 'B'), 'B');
    assert.equal(toggleMultipleChoiceAnswer('A', 'A'), '');
    assert.equal(toggleMultipleSelectAnswer('A', 'C'), 'A|C');
    assert.equal(toggleMultipleSelectAnswer('A|C', 'A'), 'C');
});

test('blank tokens are read from the question text in order', () => {
    assert.deepEqual(getBlankTokenIds('The {{b1}} is {{blank:b2}} old.'), ['b1', 'b2']);
    assert.deepEqual(getBlankTokenIds('No blanks here.'), []);
});

test('a stored short answer loads its accepted answers', () => {
    const loaded = normalizeInAppQuestion({
        questionType: 'short_answer',
        questionText: 'Capital of France?',
        correctAnswer: 'Paris',
        acceptableAnswers: ['Paris', 'paris city'],
    });
    assert.deepEqual(loaded.acceptableAnswers, ['Paris', 'paris city']);
    assert.equal(loaded.correctAnswer, 'Paris');
});

test('rubric short answers require a model answer and rubric', () => {
    const question = {
        questionType: 'short_answer',
        questionText: 'Why do gases spread?',
        gradingMode: 'rubric',
        modelAnswer: 'Particles move quickly.',
        rubric: 'One mark for explaining movement.',
    };
    assert.equal(getInAppQuizError([question]), null);
    assert.equal(normalizeInAppQuestion(question).gradingMode, 'rubric');
    assert.equal(getInAppQuizError([{ ...question, modelAnswer: '' }]).key, 'needModelAnswer');
    assert.equal(getInAppQuizError([{ ...question, rubric: '' }]).key, 'needRubric');
});

test('a typed answer needs an accepted answer or a model answer, and the model answer and rubric stay optional', () => {
    const base = { questionType: 'short_answer', questionText: 'Why do gases spread?' };
    assert.equal(getInAppQuizError([{ ...base, acceptableAnswers: ['they move'] }]), null);
    assert.equal(getInAppQuizError([{ ...base, acceptableAnswers: [], modelAnswer: 'Particles move.' }]), null);
    assert.equal(getInAppQuizError([{ ...base, acceptableAnswers: [] }]).key, 'needShortAnswer');
    const saved = normalizeInAppQuestion({ ...base, gradingMode: 'normalized_match', acceptableAnswers: ['they move'], modelAnswer: 'Particles move.', rubric: 'One mark.' });
    assert.equal(saved.gradingMode, 'normalized_match');
    assert.equal(saved.modelAnswer, 'Particles move.');
    assert.equal(saved.rubric, 'One mark.');
    assert.deepEqual(saved.acceptableAnswers, ['they move']);
    assert.equal(normalizeInAppQuestion({ ...base, modelAnswer: 'Particles move.' }).correctAnswer, 'Particles move.');
});

test('a complete six-type set validates', () => {
    const questions = [
        {
            questionType: 'multiple_choice',
            questionText: 'Pick a vowel',
            options: [{ label: 'A', text: 'a' }, { label: 'B', text: 'b' }],
            correctAnswer: 'A',
        },
        { questionType: 'true_false', questionText: 'The sky is blue.', correctAnswer: 'true' },
        { questionType: 'short_answer', questionText: 'Capital?', acceptableAnswers: ['Paris'] },
        {
            questionType: 'multiple_select',
            questionText: 'Pick primes',
            options: [{ label: 'A', text: '2' }, { label: 'B', text: '4' }, { label: 'C', text: '3' }],
            correctAnswer: 'A|C',
        },
        {
            questionType: 'fill_in_blank',
            questionText: 'The capital is {{b1}}.',
            blanks: [{ id: 'b1', accepts: ['Paris'] }],
        },
        {
            questionType: 'matching',
            questionText: 'Match the pairs',
            matchingPairs: [{ left: 'cat', right: 'meow' }, { left: 'dog', right: 'woof' }],
        },
    ];
    assert.equal(getInAppQuizError(questions), null);
});

test('validation points at the first problem with its question number', () => {
    assert.equal(getInAppQuizError([]).key, 'needQuestion');

    const missingPrompt = getInAppQuizError([{ questionType: 'true_false', questionText: '', correctAnswer: 'true' }]);
    assert.deepEqual(missingPrompt, { key: 'needPrompt', number: 1 });

    const oneOption = getInAppQuizError([
        {
            questionType: 'multiple_choice',
            questionText: 'Pick one',
            options: [{ label: 'A', text: 'a' }],
            correctAnswer: 'A',
        },
    ]);
    assert.equal(oneOption.key, 'multipleChoiceOptions');

    const noCorrect = getInAppQuizError([
        {
            questionType: 'multiple_select',
            questionText: 'Pick',
            options: [{ label: 'A', text: 'a' }, { label: 'B', text: 'b' }],
            correctAnswer: '',
        },
    ]);
    assert.equal(noCorrect.key, 'needCorrectOption');

    const emptyShort = getInAppQuizError([
        { questionType: 'short_answer', questionText: 'Capital?', acceptableAnswers: [] },
    ]);
    assert.equal(emptyShort.key, 'needShortAnswer');

    const noBlankToken = getInAppQuizError([
        { questionType: 'fill_in_blank', questionText: 'No blank here.', blanks: [] },
    ]);
    assert.equal(noBlankToken.key, 'needBlankToken');

    const incompletePair = getInAppQuizError([
        {
            questionType: 'matching',
            questionText: 'Match',
            matchingPairs: [{ left: 'cat', right: '' }, { left: 'dog', right: 'woof' }],
        },
    ]);
    assert.equal(incompletePair.key, 'incompletePair');
});

test('a stored standard survives loading a question into the editor', () => {
    const loaded = normalizeInAppQuestion({
        questionType: 'multiple_choice',
        questionText: 'Which word is a noun?',
        options: [{ text: 'run' }, { text: 'table' }],
        correctAnswer: 'B',
        standard: '507f1f77bcf86cd799439061',
    });
    assert.equal(loaded.standard, '507f1f77bcf86cd799439061');

    const fresh = createInAppQuestion('true_false');
    assert.equal(fresh.standard, '');
});
