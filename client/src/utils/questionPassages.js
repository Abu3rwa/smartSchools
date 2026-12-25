const text = (value) => String(value ?? '').trim();

const MENTIONS_TEXT = /\b(?:the|this) (?:text|passage)\b|\bparagraphs?\b|الفقرة|الفقرات|النص\b|(?:^|\s)النص(?:\s|$|[؟?.،])/i;

/**
 * True when a question sends the student to a text that it does not have. It is
 * only a warning: the teacher may read the text on paper.
 */
export const needsPassage = (question) =>
    !text(question?.passageText) &&
    [question?.questionText, question?.instruction].some((value) => MENTIONS_TEXT.test(text(value)));

/**
 * A file often holds a shared text once, and later rows only repeat its
 * passage_id. Every question with that id gets the same text and title.
 */
export const shareImportedPassages = (questions) => {
    const byId = new Map();
    for (const question of questions) {
        const id = text(question?.passageId);
        if (id && text(question.passageText) && !byId.has(id)) byId.set(id, question);
    }
    return questions.map((question) => {
        const source = byId.get(text(question?.passageId));
        if (!source || text(question.passageText)) return question;
        return {
            ...question,
            passageTitle: text(question.passageTitle) || source.passageTitle || '',
            passageText: source.passageText,
        };
    });
};
