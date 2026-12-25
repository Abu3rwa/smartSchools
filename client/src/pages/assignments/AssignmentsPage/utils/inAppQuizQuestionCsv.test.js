import assert from 'node:assert/strict';
import test from 'node:test';
import {
    InAppQuizCsvError,
    buildInAppQuizQuestionCsvTemplate,
    parseInAppQuizQuestionCsv
} from './inAppQuizQuestionCsv.js';

const expectCode = (fn, code) => assert.throws(fn, (error) => (
    error instanceof InAppQuizCsvError && error.code === code
));

test('the sample file imports one question of each type, and two about one text', () => {
    const questions = parseInAppQuizQuestionCsv(buildInAppQuizQuestionCsvTemplate());

    assert.equal(questions.length, 10);
    assert.deepEqual(questions[0].options.map((option) => option.text), ['run', 'table', 'happy']);
    assert.equal(questions[0].correctAnswer, 'B');
    assert.equal(questions[1].correctAnswer, 'true');
    assert.deepEqual(questions[2].acceptableAnswers, ['Paris', 'the capital of France']);
    assert.equal(questions[3].correctAnswer, 'A|C');
    assert.deepEqual(questions[4].blanks, [
        { id: 'b1', accepts: ['Paris', 'the capital of France'] }
    ]);
    assert.deepEqual(questions[5].matchingPairs, [
        { left: 'France', right: 'Paris' },
        { left: 'Japan', right: 'Tokyo' }
    ]);
    assert.deepEqual(questions[6].orderingItems.map((item) => item.text), ['Morning', 'Afternoon', 'Night']);
    assert.equal(questions[7].numericRule.value, '22');
    assert.equal(questions[7].numericRule.unit, 'cm');
    assert.equal(questions[8].passageText, questions[9].passageText);
    assert.match(questions[9].passageText, /storm/);
});

test('a Google Forms question CSV imports its choice rows', () => {
    const csv = [
        'question_type,question_text,options,correct_answer,points,model_answer,rubric',
        'multiple_choice,Which number is even?,3|4|5|7,4,1,,',
        'true_false,A triangle has three sides.,,True,1,,'
    ].join('\r\n');

    const questions = parseInAppQuizQuestionCsv(csv);
    assert.deepEqual(questions[0].options.map((option) => option.text), ['3', '4', '5', '7']);
    assert.equal(questions[0].correctAnswer, 'B');
    assert.equal(questions[1].correctAnswer, 'true');
});

test('Google Forms short-answer rows import as teacher-approved rubric questions', () => {
    const csv = [
        'question_type,question_text,points,model_answer,rubric',
        'short_answer,Why do gases spread?,1,Particles move quickly.,1 point for mentioning movement'
    ].join('\r\n');

    const [question] = parseInAppQuizQuestionCsv(csv);
    assert.equal(question.gradingMode, 'rubric');
    assert.equal(question.modelAnswer, 'Particles move quickly.');
    assert.equal(question.rubric, '1 point for mentioning movement');
    assert.deepEqual(question.acceptableAnswers, []);
});

test('rubric rows require both reference fields', () => {
    expectCode(
        () => parseInAppQuizQuestionCsv('question_type,question_text,model_answer,rubric\nshort_answer,Why?,Particles move.'),
        'missingRubric'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv('question_type,question_text,model_answer,rubric\nshort_answer,Why?,,'),
        'missingAnswer'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv('question_type,question_text,model_answer,rubric,grading_mode\nshort_answer,Why?,,Movement,rubric'),
        'missingModelAnswer'
    );
});

test('short-answer rows accept common accepted-answer header aliases', () => {
    for (const header of ['accepted_answer', 'acceptable_answers', 'acceptable_answer', 'answers', 'answer']) {
        const csv = [
            `question_type,question_text,${header}`,
            'short_answer,Name the capital of France.,Paris~the capital of France'
        ].join('\r\n');

        const [question] = parseInAppQuizQuestionCsv(csv);
        assert.deepEqual(question.acceptableAnswers, ['Paris', 'the capital of France'], header);
    }
});

test('short-answer rows still reject a genuinely missing accepted answer', () => {
    const csv = [
        'question_type,question_text,points',
        'short_answer,Why do gases spread?,1'
    ].join('\r\n');

    expectCode(() => parseInAppQuizQuestionCsv(csv), 'missingAnswer');
});

test('option columns and letters map to positional labels', () => {
    const csv = [
        'question_type,question_text,option_a,option_b,option_c,option_d,correct_answer',
        'mcq,"Which, option?",red,blue,green,yellow,C',
        'multiple_select,Tick the warm colors.,red,blue,orange,green,A|C'
    ].join('\r\n');

    const [choice, select] = parseInAppQuizQuestionCsv(csv);
    assert.equal(choice.correctAnswer, 'C');
    assert.deepEqual(choice.options.map((option) => option.text), ['red', 'blue', 'green', 'yellow']);
    assert.equal(select.correctAnswer, 'A|C');
});

test('rejects malformed rows with a code the editor can explain', () => {
    const header = 'question_type,question_text,options,correct_answer';
    expectCode(
        () => parseInAppQuizQuestionCsv(`${header}\nmultiple_choice,Q,a|b|c|d|e,A`),
        'optionsRange'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv(`${header}\nmultiple_choice,Q,a|a,A`),
        'duplicateOptions'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv(`${header}\nmultiple_choice,Q,a|b,Z`),
        'badCorrect'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv('question_text\nQ'),
        'missingHeaders'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv('question_type,question_text\nmagic,Q'),
        'badType'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv('question_type,question_text\n,Q'),
        'missingType'
    );
});

test('blanks and matching rows enforce the documented syntax', () => {
    const blanks = 'question_type,question_text,blank_answers';
    expectCode(
        () => parseInAppQuizQuestionCsv(`${blanks}\nfill_in_blank,No blank here.,b1::x`),
        'missingBlankToken'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv(`${blanks}\nfill_in_blank,The {{b1}} is blue.,b2::x`),
        'missingBlankAnswer'
    );

    const pairs = 'question_type,question_text,matching_pairs';
    expectCode(
        () => parseInAppQuizQuestionCsv(`${pairs}\nmatching,Match.,France::Paris`),
        'needPairs'
    );
    expectCode(
        () => parseInAppQuizQuestionCsv(`${pairs}\nmatching,Match.,France::Paris|Japan::`),
        'incompletePair'
    );
});

test('an optional standard column carries its code onto each question', () => {
    const csv = [
        'question_type,question_text,options,correct_answer,standard',
        'multiple_choice,Which word is a noun?,run|table,B,RL.5.1',
        'true_false,The sky is blue.,,True,'
    ].join('\r\n');

    const [tagged, untagged] = parseInAppQuizQuestionCsv(csv);
    assert.equal(tagged.standard, 'RL.5.1');
    assert.equal(untagged.standard, '');
});

test('the sample template advertises the optional standard column', () => {
    const header = buildInAppQuizQuestionCsvTemplate().split('\r\n')[0];
    assert.match(header, /standard/);
});

test('caps the import at the editor question limit', () => {
    const header = 'question_type,question_text,options,correct_answer';
    const rows = Array.from({ length: 101 }, (_, index) => `multiple_choice,Q${index},a|b,A`).join('\n');
    expectCode(() => parseInAppQuizQuestionCsv(`${header}\n${rows}`), 'tooManyRows');
});
