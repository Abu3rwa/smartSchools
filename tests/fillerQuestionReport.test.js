import test from 'node:test';
import assert from 'node:assert/strict';

import { applyFillerCleanUp, buildFillerReport } from '../services/fillerQuestionReport.js';

const CODE = 'ELA.5.L.1.A';
let nextId = 0;
const question = (questionText, extra = {}) => ({
    _id: `q${(nextId += 1)}`, questionText, questionType: 'short_answer', correctAnswer: 'and', options: [], ...extra
});
const filler = () => question(`Choose the best evidence-based interpretation of ${CODE}: Conjunctions.`);

const query = (rows) => {
    const chain = { select: () => chain, lean: () => chain, then: (resolve) => resolve(rows) };
    chain.cursor = () => rows;
    return chain;
};

const setUp = () => {
    const good = question('Which word joins the two ideas?');
    const pools = [
        { _id: 'pool-practice', assignment: 'practice', currentVersion: 3, status: 'published', questions: [filler(), good, { ...good, _id: 'copy' }] },
        { _id: 'pool-test', assignment: 'test', currentVersion: 1, status: 'published', questions: [filler(), question('Another good one?')] },
        { _id: 'pool-only-filler', assignment: 'only-filler', currentVersion: 1, status: 'published', questions: [filler()] },
        { _id: 'pool-clean', assignment: 'clean', currentVersion: 1, status: 'published', questions: [question('All good?')] }
    ];
    const assignments = pools.map(({ assignment }) => ({
        _id: assignment, title: `Title of ${assignment}`, standard: 'standard', class: 'class',
        practiceConfig: { sessionType: assignment === 'test' ? 'assessment' : 'practice' }
    }));
    const writes = [];
    const refuse = (name) => new Proxy({}, { get: (_target, method) => () => { throw new Error(`${name}.${String(method)} must not run`); } });
    const models = {
        School: { find: () => query([{ _id: 'school', name: 'AMLY' }]) },
        StandardQuestionPool: {
            find: () => query(pools),
            updateOne: async (filter, update) => { writes.push({ filter, update }); return { modifiedCount: 1 }; }
        },
        StandardAssignment: { find: () => query(assignments) },
        Standard: { find: () => query([{ _id: 'standard', code: CODE, name: 'Conjunctions' }]) },
        Class: { find: () => query([{ _id: 'class', name: '5-R' }]) },
        PracticeAttempt: {
            find: () => query([{ assignment: 'practice', ...filler() }, { assignment: 'practice', ...good }, { assignment: 'test', ...filler() }])
        }
    };
    return { models, writes, refuse };
};

test('the report counts filler, usable questions, copies and answers on filler, and writes nothing', async () => {
    const { models, writes } = setUp();
    const [school] = await buildFillerReport({ models });

    assert.equal(school.schoolName, 'AMLY');
    assert.deepEqual(school.rows.map(({ title, className, isAssessment, fillerCount, usableCount, duplicateCount, fillerAnswerCount }) => (
        [title, className, isAssessment, fillerCount, usableCount, duplicateCount, fillerAnswerCount]
    )), [
        ['Title of practice', '5-R', false, 1, 1, 1, 1],
        ['Title of test', '5-R', true, 1, 1, 0, 1],
        ['Title of only-filler', '5-R', false, 1, 0, 0, 0]
    ]);
    assert.deepEqual(writes, []);
});

test('the clean-up touches practice pools only, never empties one and never touches attempts', async () => {
    const { models, writes, refuse } = setUp();
    const report = await buildFillerReport({ models });
    const results = await applyFillerCleanUp({
        report, models: { ...models, PracticeAttempt: refuse('PracticeAttempt') }
    });

    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].filter, { _id: 'pool-practice', currentVersion: 3 });
    assert.deepEqual(
        writes[0].update.$pull.questions._id.$in,
        report[0].rows[0].removed.map((entry) => entry._id)
    );
    assert.equal(writes[0].update.$set.generatedQuestionCount, 1);
    assert.deepEqual(results.map((row) => row.outcome), [
        'cleaned', 'assessment, left for the teacher', 'no good question would be left'
    ]);
});
