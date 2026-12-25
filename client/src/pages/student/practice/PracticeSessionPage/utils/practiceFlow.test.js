import assert from 'node:assert/strict';
import test from 'node:test';
import { createPracticeFlow } from './practiceFlow.js';

const words = ['One', 'Two', 'Three', 'Four'];
const shown = (index) => ({ questionText: words[index], questionType: 'multiple_choice', options: [{ label: 'A', text: 'x' }, { label: 'B', text: 'y' }] });
const later = () => new Promise((resolve) => { setTimeout(resolve, 0); });
const refusal = (code) => Object.assign(new Error('refused'), { response: { data: { code } } });

/** A small server with the same rules: one answer per question, and it knows what comes next. */
const setUp = ({ limit = 4, previews = true, hidden = false, quiz = false, timed = false } = {}) => {
    const server = { answers: [], opened: 0, sent: [], fail: [], hold: false, waiting: [], served: [], saved: [], handedIn: 0, closed: false };
    const session = () => ({
        sessionType: quiz ? 'assessment' : 'practice', questionLimit: limit, questionsAnswered: server.answers.length,
        correctCount: hidden ? null : server.answers.filter((row) => row.answer === 'A').length,
        status: server.closed || server.answers.length >= limit ? 'completed' : 'active',
        timeRemainingSeconds: timed ? 60 : null
    });
    const view = () => {
        const index = server.answers.length;
        if (session().status !== 'active') return { status: 'session_complete', session: session(), resultsVisible: !hidden };
        return {
            status: 'question', question: { ...shown(index), attemptId: `t${index}` },
            upNext: previews && index + 1 < limit ? shown(index + 1) : null, session: session(), resultsVisible: !hidden
        };
    };
    server.view = view;
    const save = ({ attemptId, answer }) => {
        const index = server.answers.length;
        if (attemptId !== `t${index}`) throw refusal('ALREADY_ANSWERED');
        server.answers.push({ attemptId, answer });
        const isLast = server.answers.length >= limit;
        return {
            isCorrect: hidden ? null : answer === 'A', correctAnswer: hidden ? '' : 'A', correctAnswerDisplay: hidden ? null : 'A. x',
            explanation: hidden ? null : 'Why.', resultsVisible: !hidden, sessionComplete: isLast, session: session(), next: isLast ? null : view()
        };
    };
    const flow = createPracticeFlow({
        openQuestion: async () => { server.opened += 1; return view(); },
        sendAnswer: async (body) => {
            server.sent.push(body.attemptId);
            if (server.hold) await new Promise((resolve) => { server.waiting.push(resolve); });
            const problem = server.fail.shift();
            if (problem === 'lost') { save(body); throw new Error('network'); }
            if (problem) throw problem;
            return save(body);
        },
        handIn: async () => { server.handedIn += 1; return null; },
        onServed: (question) => server.served.push(question.attemptId),
        onSaved: (attemptId) => server.saved.push(attemptId)
    });
    return { flow, server, now: () => flow.getState() };
};

test('the next question opens at once, and the card follows when the answer is saved', async () => {
    const { flow, server, now } = setUp();
    await flow.open();
    assert.deepEqual([now().phase, now().number, now().total, now().question.attemptId], ['question', 1, 4, 't0']);
    server.hold = true;
    flow.submit('B');
    // No waiting: the same moment shows question 2 while answer 1 is on its way.
    assert.deepEqual([now().question.questionText, now().number, now().checking, now().locked], ['Two', 2, 1, false]);
    const { key } = now().question;
    server.waiting.shift()();
    await later();
    assert.deepEqual([now().card.kind, now().card.number, now().card.answer, now().checking], ['wrong', 1, 'A. x', null]);
    assert.deepEqual([now().question.key, now().question.attemptId], [key, 't1'], 'the question on the screen stays as it is');
    assert.deepEqual([server.opened, server.saved], [1, ['t0']]);
});

test('without a sure next question the page waits on the same question', async () => {
    const { flow, server, now } = setUp({ previews: false });
    await flow.open();
    server.hold = true;
    flow.submit('A');
    assert.deepEqual([now().question.questionText, now().locked, now().checking], ['One', true, 1]);
    server.waiting.shift()();
    await later();
    assert.deepEqual([now().question.questionText, now().locked, now().card.kind], ['Two', false, 'right']);
});

test('a double click sends one answer, and an early answer waits its turn', async () => {
    const { flow, server, now } = setUp();
    await flow.open();
    server.hold = true;
    flow.submit('A');
    flow.submit('B'); // question 2, answered before answer 1 is saved
    flow.submit('B');
    assert.deepEqual([server.sent, now().locked], [['t0'], true]);
    server.waiting.shift()();
    await later();
    assert.deepEqual(server.sent, ['t0', 't1']);
    assert.deepEqual([now().number, now().card.number, now().checking], [3, 1, 2]);
    server.waiting.shift()();
    await later();
    assert.deepEqual(server.answers.map((row) => row.answer), ['A', 'B']);
    assert.deepEqual([now().card.number, now().question.attemptId], [2, 't2']);
});

test('an answer that was not saved is kept, sent again as the same answer, and holds back later ones', async () => {
    const { flow, server, now } = setUp();
    await flow.open();
    server.fail = [new Error('network'), new Error('network')];
    flow.submit('A');
    await later();
    assert.deepEqual([now().unsaved, now().question.questionText, now().locked], [1, 'Two', false]);
    flow.submit('B'); // tries answer 1 again first
    await later();
    assert.deepEqual([server.sent, now().unsaved, now().locked], [['t0', 't0'], 1, true]);
    flow.retry();
    await later(); await later();
    assert.deepEqual(server.sent, ['t0', 't0', 't0', 't1']);
    assert.deepEqual(server.answers.map((row) => row.answer), ['A', 'B']);
});

test('a lost reply never counts twice: the page goes on from the server', async () => {
    const { flow, server, now } = setUp();
    await flow.open();
    server.fail = ['lost'];
    flow.submit('A');
    await later();
    assert.equal(now().unsaved, 1);
    flow.retry();
    await later(); await later();
    assert.equal(server.answers.length, 1);
    assert.deepEqual([now().card.kind, now().question.attemptId, now().number, now().locked], ['kept', 't1', 2, false]);
});

test('a second tab that is behind catches up', async () => {
    const { flow, server, now } = setUp();
    await flow.open();
    server.answers.push({ attemptId: 't0', answer: 'A' }, { attemptId: 't1', answer: 'A' });
    flow.submit('B');
    await later(); await later();
    assert.deepEqual([server.answers.length, now().question.questionText, now().number], [2, 'Three', 3]);
});

test('the server is right when its next question is another one', async () => {
    const { flow, server, now } = setUp();
    await flow.open();
    server.hold = true;
    flow.submit('A');
    flow.submit('B');
    words[1] = 'Two, changed by the teacher';
    server.waiting.shift()();
    await later();
    assert.deepEqual([now().question.questionText, now().locked, server.sent.length], ['Two, changed by the teacher', false, 1]);
    words[1] = 'Two';
});

test('the last answer ends on the done page with its card', async () => {
    const { flow, server, now } = setUp({ limit: 2 });
    await flow.open();
    flow.submit('A'); await later();
    flow.submit('B'); await later();
    const { phase, card, outcome } = now();
    assert.deepEqual([phase, card.kind, card.number], ['done', 'wrong', 2]);
    assert.deepEqual([outcome.right, outcome.answered, outcome.isQuiz], [1, 2, false]);
    assert.equal(server.handedIn, 0);
});

test('mastery ends a practice early', async () => {
    const { server } = setUp({ previews: false });
    const mastered = createPracticeFlow({
        openQuestion: async () => server.view(),
        sendAnswer: async () => ({
            isCorrect: true, newlyMastered: true, sessionComplete: false,
            session: { sessionType: 'practice', questionsAnswered: 4, correctCount: 4, status: 'active' },
            next: { status: 'mastered', session: null }
        })
    });
    await mastered.open();
    mastered.submit('A'); await later();
    const { phase, outcome } = mastered.getState();
    assert.deepEqual([phase, outcome.mastered, outcome.right, outcome.answered], ['done', true, 4, 4]);
});

test('hidden results: right and wrong answers leave the same card, and no score', async () => {
    const cards = [];
    for (const answer of ['A', 'B']) {
        const { flow, now } = setUp({ hidden: true, quiz: true, limit: 2 });
        await flow.open();
        flow.submit(answer); await later();
        cards.push({ ...now().card, value: null });
        flow.submit(answer); await later();
        assert.deepEqual([now().phase, now().outcome.right, now().outcome.resultsVisible], ['done', null, false]);
    }
    assert.deepEqual(cards[0], cards[1]);
    assert.equal(cards[0].kind, 'hidden');
});

test('the clock: time left is kept, and at the end the server closes the quiz', async () => {
    const { flow, server, now } = setUp({ timed: true, quiz: true });
    await flow.open();
    assert.ok(now().endsAt > Date.now());
    server.closed = true;
    flow.timeUp(); await later();
    assert.equal(now().phase, 'done');
});

test('an answer given as the time ends is still sent, without opening another question', async () => {
    const { flow, server, now } = setUp({ timed: true, quiz: true });
    await flow.open();
    server.hold = true;
    flow.submit('A', { isLast: true });
    assert.deepEqual([now().question.questionText, now().locked], ['One', true]);
});

test('a quiz that is all answered but still open is handed in by itself', async () => {
    let handedIn = 0;
    const flow = createPracticeFlow({
        openQuestion: async () => ({ status: 'session_complete', session: { sessionType: 'assessment', status: 'active', questionsAnswered: 2, correctCount: null }, resultsVisible: false }),
        sendAnswer: async () => ({}),
        handIn: async () => { handedIn += 1; return { resultsVisible: true, result: { score: 8, maxScore: 10 } }; }
    });
    await flow.open(); await later();
    assert.equal(handedIn, 1);
    assert.deepEqual(flow.getState().outcome.result, { score: 8, maxScore: 10 });
});

test('a question that does not load says so, and answers stay safe', async () => {
    for (const [code, phase] of [[undefined, 'failed'], ['PRACTICE_WITHDRAWN', 'withdrawn'], ['PRACTICE_CLOSED', 'closed'], ['SUPPORT_RECHECK_LOCKED', 'locked']]) {
        const asked = [];
        const flow = createPracticeFlow({ openQuestion: async (options) => { asked.push(options); throw refusal(code); }, sendAnswer: async () => ({}) });
        await flow.open();
        assert.equal(flow.getState().phase, phase);
        await flow.reload();
        // Trying again must not start the clock of a timed quiz.
        assert.deepEqual(asked, [{ startPage: true }, { startPage: true }]);
    }
});
