import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { STEPS, canTakeQuiz, coveredIds, markingLink, progressLine, roundStage, waitingForQuiz } from './supportSteps.js';

const texts = (language, file) => JSON.parse(readFileSync(new URL(`../i18n/locales/${language}/${file}.json`, import.meta.url)));
const round = (...steps) => ({
    studentIds: steps.map((_, index) => `s${index}`),
    outcomes: { students: steps.map((step, index) => ({ studentId: `s${index}`, step, hadHelp: true })) }
});

test('the line says Helped, Quiz, Done, and only a passed quiz fills the last point', () => {
    const states = (step) => progressLine(step).map(({ state }) => state);
    assert.deepEqual(progressLine('done').map(({ point }) => point), ['helped', 'quiz', 'done']);
    assert.deepEqual(states('done'), ['done', 'done', 'done']);
    assert.deepEqual(states('quiz_not_passed'), ['done', 'missed', 'next']);
    assert.deepEqual(states(null), ['next', 'next', 'next']);
    for (const step of Object.values(STEPS).filter((value) => value !== STEPS.DONE)) {
        assert.notEqual(states(step)[2], 'done', step);
    }
});

test('a Done student is no longer covered by the round; without numbers everyone is', () => {
    assert.deepEqual(coveredIds(round('done', 'quiz_sent')), ['s1']);
    assert.deepEqual(coveredIds({ studentIds: ['s0', 's1'], outcomes: null }), ['s0', 's1']);
});

test('a second quiz waits until the first is finished and marked', () => {
    const ids = canTakeQuiz(round('ready_for_quiz', 'quiz_sent', 'waiting_for_marking', 'quiz_not_passed', 'done')).map(({ studentId }) => studentId);
    assert.deepEqual(ids, ['s0', 's3']);
    const [notHelped] = round('practice_sent').outcomes.students;
    assert.deepEqual(canTakeQuiz({ outcomes: { students: [{ ...notHelped, hadHelp: false }] } }), []);
});

test('a student helped by a lesson is offered the report quiz, like one who is ready for it', () => {
    const steps = ['helped', 'ready_for_quiz', 'practice_sent', 'quiz_not_passed', 'quiz_sent', 'done'];
    assert.deepEqual(waitingForQuiz(round(...steps)).map(({ studentId }) => studentId), ['s0', 's1']);
});

test('Mark opens the results of that quiz', () => {
    assert.equal(markingLink({ sourceId: 'q1' }), '/portal/standards/assign?results=q1');
});

test('the dashboard and Academic Excellence use the same words for every step and stage', () => {
    for (const language of ['en', 'ar']) {
        const { steps } = texts(language, 'respond').progress;
        const { responses } = texts(language, 'curriculumLoop');
        const { status } = texts(language, 'dashboard').teacherDashboard.improvement.support;
        for (const step of Object.values(STEPS)) assert.equal(responses.steps[step], steps[step], step);
        const stages = ['unknown', roundStage({ outcomes: { readyToClose: true } }), ...Object.values(STEPS).map((step) => roundStage(round(step)))];
        for (const stage of stages) {
            assert.ok(status[stage], stage);
            assert.equal(responses.stage[stage], status[stage], stage);
        }
    }
});
