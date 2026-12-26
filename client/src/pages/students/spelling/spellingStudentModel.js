/**
 * Plain functions behind the student spelling pages, so the rules are tested
 * without a browser.
 */

export const MAX_MISTAKE_DOTS = 10;

export const isGradedQuiz = (session) => session?.assessmentType === 'retest-quiz';

export const isTestOpen = (session) => session?.status === 'in-progress';

/**
 * The retest words and the "Words to learn" card stay hidden while a test is
 * open, so a student cannot read the words they are being tested on.
 */
export const showWordsToLearn = (session) => !isTestOpen(session);

export const isSkippedAttempt = (attempt, mode) => attempt?.skipped === true || (
    mode === 'self-serve'
    && attempt?.skipped === undefined
    && !String(attempt?.studentInput ?? '').trim()
);

export const attemptState = (attempt, mode) => {
    if (isSkippedAttempt(attempt, mode)) return 'skipped';
    return attempt?.correct ? 'right' : 'wrong';
};

/**
 * Progress at the top of the test. A graded retest quiz has a fixed list, so it
 * shows "Word 3 of 10". Any other test ends when the mistakes run out: dots up
 * to 10 mistakes, a bar for more.
 */
export const testProgress = (session) => {
    const answered = Array.isArray(session?.attempts) ? session.attempts.length : 0;
    if (isGradedQuiz(session)) {
        const total = Array.isArray(session?.retestQuizItems) ? session.retestQuizItems.length : 0;
        const current = isTestOpen(session) ? Math.min(answered + 1, Math.max(total, 1)) : answered;
        return { kind: 'count', current, total, answered };
    }
    const allowed = Math.max(1, Number(session?.maxMistakesAllowed) || 3);
    const used = Math.min(Math.max(0, Number(session?.mistakeCount) || 0), allowed);
    return {
        kind: allowed <= MAX_MISTAKE_DOTS ? 'dots' : 'bar',
        allowed,
        used,
        left: allowed - used,
        answered,
        wordNumber: isTestOpen(session) ? answered + 1 : answered
    };
};

/** The "So far" card on the spelling home while a test is open. */
export const soFar = (session) => {
    const attempts = Array.isArray(session?.attempts) ? session.attempts : [];
    return {
        done: attempts.length,
        right: attempts.filter((attempt) => attempt.correct).length,
        progress: testProgress(session),
        // Right and wrong stay secret until a graded quiz ends.
        showRight: !isGradedQuiz(session)
    };
};

/**
 * "My words" during the test: newest first. A graded quiz shows no list until
 * its results.
 */
export const myWords = (session) => {
    if (!session || (isGradedQuiz(session) && isTestOpen(session))) return [];
    const attempts = Array.isArray(session.attempts) ? session.attempts : [];
    return [...attempts]
        .sort((first, second) => (Number(second.sequence) || 0) - (Number(first.sequence) || 0))
        .map((attempt) => {
            const state = attemptState(attempt, session.mode);
            const typed = String(attempt.studentInput ?? '').trim();
            return {
                key: String(attempt._id || attempt.sequence),
                word: attempt.wordSnapshot,
                state,
                typed: state === 'wrong' && session.mode === 'self-serve' ? typed : '',
                accepted: Boolean(attempt.correct && attempt.correctedAt && typed)
            };
        });
};

/** What the student sees after Check. */
export const checkedView = ({ session, checked }) => {
    if (!checked) return null;
    if (isGradedQuiz(session)) return { tone: 'saved', showWord: false };
    if (checked.skipped) return { tone: 'skipped', showWord: true };
    return { tone: checked.correct ? 'right' : 'wrong', showWord: !checked.correct };
};

/** Words to learn after a test: wrong and skipped words first, then the words the student knows. */
export const resultLists = (session) => {
    const attempts = Array.isArray(session?.attempts) ? session.attempts : [];
    const learn = [];
    const known = [];
    for (const attempt of attempts) {
        const state = attemptState(attempt, session?.mode);
        const typed = String(attempt.studentInput ?? '').trim();
        const entry = {
            key: String(attempt._id || attempt.sequence),
            word: attempt.wordSnapshot,
            state,
            typed: state === 'wrong' && session?.mode === 'self-serve' ? typed : ''
        };
        if (state === 'right') known.push(entry);
        else learn.push(entry);
    }
    return { learn, known, right: known.length, total: attempts.length };
};

const sameDay = (first, second) => first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();

/** A retest is due "today" when its day has come, or passed. */
export const retestDue = (dueAt, now = new Date()) => {
    const due = new Date(dueAt);
    if (Number.isNaN(due.getTime())) return { now: false, date: null };
    return { now: due <= now || sameDay(due, now), date: due };
};

/** The waiting retests: soonest first, each with its meaning when the word list has one. */
export const wordsToLearn = (retests, now = new Date()) => (Array.isArray(retests) ? retests : [])
    .filter((retest) => retest?.wordSnapshot)
    .map((retest) => ({
        key: String(retest._id || retest.wordSnapshot),
        word: retest.wordSnapshot,
        meaning: String(retest.definition || '').trim(),
        ...retestDue(retest.dueAt, now)
    }))
    .sort((first, second) => (first.date?.getTime() || 0) - (second.date?.getTime() || 0));

/** One row of "My past tests". */
export const pastTest = (entry) => {
    const attempts = Array.isArray(entry?.attempts) ? entry.attempts : [];
    let right = 0;
    let wrong = 0;
    let skipped = 0;
    for (const attempt of attempts) {
        const state = attemptState(attempt, entry.mode);
        if (state === 'right') right += 1;
        else if (state === 'wrong') wrong += 1;
        else skipped += 1;
    }
    const total = right + wrong + skipped;
    const quiz = isGradedQuiz(entry);
    return {
        key: String(entry?._id),
        quiz,
        quizScore: quiz && attempts.length ? Math.round((right / attempts.length) * 100) : null,
        grade: entry?.curriculumGrade || null,
        week: entry?.curriculumWeek || null,
        date: entry?.startedAt || entry?.completedAt || null,
        right,
        wrong,
        skipped,
        rightShare: total ? right / total : 0
    };
};

/** Past tests are the ones that are over; the open test sits at the top of the page. */
export const pastTests = (history) => (Array.isArray(history) ? history : [])
    .filter((entry) => entry && entry.status !== 'in-progress' && entry.status !== 'scheduled');
