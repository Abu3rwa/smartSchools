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
