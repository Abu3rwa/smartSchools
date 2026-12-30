import { answerInWords } from '../../../../../components/student/answers/answerText.js';
import { nextStepAfterAnswer, readFeedback } from '../../../../../utils/practiceFeedbackState.js';

// One student working through one practice or quiz. The next question opens at
// once, while the answer is still being saved behind it. Only one answer is
// ever on its way, and the server always has the last word.

const START = {
    phase: 'opening', // opening | ready | question | done | failed | closed | withdrawn | locked | updating
    question: null,
    number: 1,
    total: null,
    isQuiz: false,
    instructions: '',
    title: '',
    start: null,
    endsAt: null, // when the time of a timed quiz is over
    card: null,
    checking: null, // number of the answer on its way
    unsaved: null, // number of the answer that could not be saved
    locked: false, // the answer on the screen is given and waits
    supportLock: null,
    outcome: null
};

const PHASE_BY_CODE = {
    PRACTICE_WITHDRAWN: 'withdrawn',
    SUPPORT_RECHECK_LOCKED: 'locked',
    PRACTICE_CLOSED: 'closed'
};
// The server already has this answer, or can no longer take it.
const SETTLED_CODES = ['ALREADY_ANSWERED', 'SESSION_CLOSED'];

/** Two questions are the same when the student sees the same words and choices. */
export const signatureOf = (question) => JSON.stringify([
    question?.questionType,
    question?.questionText,
    (question?.options || []).map((option) => [option.label, option.text]),
    question?.matchingColumns || null,
    question?.orderingItems || null
]);

const errorOf = (error) => error?.response?.data || {};

export const createPracticeFlow = ({
    openQuestion,
    sendAnswer,
    handIn = async () => null,
    onServed = () => {},
    onSaved = () => {},
    now = () => Date.now()
}) => {
    let state = START;
    let upNext = null;
    let sending = null; // the answer on its way, or the one that failed
    let held = null; // the answer given before the previous one was saved
    let shownAt = now();
    let loading = false;
    let teacherReads = false; // an answer of this visit waits for the teacher
    const listeners = new Set();

    const set = (changes) => {
        state = { ...state, ...changes };
        listeners.forEach((listener) => listener());
    };

    const place = (question, number) => {
        const key = `${number}:${signatureOf(question)}`;
        if (key !== state.question?.key) shownAt = now();
        return { ...question, key };
    };

    const finish = ({ session, result, resultsVisible, status }) => {
        const isQuiz = state.isQuiz;
        held = null;
        const scored = resultsVisible !== false && Number(session?.questionsAnswered) > 0 && session.correctCount !== null;
        set({
            phase: 'done',
            checking: null,
            unsaved: null,
            locked: false,
            outcome: {
                isQuiz,
                timeUp: session?.status === 'expired',
                teacherReads,
                mastered: status === 'mastered',
                resultsVisible: resultsVisible !== false,
                result: result || null,
                right: scored ? session.correctCount : null,
                answered: scored ? session.questionsAnswered : null
            }
        });
        // Normally the last answer hands the quiz in. This is only for a quiz
        // whose questions are all answered while its session is still open.
        if (isQuiz && session?.status === 'active') {
            handIn().then((final) => {
                if (final?.resultsVisible && final.result) {
                    set({ outcome: { ...state.outcome, resultsVisible: true, result: final.result } });
                }
            }).catch(() => {});
        }
    };

    const apply = (data) => {
        const { session } = data;
        const info = {
            isQuiz: (data.assignment?.sessionType || session?.sessionType || (state.isQuiz ? 'assessment' : '')) === 'assessment',
            title: data.assignment?.title || state.title,
            instructions: data.assignmentInstructions || state.instructions,
            total: session?.questionLimit ?? state.total,
            checking: null
        };
        upNext = data.upNext || null;
        if (data.status === 'question' && data.question) {
            const number = Number(session?.questionsAnswered || 0) + 1;
            const question = place(data.question, number);
            // An answer given early counts only for the question it was given to.
            if (held && held.key !== question.key) held = null;
            onServed(question);
            set({ ...info, phase: 'question', question, number, endsAt: Number.isFinite(session?.timeRemainingSeconds) ? now() + session.timeRemainingSeconds * 1000 : null, locked: Boolean(held), start: null });
            if (held) {
                const answer = { ...held, attemptId: question.attemptId };
                held = null;
                post(answer, { keepCard: true });
            }
            return;
        }
        held = null;
        if (data.status === 'ready') set({ ...info, phase: 'ready', start: data.start, total: data.start?.questions ?? null });
        else if (data.status === 'practice_updating') set({ ...info, phase: 'updating' });
        else {
            set(info);
            finish(data);
        }
    };

    const load = async (options = {}) => {
        if (loading) return;
        loading = true;
        set(state.question ? { locked: true, unsaved: null } : { phase: 'opening' });
        try {
            const data = await openQuestion(options);
            loading = false;
            apply(data);
        } catch (error) {
            loading = false;
            const reply = errorOf(error);
            set({ phase: PHASE_BY_CODE[reply.code] || 'failed', supportLock: reply.data?.supportLock || null, checking: null });
        }
    };

    const post = async (answer, { keepCard = false } = {}) => {
        const { number } = answer;
        const preview = upNext;
        upNext = null;
        sending = answer;
        set({
            checking: number,
            unsaved: null,
            card: keepCard ? state.card : null,
            // Without a sure next question this one stays, closed, until the reply.
            ...(preview ? { question: place(preview, number + 1), number: number + 1, locked: false } : { locked: state.number === number || state.locked })
        });
        let reply;
        try {
            reply = await sendAnswer({
                attemptId: answer.attemptId,
                answer: answer.value,
                timeSpentSeconds: answer.seconds
            });
        } catch (error) {
            if (!SETTLED_CODES.includes(errorOf(error).code)) {
                set({ checking: null, unsaved: number });
                return;
            }
            sending = null;
            onSaved(answer.attemptId);
            set({ card: { kind: 'kept', number }, checking: null });
            await load();
            return;
        }
        sending = null;
        onSaved(answer.attemptId);
        const card = readFeedback(reply, number);
        if (card.kind === 'teacher') teacherReads = true;
        const key = reply.resultsVisible === false ? '' : reply.correctAnswer || '';
        const parts = reply.resultsVisible === false ? [] : reply.answerParts || [];
        if (card.answer) card.answer = answerInWords(answer.question, key, card.answer);
        set({ checking: null, card: { ...card, question: answer.question, value: answer.value, key, parts } });
        const step = nextStepAfterAnswer(reply);
        if (step === 'done') finish(reply);
        else if (step === 'load') await load();
        else apply({ ...reply.next, session: reply.next.session || reply.session, result: reply.next.result || reply.result });
    };

    const retry = () => {
        if (sending && state.unsaved !== null) post(sending, { keepCard: true });
    };

    /** `isLast` is for an answer that is sent because the time is up. */
    const submit = (value, { isLast = false } = {}) => {
        if (state.phase !== 'question' || state.locked || loading || !state.question) return;
        const { key, attemptId, ...question } = state.question;
        const answer = {
            key, attemptId, value, question,
            number: state.number,
            seconds: Math.max(0, Math.round((now() - shownAt) / 1000))
        };
        if (sending) {
            held = answer;
            set({ locked: true });
            retry();
            return;
        }
        if (isLast) upNext = null;
        post(answer);
    };

    return {
        getState: () => state,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        open: () => load({ startPage: true }),
        begin: () => load(),
        reload: () => load(state.question ? {} : { startPage: true }),
        retry,
        submit,
        /** The clock ended with nothing to send: the server closes the session. */
        timeUp: () => {
            if (state.phase === 'question' && !sending) load();
        }
    };
};
