/**
 * Turns checked support questions into the slides of a live lesson. Live
 * lessons keep their own question shape, so this is the one place that
 * translates between the two.
 */

import { normalizeLiveQuestion, validateLiveQuestion } from '../liveLessonQuestionService.js';

const MAX_BODY = 5000;
const MAX_CRITERIA = 1000;

const clean = (value) => String(value ?? '').trim();

const optionsOf = (question) => (question.options || []).map((option) => ({ id: clean(option.label), text: clean(option.text) }));

const FIELDS_BY_TYPE = {
    multiple_choice: (question) => ({ kind: 'mcq', options: optionsOf(question), correctOptionId: clean(question.correctAnswer) }),
    true_false: (question) => ({
        kind: 'tf',
        options: [{ id: 'true', text: 'True' }, { id: 'false', text: 'False' }],
        correctOptionId: clean(question.correctAnswer).toLowerCase()
    }),
    multiple_select: (question) => ({
        kind: 'multi_select',
        options: optionsOf(question),
        correctOptionIds: clean(question.correctAnswer).split('|').map(clean)
    }),
    matching: (question) => ({ kind: 'matching', matchingPairs: question.matchingPairs }),
    ordering: (question) => ({ kind: 'ordering', orderingItems: question.orderingItems }),
    fill_in_blank: (question) => ({ kind: 'fill_in_blank', blanks: question.blanks }),
    numeric_response: (question) => ({ kind: 'numeric', numericRule: question.numericRule }),
    // The teacher reads written answers, so the expected answer becomes the note to mark against.
    short_answer: (question) => ({
        kind: 'text',
        criteria: [
            (question.acceptableAnswers?.length ? question.acceptableAnswers : [question.modelAnswer || question.correctAnswer]).join(' / '),
            question.rubric
        ].map(clean).filter(Boolean).join('\n').slice(0, MAX_CRITERIA)
    })
};

// Slide titles are read by the class, so they follow the lesson's language.
const TEACHING_TITLES = {
    en: { explanation: 'How it works', example: 'Worked example' },
    ar: { explanation: 'كيف نفعل ذلك', example: 'مثال محلول' }
};

/** What a practice question reads like on a live slide. */
export const livePrompt = (question) => [clean(question.instruction), question.questionText].filter(Boolean).join('\n');

/** The live version of a practice question, or null when a live slide cannot hold it. */
export const toLiveQuestion = (question, { standardId, salt = '' } = {}) => {
    const fields = FIELDS_BY_TYPE[question?.questionType]?.(question);
    if (!fields || clean(question.passageText).length > MAX_BODY) return null;
    const live = { ...fields, prompt: livePrompt(question), explanation: question.explanation, standardId };
    return validateLiveQuestion(live).length === 0 ? normalizeLiveQuestion(live, { salt }) : null;
};

/** The goal, the teaching, then one slide for each question. Null marks a question that does not fit. */
export const buildSupportSlides = ({ goal, explanation = '', example = '', language = 'en', questions, standardId, salt = '' }) => {
    const titles = TEACHING_TITLES[language] || TEACHING_TITLES.en;
    const opening = [
        { type: 'goals', title: clean(goal.title).slice(0, 200), body: clean(goal.text).slice(0, MAX_BODY) },
        { type: 'content', title: titles.explanation, body: clean(explanation) },
        { type: 'content', title: titles.example, body: clean(example) }
    ].filter((slide) => slide.type === 'goals' || slide.body);
    const slides = questions.map((question, index) => {
        const live = toLiveQuestion(question, { standardId, salt: `${salt}:${index + 1}` });
        return live && { type: 'question', title: clean(question.passageTitle), body: clean(question.passageText), question: live };
    });
    if (slides.includes(null)) return null;
    return [...opening, ...slides].map((slide, order) => ({ order, ...slide }));
};
