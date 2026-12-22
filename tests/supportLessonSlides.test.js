import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeImportedQuestions } from '../services/standardAssignmentService.js';
import { gradeLiveAnswer } from '../services/liveLessonQuestionService.js';
import { buildSupportSlides, toLiveQuestion } from '../services/curriculumLoop/supportLessonSlides.js';

const STANDARD = '507f1f77bcf86cd799439014';
const live = (question) => {
    const { questions, error } = sanitizeImportedQuestions([question]);
    assert.equal(error, null);
    return toLiveQuestion(questions[0], { standardId: STANDARD, salt: 'x' });
};
const choice = (overrides = {}) => ({
    questionText: 'Pick one.',
    questionType: 'multiple_choice',
    options: [{ label: 'A', text: 'one' }, { label: 'B', text: 'two' }],
    correctAnswer: 'B',
    ...overrides
});

test('a choice question keeps its answer key and its standard', () => {
    const question = live(choice());
    assert.equal(question.kind, 'mcq');
    assert.equal(question.standardId, STANDARD);
    assert.equal(gradeLiveAnswer(question, { selectedOptionId: 'B' }).isCorrect, true);
    assert.equal(gradeLiveAnswer(question, { selectedOptionId: 'A' }).isCorrect, false);
});

test('every question type a teacher can write becomes a valid live question', () => {
    const kinds = [
        { questionText: 'True?', questionType: 'true_false', correctAnswer: 'False' },
        { questionText: 'Why?', questionType: 'short_answer', correctAnswer: 'because' },
        choice({ questionType: 'multiple_select', options: ['a', 'b', 'c'].map((text, i) => ({ label: 'ABC'[i], text })), correctAnswer: 'A|C' }),
        { questionText: 'Match', questionType: 'matching', matchingPairs: [{ left: 'a', right: '1' }, { left: 'b', right: '2' }] },
        { questionText: 'Order', questionType: 'ordering', orderingItems: [{ text: 'x' }, { text: 'y' }, { text: 'z' }] },
        { questionText: 'Fill {{b1}}', questionType: 'fill_in_blank', blanks: [{ id: 'b1', accepts: ['it'] }] },
        { questionText: 'Number', questionType: 'numeric_response', numericRule: { mode: 'tolerance', value: '3', tolerance: '0.1' } }
    ].map((question) => live(question)?.kind);
    assert.deepEqual(kinds, ['tf', 'text', 'multi_select', 'matching', 'ordering', 'fill_in_blank', 'numeric']);
});

test('the lesson opens with the goal, and a passage stays with its question', () => {
    const { questions } = sanitizeImportedQuestions([choice({ passageText: 'A short story.', passageTitle: 'Story' })]);
    const slides = buildSupportSlides({ goal: { title: 'Compare characters', text: '' }, questions, standardId: STANDARD });
    assert.deepEqual(slides.map((slide) => slide.type), ['goals', 'question']);
    assert.equal(slides[1].body, 'A short story.');
});

test('a question too long for a live slide is refused, never cut', () => {
    const { questions } = sanitizeImportedQuestions([choice(), choice({ questionText: 'x'.repeat(600) })]);
    assert.equal(buildSupportSlides({ goal: { title: 'Goal' }, questions, standardId: STANDARD }), null);
});
