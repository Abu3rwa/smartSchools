import assert from 'node:assert/strict';
import test from 'node:test';
import { parseQuestionImport } from './questionImportCsv.js';
import { needsPassage } from './questionPassages.js';
import {
    buildInAppQuizQuestionCsvTemplate,
    parseInAppQuizQuestionCsv
} from '../pages/assignments/AssignmentsPage/utils/inAppQuizQuestionCsv.js';
import { normalizeInAppQuestion } from '../pages/assignments/AssignmentsPage/utils/inAppQuizQuestions.js';

test('every row that repeats a passage_id gets the text, whichever row holds it', () => {
    const { rows } = parseQuestionImport([
        'question_text,question_type,correct_answer,passage_id,passage_title,passage_text',
        'Is the fox red?,true_false,True,p1,,',
        'Is the fox fast?,true_false,True,p1,The Fox,"The fox is red.\n\nIt runs."',
        'Is the sky blue?,true_false,True,,,'
    ].join('\n'));
    assert.deepEqual(rows.map((row) => row.question.passageText), ['The fox is red.\n\nIt runs.', 'The fox is red.\n\nIt runs.', undefined]);
    assert.equal(rows[0].question.passageTitle, 'The Fox');
});

test('an in-app quiz file keeps its reading text', () => {
    const questions = parseInAppQuizQuestionCsv([
        'question_type,question_text,correct_answer,passage_id,passage_title,passage_text',
        'true_false,Is the fox red?,True,p1,The Fox,The fox is red.',
        'true_false,"In paragraph 2, does it run?",True,p1,,',
        'true_false,Is the sky blue?,True,,,'
    ].join('\n'));
    assert.deepEqual(questions.map((question) => question.passageText), ['The fox is red.', 'The fox is red.', undefined]);
    assert.equal(normalizeInAppQuestion(questions[1]).passageTitle, 'The Fox');
    assert.match(buildInAppQuizQuestionCsvTemplate(), /passage_id,passage_title,passage_text/);
});

test('a question about a text that is not there is a warning', () => {
    const warned = ['What does paragraph 2 say?', 'According to the passage, who ran?', 'What is the text about?', 'ماذا تقول الفقرة الثانية؟', 'ما الفكرة الرئيسة في النص؟'];
    for (const questionText of warned) {
        assert.equal(needsPassage({ questionText }), true, questionText);
        assert.equal(needsPassage({ questionText, passageText: 'A text.' }), false);
    }
    assert.equal(needsPassage({ questionText: 'Which word is a noun?' }), false);
});
