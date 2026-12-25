import { questionKey } from './questionQuality.js';

/**
 * One rule for "is this the same question?". Matching items often share the text
 * "Match each word...", so the text, the passage and the answer content must all
 * be the same. Used when a pool is saved, served and reported.
 */

const LEGACY_OPTION_SUFFIX = /\s*\((?:choice|option)\s*[a-z]?\s*\d+\)\s*$/i;

const list = (value) => (Array.isArray(value) ? value : []);
// Capital letters are kept: they can be the only difference between two choices.
const words = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const optionTexts = (question) => {
    const texts = list(question?.options)
        .map((option) => words(option && typeof option === 'object' ? option.text : option).replace(LEGACY_OPTION_SUFFIX, ''))
        .filter(Boolean);
    // A served multiple choice question is shuffled and holds at most four choices.
    const shown = question?.questionType === 'multiple_choice' ? texts.slice(0, 4) : texts;
    return [...new Set(shown)].sort();
};

const answerContent = (question) => {
    switch (question?.questionType) {
        case 'matching':
            return list(question.matchingPairs).map((pair) => [words(pair?.left), words(pair?.right)]);
        case 'ordering':
            return list(question.orderingItems).map((item) => words(item?.text));
        case 'fill_in_blank':
            return list(question.blanks).map((blank) => list(blank?.accepts).map(words));
        case 'true_false':
            return words(question.correctAnswer).toLowerCase();
        default:
            return optionTexts(question);
    }
};

const contentKey = (question) => JSON.stringify([
    question?.questionType || '',
    questionKey(question?.questionText),
    answerContent(question)
]);

const passageKey = (question) => questionKey(question?.passageSnapshot?.text || question?.passageText || question?.passageId);

const identityKey = (question) => `${contentKey(question)}|${passageKey(question)}`;

/** Keeps the first copy of each question, in order. */
export const uniqueQuestions = (questions) => {
    const seen = new Set();
    return list(questions).filter((question) => {
        const key = identityKey(question);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

/**
 * True when a stored attempt asked this pool question. The content is compared
 * for attempts older than questionId and for pools saved again with new ids.
 */
export const wasAskedIn = (question, attempt) => {
    if (attempt?.questionId && question?._id && String(attempt.questionId) === String(question._id)) return true;
    if (contentKey(question) !== contentKey(attempt)) return false;
    const servedPassage = passageKey(attempt);
    return !servedPassage || servedPassage === passageKey(question);
};
