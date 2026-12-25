// What a student is told about a locked quick check. The server decides whether
// it is locked and whether the practice can be opened; this only shapes it.

const PRACTICE_PREFIX = /^\s*practice\s*:\s*/i;

// The sentence already says "practice", so the title must not say it again.
export const cleanPracticeTitle = (title) => String(title || '').replace(PRACTICE_PREFIX, '').trim();

export const getSupportLockView = (supportLock) => {
    if (!supportLock?.locked) return null;

    const practice = supportLock.practice || {};
    const done = Number(practice.questionsDone) || 0;
    const canOpen = Boolean(practice.canOpen && supportLock.practiceAssignmentId);

    return {
        canOpen,
        title: cleanPracticeTitle(practice.title),
        done,
        total: Number(practice.questionsTotal) || null,
        started: done > 0,
        practicePath: canOpen ? `/portal/practice/${supportLock.practiceAssignmentId}` : ''
    };
};
