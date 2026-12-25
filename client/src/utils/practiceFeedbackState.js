// What the page does and says after an answer. Pure, so it can be tested
// without the app's API layer.

const text = (value) => String(value ?? '').trim();

/** Where the page goes: the next question opens by itself. */
export const nextStepAfterAnswer = (reply = {}) => {
    if (reply.sessionComplete) return 'done';
    if (reply.next) return 'next';
    // The answer is saved, but the next question did not come with it.
    return 'load';
};

/**
 * The card about the previous answer. While results are hidden every answer
 * gets the same card, so it can never show if the answer was right.
 */
export const readFeedback = (reply = {}, number) => {
    if (reply.resultsVisible === false) return { kind: 'hidden', number };
    if (reply.requiresTeacherReview) return { kind: 'teacher', number };
    const explanation = text(reply.explanation) || text(reply.feedbackParts?.explanation);
    if (reply.isCorrect) return { kind: 'right', number, explanation };
    return {
        kind: reply.partlyRight ? 'partly' : 'wrong',
        number,
        answer: text(reply.correctAnswerDisplay) || text(reply.correctAnswer),
        explanation
    };
};

/** The question can be looked at again only when its result may be seen. */
export const canLookBack = (card) => ['right', 'partly', 'wrong'].includes(card?.kind);
