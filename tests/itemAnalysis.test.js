import assert from 'node:assert/strict';
import test from 'node:test';

import { analyseItems } from '../services/curriculumLoop/decisions/itemAnalysis.js';

const questionRow = (standardId, questions) => ({
    standardId,
    precision: 'question',
    questions
});

test('questions with fewer than three answers are dropped', () => {
    const rows = [
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: true, chosenOption: null }])
    ];
    assert.deepEqual(analyseItems({ evidenceRows: rows, standardId: 'std-1' }), []);
});

test('exactly three answers is enough and the most-chosen wrong option is reported', () => {
    const rows = [
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: true, chosenOption: null }])
    ];
    const [item] = analyseItems({ evidenceRows: rows, standardId: 'std-1' });
    assert.equal(item.questionKey, 'Q1');
    assert.equal(item.answers, 3);
    assert.equal(item.incorrect, 2);
    assert.equal(item.incorrectPercent, 66.67);
    assert.deepEqual(item.mostChosenWrong, { chosenOption: 'A', count: 2 });
});

test('items are sorted by share incorrect', () => {
    const rows = [
        questionRow('std-1', [
            { questionKey: 'Easy', isCorrect: true, chosenOption: null },
            { questionKey: 'Hard', isCorrect: false, chosenOption: 'B' }
        ]),
        questionRow('std-1', [
            { questionKey: 'Easy', isCorrect: true, chosenOption: null },
            { questionKey: 'Hard', isCorrect: false, chosenOption: 'B' }
        ]),
        questionRow('std-1', [
            { questionKey: 'Easy', isCorrect: false, chosenOption: 'C' },
            { questionKey: 'Hard', isCorrect: false, chosenOption: 'B' }
        ])
    ];
    const items = analyseItems({ evidenceRows: rows, standardId: 'std-1' });
    assert.deepEqual(items.map((item) => item.questionKey), ['Hard', 'Easy']);
});

test('ties on a wrong option are broken by option label', () => {
    const rows = [
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'D' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'B' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: true, chosenOption: null }])
    ];
    const [item] = analyseItems({ evidenceRows: rows, standardId: 'std-1' });
    assert.deepEqual(item.mostChosenWrong, { chosenOption: 'B', count: 1 });
});

test('other standards and non-question rows are ignored', () => {
    const rows = [
        questionRow('std-2', [
            { questionKey: 'Q1', isCorrect: false, chosenOption: 'A' },
            { questionKey: 'Q1', isCorrect: false, chosenOption: 'A' },
            { questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }
        ]),
        { standardId: 'std-1', precision: 'whole_assessment', questions: [
            { questionKey: 'Q9', isCorrect: false, chosenOption: 'A' },
            { questionKey: 'Q9', isCorrect: false, chosenOption: 'A' },
            { questionKey: 'Q9', isCorrect: false, chosenOption: 'A' }
        ] }
    ];
    assert.deepEqual(analyseItems({ evidenceRows: rows, standardId: 'std-1' }), []);
});

test('display metadata from the evidence rows is carried onto the item', () => {
    const rows = [
        { ...questionRow('std-1', [{
            questionKey: 'q4',
            isCorrect: false,
            chosenOption: 'tried',
            questionText: 'My brother {{b1}} (try) his best.',
            questionType: 'fill_in_blank',
            questionNumber: 4,
            blanks: ['b1']
        }]), studentId: 'stu-1' },
        { ...questionRow('std-1', [{
            questionKey: 'q4',
            isCorrect: false,
            chosenOption: 'try',
            questionText: 'My brother {{b1}} (try) his best.',
            questionType: 'fill_in_blank',
            questionNumber: 4,
            blanks: ['b1'],
            options: [{ label: 'A', text: 'try' }, { label: 'B', text: 'tried' }]
        }]), studentId: 'stu-2' },
        { ...questionRow('std-1', [{
            questionKey: 'q4',
            isCorrect: true,
            chosenOption: 'tried'
        }]), studentId: 'stu-3' }
    ];
    const [item] = analyseItems({ evidenceRows: rows, standardId: 'std-1' });
    assert.equal(item.questionText, 'My brother {{b1}} (try) his best.');
    assert.equal(item.questionType, 'fill_in_blank');
    assert.equal(item.questionNumber, 4);
    assert.deepEqual(item.blanks, ['b1']);
    assert.deepEqual(item.options, [{ label: 'A', text: 'try' }, { label: 'B', text: 'tried' }]);
});

test('wrong student ids are collected once and only for wrong answers', () => {
    const rows = [
        { ...questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]), studentId: 'stu-1' },
        { ...questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]), studentId: 'stu-1' },
        { ...questionRow('std-1', [{ questionKey: 'Q1', isCorrect: true, chosenOption: null }]), studentId: 'stu-2' }
    ];
    const [item] = analyseItems({ evidenceRows: rows, standardId: 'std-1' });
    assert.deepEqual(item.wrongStudentIds, ['stu-1']);
});

test('the option breakdown covers every chosen answer, correct ones included', () => {
    const rows = [
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'B' }]),
        questionRow('std-1', [{ questionKey: 'Q1', isCorrect: true, chosenOption: 'C' }])
    ];
    const [item] = analyseItems({ evidenceRows: rows, standardId: 'std-1' });
    assert.deepEqual(item.optionBreakdown, [
        { option: 'A', count: 2, percent: 50 },
        { option: 'B', count: 1, percent: 25 },
        { option: 'C', count: 1, percent: 25 }
    ]);
});

test('wrong answer counts and evidence source types are carried on the item', () => {
    const rows = [
        { ...questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]), sourceType: 'in_app_quiz' },
        { ...questionRow('std-1', [{ questionKey: 'Q1', isCorrect: false, chosenOption: 'A' }]), sourceType: 'standards_test' },
        { ...questionRow('std-1', [{ questionKey: 'Q1', isCorrect: true, chosenOption: 'C' }]), sourceType: 'in_app_quiz' }
    ];
    const [item] = analyseItems({ evidenceRows: rows, standardId: 'std-1' });
    assert.deepEqual(item.wrongAnswers, [{ option: 'A', count: 2 }]);
    assert.deepEqual(item.sourceTypes.sort(), ['in_app_quiz', 'standards_test']);
});
