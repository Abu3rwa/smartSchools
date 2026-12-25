const text = (value) => String(value ?? '').trim();

const MENTIONS_TEXT = /\b(?:the|this) (?:text|passage|story|poem|article|excerpt|extract)\b|\bparagraphs?\b|الفقرة|الفقرات|(?:^|\s)(?:النص|القصة|القصيدة)(?:\s|$|[؟?.،])/i;

/**
 * True when a question sends the student to a text that it does not have. It is
 * only a warning: the teacher may read the text on paper.
 */
export const needsPassage = (question) =>
    !text(question?.passageText) &&
    (Boolean(text(question?.passageId)) ||
        [question?.questionText, question?.instruction].some((value) => MENTIONS_TEXT.test(text(value))));

/**
 * A file often holds a shared text once, and later rows only repeat its
 * passage_id. Every question with that id gets the same text and title. A text
 * without an id gets one, and the same text always gets the same one.
 */
export const shareImportedPassages = (questions) => {
    const byId = new Map();
    const idByText = new Map();
    for (const question of questions) {
        const id = text(question?.passageId);
        const passage = text(question?.passageText);
        if (!id || !passage) continue;
        if (!byId.has(id)) byId.set(id, question);
        if (!idByText.has(passage)) idByText.set(passage, id);
    }
    let number = 0;
    const idFor = (passage) => {
        if (!idByText.has(passage)) {
            do number += 1; while (byId.has(`text-${number}`));
            idByText.set(passage, `text-${number}`);
        }
        return idByText.get(passage);
    };
    return questions.map((question) => {
        const passage = text(question?.passageText);
        if (passage) return text(question.passageId) ? question : { ...question, passageId: idFor(passage) };
        const source = byId.get(text(question?.passageId));
        if (!source) return question;
        return {
            ...question,
            passageTitle: text(question.passageTitle) || source.passageTitle || '',
            passageText: source.passageText,
        };
    });
};
