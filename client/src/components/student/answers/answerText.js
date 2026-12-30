// Turns saved answers into what a student reads: words instead of option
// letters or codes, and a time in minutes and seconds. Used by the practice
// answers and by the marked quiz of an assignment. Plain functions, so the
// rules are tested without a browser.

const text = (value) => String(value ?? '').trim();
const same = (first, second) => text(first).toLowerCase() === text(second).toLowerCase();

const CHOICE_TYPES = ['multiple_choice', 'true_false', 'multiple_select'];
const NOTHING = '—';
const BLANK_TOKEN = /\{\{\s*(?:blank:)?\s*([A-Za-z0-9_-]+)\s*\}\}/g;

// The marking counts the parts: "You matched 1 of 3 pairs."
const PART_RIGHT = /^You (?:matched|placed|filled|selected) [1-9]\d* of \d+/;

/** The teacher still has to read this answer. */
export const isWaiting = (item) => item?.status === 'pending_review';
const isUnmarked = (item) => isWaiting(item) || typeof item?.isCorrect !== 'boolean';

/** 'right', 'partly', 'none' (no answer), 'again' (not right) or 'waiting' (no mark yet). */
export const answerState = (item) => {
    if (isUnmarked(item)) return 'waiting';
    if (item.isCorrect) return 'right';
    if (!text(item.studentAnswer)) return 'none';
    return PART_RIGHT.test(text(item.feedback)) ? 'partly' : 'again';
};

const optionsOf = (item) => (Array.isArray(item?.options) ? item.options : []).filter((option) => text(option?.text));

/** The same order as the marking: the letter first, then the words, then "C. words". */
const findOption = (options, value) => {
    const wanted = text(value);
    if (!wanted) return null;
    const leading = wanted.match(/^([A-Za-z])[).:]\s*\S/)?.[1];
    return options.find((option) => same(option.label, wanted))
        || options.find((option) => same(option.text, wanted))
        || (leading && options.find((option) => same(option.label, leading)))
        || null;
};

/** Several choices are saved as "A | C". An older answer can have commas. */
const findOptions = (item, value) => {
    const options = optionsOf(item);
    const whole = findOption(options, value);
    if (whole) return [whole];
    if (item.questionType !== 'multiple_select') return [];
    for (const separator of ['|', /[,;]/]) {
        const parts = text(value).split(separator).filter((part) => part.trim());
        const found = parts.map((part) => findOption(options, part));
        if (found.length && found.every(Boolean)) return options.filter((option) => found.includes(option));
    }
    return [];
};

/**
 * Reads "dog = animal; rose = plant" back into parts. The names come from the
 * answer key, because the words themselves may hold a ";" or a "=".
 */
const readNamed = (value, names, sign) => {
    const source = text(value);
    const starts = names
        .map((name) => {
            const head = `${name}${sign}`;
            const at = source.startsWith(head) ? 0 : source.indexOf(`; ${head}`);
            return at < 0 ? null : { name, at, from: at + (at ? 2 : 0) + head.length };
        })
        .filter(Boolean)
        .sort((first, second) => first.at - second.at);
    if (!starts.length || starts[0].at !== 0) return null;
    return new Map(starts.map((start, index) => [
        start.name,
        source.slice(start.from, starts[index + 1]?.at).trim().replace(/^—$/, '')
    ]));
};

/** The answer key of a matching or fill in question: "name::answer|name::answer". */
const keyNames = (item) => text(item.correctAnswer).split('|')
    .filter((part) => part.includes('::'))
    .map((part) => part.slice(0, part.indexOf('::')).trim())
    .filter(Boolean);

const blankNames = (item) => [...new Set([
    ...[...text(item.questionText).matchAll(BLANK_TOKEN)].map((match) => match[1]),
    ...keyNames(item)
])];

const line = (value) => ({ kind: 'text', lines: [text(value)] });

const matchingWords = (item, value) => {
    // An answer the teacher has not read comes without its key.
    const names = keyNames(item).length
        ? keyNames(item)
        : text(value).split('; ').filter((part) => part.includes(' = ')).map((part) => part.slice(0, part.indexOf(' = ')));
    const pairs = readNamed(value, names, ' = ');
    if (!pairs) return line(value);
    return { kind: 'lines', lines: names.filter((name) => pairs.has(name)).map((name) => `${name} = ${pairs.get(name) || NOTHING}`) };
};

const blankWords = (item, value) => {
    const names = blankNames(item);
    const values = readNamed(value, names, ': ');
    if (!values) return line(value);
    const lines = names.map((name) => values.get(name) || NOTHING);
    return { kind: lines.length > 1 ? 'steps' : 'text', lines };
};

/** "A. red, C. blue" is an answer that came without its list of choices. */
const withoutLetters = (value) => {
    const parts = text(value).split(/, (?=[A-F]\. )/);
    if (!parts.every((part) => /^[A-F]\. \S/.test(part))) return line(value);
    return { kind: parts.length > 1 ? 'lines' : 'text', lines: parts.map((part) => part.slice(3)) };
};

/** One saved answer in words: { kind: 'text' | 'lines' | 'steps', lines }, or null when there is none. */
export const answerWords = (item, value) => {
    // An attempt without any key is saved with a dash.
    if (!text(value) || text(value) === NOTHING) return null;
    if (CHOICE_TYPES.includes(item.questionType)) {
        const found = findOptions(item, value);
        if (!found.length) return optionsOf(item).length ? line(value) : withoutLetters(value);
        return { kind: found.length > 1 ? 'lines' : 'text', lines: found.map((option) => text(option.text)) };
    }
    if (item.questionType === 'matching') return matchingWords(item, value);
    if (item.questionType === 'fill_in_blank') return blankWords(item, value);
    if (item.questionType === 'ordering') {
        const steps = text(value).split(' > ').map(text).filter(Boolean);
        return steps.length > 1 ? { kind: 'steps', lines: steps } : line(value);
    }
    return line(value);
};

export const studentWords = (item) => answerWords(item, item.studentAnswer);

/** The key "dog::animal|rose::plant" or "b1::has gone~went" in the words of an answer. */
const keyInWords = (item) => {
    const isBlank = item.questionType === 'fill_in_blank';
    return text(item.correctAnswer).split('|').filter((part) => part.includes('::')).map((part) => {
        const at = part.indexOf('::');
        const [name, answer] = [part.slice(0, at).trim(), part.slice(at + 2).trim()];
        return isBlank ? `${name}: ${answer.split('~')[0].trim()}` : `${name} = ${answer}`;
    }).join('; ');
};

/** Never for an answer without a mark. Null when there is no right answer to show in words. */
export const rightWords = (item) => {
    if (isUnmarked(item)) return null;
    // A choice is found by its letter. The other types send their answer in words beside the key.
    if (CHOICE_TYPES.includes(item.questionType) && findOptions(item, item.correctAnswer).length) {
        return answerWords(item, item.correctAnswer);
    }
    const shown = text(item.correctAnswerDisplay) || text(item.correctAnswer);
    // The key of an ordering question is a row of codes. A student never sees it.
    if (item.questionType === 'ordering' && !shown.includes(' > ')) return null;
    if (['matching', 'fill_in_blank'].includes(item.questionType) && shown.includes('::')) {
        return answerWords(item, keyInWords(item));
    }
    return answerWords(item, shown);
};

const CODED_TYPES = ['multiple_select', 'matching', 'fill_in_blank'];

/** The right answer on one line, for the card: never "A|C" or "b1: tries". */
export const answerInWords = (question, key, shown) => {
    if (!CODED_TYPES.includes(question?.questionType)) return shown;
    const words = rightWords({ ...question, isCorrect: false, correctAnswer: key, correctAnswerDisplay: shown });
    return words ? words.lines.join('; ') : shown;
};

/** Every choice of the question, for "See all the choices". True or false needs no list. */
export const choicesOf = (item) => {
    if (isUnmarked(item) || !['multiple_choice', 'multiple_select'].includes(item.questionType)) return [];
    const mine = findOptions(item, item.studentAnswer);
    const right = findOptions(item, item.correctAnswer);
    if (!right.length) return [];
    return optionsOf(item).map((option, index) => ({
        id: `${index}`, text: text(option.text), mine: mine.includes(option), right: right.includes(option)
    }));
};

/** The question with a line for each blank. More than one blank gets numbers, as in the answer. */
export const questionWords = (item) => {
    const names = [...new Set([...text(item.questionText).matchAll(BLANK_TOKEN)].map((match) => match[1]))];
    return text(item.questionText).replace(BLANK_TOKEN, (token, name) => (
        names.length > 1 && item.questionType === 'fill_in_blank' ? `(${names.indexOf(name) + 1}) _____` : '_____'
    ));
};

export const reasonOf = (item) => (isUnmarked(item)
    ? ''
    : text(item.feedbackParts?.explanation || item.feedbackParts?.reasonSummary || item.explanation));

/** 84 seconds is { minutes: 1, seconds: 24 }. No time was saved: null. */
export const timeParts = (value) => {
    const total = Math.round(Number(value));
    if (!Number.isFinite(total) || total <= 0) return null;
    return { minutes: Math.floor(total / 60), seconds: total % 60 };
};

/** "41 seconds", "2 minutes" or "1 minute 24 seconds". */
export const timeText = (value, t) => {
    const parts = timeParts(value);
    if (!parts) return '';
    const minutes = parts.minutes ? t('history.time.minutes', { count: parts.minutes }) : '';
    const seconds = parts.seconds ? t('history.time.seconds', { count: parts.seconds }) : '';
    return minutes && seconds ? t('history.time.both', { minutes, seconds }) : minutes || seconds;
};
