import test from 'node:test';
import assert from 'node:assert/strict';

import ClassworkSelfCheck from '../models/ClassworkSelfCheck.js';
import ClassworkSelfCheckResponse from '../models/ClassworkSelfCheckResponse.js';
import { collect as collectClassworkChecks } from '../services/reportEvidence/classworkChecks.js';
import { endOfDayInTimeZone, startOfDayInTimeZone } from '../services/reportEvidence/dateRange.js';

const SCHOOL = 'a'.repeat(24);
const STUDENT = 'e'.repeat(24);
const CLASS = 'f'.repeat(24);
const SUBJECT = 'c'.repeat(24);

const chain = (value) => {
    const q = {
        select: () => q,
        sort: () => q,
        lean: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
    };
    return q;
};

const RULES = [
    { id: 'focus', label: 'Active participation', value: 2, direction: 'positive' },
    { id: 'on-time', label: 'Completed classwork on time', value: 4, direction: 'positive' },
    { id: 'off-task', label: 'Off-task', value: -1, direction: 'negative' }
];

const check = (id, extra = {}) => ({
    _id: id,
    school: SCHOOL,
    class: CLASS,
    date: new Date('2026-11-10T00:00:00.000Z'),
    maxMarks: 5,
    rules: RULES,
    ...extra
});

const response = (checkId, selectedRuleIds, extra = {}) => ({
    _id: `resp-${checkId}`,
    school: SCHOOL,
    student: STUDENT,
    check: checkId,
    selectedRuleIds,
    ...extra
});

const baseParams = {
    schoolId: SCHOOL,
    studentId: STUDENT,
    classId: CLASS,
    startDate: new Date('2026-11-01T00:00:00.000Z'),
    endDate: new Date('2026-11-30T00:00:00.000Z'),
    timeZone: 'Africa/Khartoum'
};

test('lesson checks need a class: without one the collector refuses instead of mixing classes', async () => {
    await assert.rejects(
        collectClassworkChecks({ ...baseParams, classId: undefined }),
        /need a class/i
    );
});

test('a period with no lesson checks is reported as no data, never as a zero score', async (t) => {
    t.mock.method(ClassworkSelfCheck, 'find', () => chain([]));

    const result = await collectClassworkChecks(baseParams);

    assert.equal(result.available, false);
    assert.equal(result.recordCount, 0);
    assert.deepEqual(result.metrics, {});
    assert.deepEqual(result.facts, []);
});

test('checks run but none answered still says "0 of N", not "no records"', async (t) => {
    t.mock.method(ClassworkSelfCheck, 'find', () => chain([
        check('check-1'),
        check('check-2')
    ]));
    t.mock.method(ClassworkSelfCheckResponse, 'find', () => chain([]));

    const result = await collectClassworkChecks(baseParams);

    assert.equal(result.available, true);
    assert.equal(result.recordCount, 0);
    assert.equal(result.metrics.checksRun, 2);
    assert.equal(result.metrics.checksSubmitted, 0);
    assert.equal(result.metrics.participationRate, 0);
    assert.equal(result.metrics.averageScorePct, null);
    assert.deepEqual(result.facts, ['Completed lesson checks: 0 of 2 (0%).']);
});

test('submitted checks report participation, average score and the rules met or flagged', async (t) => {
    t.mock.method(ClassworkSelfCheck, 'find', () => chain([
        check('check-1'),
        check('check-2')
    ]));
    t.mock.method(ClassworkSelfCheckResponse, 'find', () => chain([
        response('check-1', ['focus']),              // 2 of 5
        response('check-2', ['focus', 'off-task'])   // 1 of 5
    ]));

    const result = await collectClassworkChecks(baseParams);

    assert.equal(result.available, true);
    assert.equal(result.recordCount, 2);
    assert.equal(result.metrics.checksRun, 2);
    assert.equal(result.metrics.checksSubmitted, 2);
    assert.equal(result.metrics.participationRate, 100);
    assert.equal(result.metrics.averageScorePct, 30);
    assert.ok(result.facts.includes('Average lesson check score: 30%.'));
    assert.ok(result.facts.includes('Most often met: Active participation.'));
    assert.ok(result.facts.includes('Most often marked for attention: Off-task.'));
    assert.equal(result.trend, 'insufficient_data');
});

test('four submitted checks show the direction of the score trend', async (t) => {
    t.mock.method(ClassworkSelfCheck, 'find', () => chain([
        check('check-1'),
        check('check-2'),
        check('check-3'),
        check('check-4')
    ]));
    t.mock.method(ClassworkSelfCheckResponse, 'find', () => chain([
        response('check-1', []),                     // 0 of 5
        response('check-2', ['focus']),              // 2 of 5
        response('check-3', ['on-time', 'focus']),   // 5 of 5 (capped)
        response('check-4', ['on-time'])             // 4 of 5
    ]));

    const result = await collectClassworkChecks(baseParams);

    assert.equal(result.metrics.averageScorePct, 55);
    assert.equal(result.trend, 'improving');
});

test('queries stay inside the school, class, subject and the school-clock day window', async (t) => {
    const calls = {};
    t.mock.method(ClassworkSelfCheck, 'find', (query) => {
        calls.checkQuery = query;
        return chain([check('check-1')]);
    });
    t.mock.method(ClassworkSelfCheckResponse, 'find', (query) => {
        calls.responseQuery = query;
        return chain([]);
    });

    await collectClassworkChecks({ ...baseParams, subjectId: SUBJECT });

    assert.equal(calls.checkQuery.school, SCHOOL);
    assert.equal(calls.checkQuery.class, CLASS);
    assert.equal(calls.checkQuery.subject, SUBJECT);
    assert.equal(
        calls.checkQuery.date.$gte.getTime(),
        startOfDayInTimeZone(baseParams.startDate, 'Africa/Khartoum').getTime()
    );
    assert.equal(
        calls.checkQuery.date.$lte.getTime(),
        endOfDayInTimeZone(baseParams.endDate, 'Africa/Khartoum').getTime()
    );

    assert.equal(calls.responseQuery.school, SCHOOL);
    assert.equal(calls.responseQuery.student, STUDENT);
    assert.deepEqual(calls.responseQuery.check.$in, ['check-1']);
});

test('without a subject the check query is not narrowed to one subject', async (t) => {
    let captured;
    t.mock.method(ClassworkSelfCheck, 'find', (query) => {
        captured = query;
        return chain([]);
    });

    await collectClassworkChecks(baseParams);

    assert.equal('subject' in captured, false);
});
