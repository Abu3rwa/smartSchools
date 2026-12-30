import test from 'node:test';
import assert from 'node:assert/strict';

import {
    addChoice,
    answerView,
    buildMistakePrompt,
    createDraft,
    decisionFor,
    defaultDueDate,
    defaultLanguage,
    exampleText,
    draftFromQuestion,
    draftProblem,
    missingCount,
    pickAloud,
    questionFromDraft,
    readQuestions,
    removeChoice,
    sendErrorKey,
    sendProblem,
    shareOut,
    seenTexts,
    splitReady,
    toEntries,
    toQuestions,
    toQuizChoices,
    toStudentChoices
} from './respondModel.js';
import { buildTemplateCsv } from '../../../utils/questionImportCsv.js';

const choiceQuestion = (text = 'Which one?') => ({
    questionText: text,
    questionType: 'multiple_choice',
    options: ['one', 'two', 'three'].map((option, index) => ({ label: 'ABC'[index], text: option })),
    correctAnswer: 'B',
    explanation: 'Because.'
});
const many = (count) => Array.from({ length: count }, (_, index) => choiceQuestion(`Q${index + 1}`));
const texts = (entries) => toQuestions(entries).map((question) => question.questionText);

test('ready questions fill the practice first, then the quick check', () => {
    const { practice, check } = splitReady({ questions: many(8), practiceTarget: 6, checkTarget: 4 });
    assert.deepEqual([practice.length, check.length], [6, 2]);
    assert.equal(missingCount({ practice, check, practiceTarget: 6, checkTarget: 4 }), 2);
});

test('questions met in SkillPath can be practised again but never land in the quick check', () => {
    const seen = seenTexts(['q1', ' Q7 ', 'Q8']);
    const { practice, check } = splitReady({ questions: many(10), practiceTarget: 5, checkTarget: 4, seen });
    assert.deepEqual(texts(practice), ['Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
    assert.deepEqual(texts(check), ['Q6', 'Q9', 'Q10']);
    assert.deepEqual(texts(splitReady({ questions: many(4), practiceTarget: 4, checkTarget: 0, seen, checkOnly: true }).practice), ['Q2', 'Q3', 'Q4']);

    const ready = { tickedCount: 1, practice, check, wantsCheck: true, blocked: '', checkBlocked: '', seen };
    assert.equal(sendProblem(ready), '');
    const [known] = toEntries([choiceQuestion('Q8')], 'ready');
    assert.equal(sendProblem({ ...ready, check: [known] }), 'seenInSkillpath');
    assert.equal(sendProblem({ ...ready, practice: [known], check: [], wantsCheck: false }), '');
    assert.equal(sendProblem({ ...ready, practice: [known], check: [], wantsCheck: false, checkOnly: true }), 'seenInSkillpath');
});

test('new questions are shared out, and extra ones become practice', () => {
    const shared = shareOut({
        added: toEntries(many(6), 'csv'), practice: toEntries(many(3), 'ready'), check: [], practiceTarget: 5, checkTarget: 2
    });
    assert.equal(shared.practice.length, 7);
    assert.deepEqual(texts(shared.check), ['Q3', 'Q4']);
});

test('the reason stays beside a question and is never sent with it', () => {
    const [entry] = toEntries([{ ...choiceQuestion(), reason: { kind: 'choice', count: 2 } }], 'ai');
    assert.equal(entry.reason.count, 2);
    assert.equal('reason' in entry.question, false);
});

test('removing a choice keeps the right answer on its own text', () => {
    const draft = draftFromQuestion(choiceQuestion());
    assert.equal(removeChoice(draft, 0).correctAnswer, 'A');
    assert.equal(removeChoice(draft, 2).correctAnswer, 'B');
    assert.equal(removeChoice(draft, 1).correctAnswer, '');
    assert.deepEqual(addChoice(draft).options.map((option) => option.label), ['A', 'B', 'C', 'D']);
});

test('a question cannot be saved until it can be marked', () => {
    const draft = createDraft('multiple_choice');
    assert.equal(draftProblem(draft), 'textMissing');
    assert.equal(draftProblem({ ...draft, questionText: 'x' }), 'choiceEmpty');
    const filled = draftFromQuestion(choiceQuestion());
    assert.equal(draftProblem({ ...filled, correctAnswer: '' }), 'rightMissing');
    assert.equal(draftProblem({ ...filled, options: filled.options.map((option) => ({ ...option, text: 'same' })) }), 'choicesSame');
    assert.equal(draftProblem({ ...createDraft('true_false'), questionText: 'x' }), 'trueFalseMissing');
    assert.equal(draftProblem({ ...createDraft('short_answer'), questionText: 'x', answersText: ' ~ ' }), 'answerMissing');
    assert.equal(draftProblem(filled), '');
});

test('editing keeps what the form does not show', () => {
    const saved = questionFromDraft({ ...draftFromQuestion(choiceQuestion()), questionText: ' New ' }, choiceQuestion());
    assert.equal(saved.questionText, 'New');
    assert.equal(saved.explanation, 'Because.');
    const short = { questionText: 'x', questionType: 'short_answer', correctAnswer: 'Nile', acceptableAnswers: ['Nile', 'the Nile'] };
    assert.deepEqual(questionFromDraft(draftFromQuestion(short), short).acceptableAnswers, ['Nile', 'the Nile']);
});

test('every imported question type can be read, shown and edited without losing its answer', () => {
    const { ready, problems } = readQuestions(buildTemplateCsv());
    assert.equal(problems.length, 0);
    for (const { question } of ready) {
        const draft = draftFromQuestion(question);
        assert.equal(draftProblem(draft), '', question.questionType);
        const saved = questionFromDraft(draft, question);
        const before = answerView(question);
        assert.ok(before.choices.some((choice) => choice.right) || before.answers.length > 0, question.questionType);
        assert.deepEqual(answerView(saved), before, question.questionType);
    }
});

test('a pasted answer may be wrapped in a code block with words around it', () => {
    const csv = buildTemplateCsv();
    const plain = readQuestions(csv).ready.length;
    assert.equal(readQuestions(`Here you go:\n\`\`\`csv\n${csv}\n\`\`\`\nGood luck!`).ready.length, plain);
    assert.equal(readQuestions('nothing useful').fatal, 'missingHeaders');
    assert.equal(readQuestions('  ').fatal, 'empty');
});

test('the prompt carries the mistakes without a standard code', () => {
    const prompt = buildMistakePrompt({
        count: 10,
        language: 'ar',
        context: {
            subject: 'ELA', grade: '5', standard: { name: 'Use commas' }, studentLines: ['Student 1: level 1 of 4'],
            mistakes: [{ question: 'Q?', correctAnswer: 'yes', choices: [{ text: 'no', count: 2 }], typedWrong: 0 }]
        }
    });
    assert.match(prompt, /Student 1: level 1 of 4/);
    assert.match(prompt, /Wrong answer chosen by 2: no/);
    assert.match(prompt, /Arabic/);
});

test('students who still have this practice start unticked; students who left the class are dropped', () => {
    const choices = toStudentChoices({
        students: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
        preview: { students: [{ id: 'a', hasAccount: true, openPracticeSince: null }, { id: 'b', hasAccount: false, openPracticeSince: '2026-12-20' }] }
    });
    assert.deepEqual(choices.map((student) => [student.id, student.ticked]), [['a', true], ['b', false]]);
});

test('Send says what is missing', () => {
    const [practiced, checked] = toEntries(many(2), 'ready');
    const ready = { tickedCount: 1, practice: [practiced], check: [checked], wantsCheck: true, blocked: '', checkBlocked: '' };
    assert.equal(sendProblem(ready), '');
    assert.equal(sendProblem({ ...ready, tickedCount: 0 }), 'chooseStudent');
    assert.equal(sendProblem({ ...ready, blocked: 'editing' }), 'editing');
    assert.equal(sendProblem({ ...ready, practice: [] }), 'addQuestions');
    assert.equal(sendProblem({ ...ready, check: [] }), 'addCheckQuestions');
    assert.equal(sendProblem({ ...ready, check: [], wantsCheck: false, checkBlocked: 'editing' }), '');
    assert.equal(sendProblem({ ...ready, practice: Array(21).fill(practiced) }), 'tooMany');
    assert.equal(sendProblem({ ...ready, check: [checked, practiced] }), 'repeated');
    assert.equal(sendProblem({ ...ready, check: [practiced], wantsCheck: false }), '');
});

test('defaults: next week, the language of the subject, and one student means individual', () => {
    assert.equal(defaultDueDate(new Date(2026, 11, 28)), '2027-01-04');
    assert.deepEqual([defaultLanguage('Arabic'), defaultLanguage('English')], ['ar', 'en']);
    assert.equal(decisionFor({ suggested: 'whole_class', studentCount: 1 }), 'individual');
    assert.equal(decisionFor({ suggested: 'whole_class', studentCount: 9 }), 'whole_class');
});

test('a ready question becomes a worked example with its answer in words', () => {
    const t = (key, { answer }) => `Answer: ${answer}`;
    assert.equal(exampleText({
        questionText: 'I ran ___ I was late.',
        options: [{ label: 'A', text: 'under' }, { label: 'B', text: 'but' }],
        correctAnswer: 'B',
        explanation: '“But” joins two different ideas.'
    }, t), 'I ran ___ I was late.\nA. under\nB. but\nAnswer: but\n“But” joins two different ideas.');
    assert.equal(exampleText({ questionText: 'A cat is a noun.', options: [], correctAnswer: 'True' }, t), 'A cat is a noun.\nAnswer: True');
    assert.equal(exampleText(null, t), '');
});

test('questions asked aloud leave the first new ones for the quiz, and take known and short ones first', () => {
    const [known, reading, plain] = [choiceQuestion('Known'), { ...choiceQuestion('Reading'), passageText: 'A text' }, choiceQuestion('Plain')];
    const aloud = (questions, seen) => texts(pickAloud({ questions, quizCount: 5, seen: seenTexts(seen || []) }));
    assert.deepEqual(aloud([known, ...many(5), reading, plain], ['Known']), ['Known', 'Plain', 'Reading']);
    assert.deepEqual(aloud(many(12)), ['Q6', 'Q7', 'Q8', 'Q9']);
    // With only enough for the quiz, nothing is spent on asking aloud.
    assert.deepEqual(aloud(many(5)), []);
});

test('the quiz window ticks who is ready and leaves out only the students at the limit', () => {
    const preview = {
        students: [
            { id: 's1', hasAccount: true, openPracticeSince: null, quizLimitReached: true },
            { id: 's2', hasAccount: true, openPracticeSince: '2026-12-20', quizLimitReached: false },
            { id: 's3', hasAccount: false, openPracticeSince: null, quizLimitReached: false }
        ]
    };
    const students = [{ id: 's1', name: 'A', ticked: true }, { id: 's2', name: 'B', ticked: false }, { id: 's3', name: 'C' }];
    assert.deepEqual(toQuizChoices({ students, preview }).map((row) => [row.id, row.ticked, row.openPracticeSince]), [
        ['s2', false, null], ['s3', true, null]
    ]);
});

test('a refused quiz says why in plain words', () => {
    const refused = (code) => ({ response: { data: { code } } });
    assert.equal(sendErrorKey(refused('RESPOND_QUIZ_OPEN')), 'RESPOND_QUIZ_OPEN');
    assert.equal(sendErrorKey(refused('SOMETHING_ELSE')), 'other');
});
