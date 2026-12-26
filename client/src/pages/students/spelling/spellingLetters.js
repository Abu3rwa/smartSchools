/**
 * Marks the letters that make a spelling wrong.
 *
 * - In the right word, a letter is "missed" when the student did not write it.
 * - In the student's word, a letter is "extra" when it is not in the right word
 *   (an extra letter, or a wrong letter in place of a right one).
 *
 * The two words are lined up with the longest run of letters they share, so
 * "strawbery" / "strawberry" marks one r in the right word, and "bananna" /
 * "banana" marks one n in the student's word. Grading ignores capitals, marks
 * like an apostrophe, and extra spaces, so those are never marked either.
 */

// Same rules as the server's normalizeForGrading, one character at a time.
const PUNCTUATION_OR_SYMBOL = /[\p{P}\p{S}]/u;
const SPACE = /\s/u;

const keyOf = (character) => {
    if (SPACE.test(character) || PUNCTUATION_OR_SYMBOL.test(character)) return null;
    return character.normalize('NFKC').toLowerCase();
};

const lettersOf = (value) => Array.from(String(value ?? '').trim()).map((text) => ({ text, key: keyOf(text) }));

/**
 * @param {string} typed   what the student wrote
 * @param {string} correct the right spelling
 * @returns {{ word: Array<{text: string, missed: boolean}>, typed: Array<{text: string, extra: boolean}>, missed: number, extra: number, same: boolean }}
 */
export const markSpellingLetters = (typed, correct) => {
    const written = lettersOf(typed);
    const right = lettersOf(correct);
    const a = written.map((letter, index) => ({ ...letter, index })).filter((letter) => letter.key !== null);
    const b = right.map((letter, index) => ({ ...letter, index })).filter((letter) => letter.key !== null);

    // best[i][j]: how many letters a[i..] and b[j..] share, in order.
    const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i -= 1) {
        for (let j = b.length - 1; j >= 0; j -= 1) {
            best[i][j] = a[i].key === b[j].key
                ? best[i + 1][j + 1] + 1
                : Math.max(best[i + 1][j], best[i][j + 1]);
        }
    }

    const keptWritten = new Set();
    const keptRight = new Set();
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
        if (a[i].key === b[j].key) {
            keptWritten.add(a[i].index);
            keptRight.add(b[j].index);
            i += 1;
            j += 1;
        } else if (best[i + 1][j] >= best[i][j + 1]) {
            i += 1;
        } else {
            j += 1;
        }
    }

    const word = right.map((letter, index) => ({ text: letter.text, missed: letter.key !== null && !keptRight.has(index) }));
    const typedLetters = written.map((letter, index) => ({ text: letter.text, extra: letter.key !== null && !keptWritten.has(index) }));
    const missed = word.filter((letter) => letter.missed).length;
    const extra = typedLetters.filter((letter) => letter.extra).length;
    return { word, typed: typedLetters, missed, extra, same: missed === 0 && extra === 0 };
};

/** Joins runs of letters with the same mark, so a screen shows "straw", "b", ... as few pieces. */
export const groupMarkedLetters = (letters, flag) => {
    const groups = [];
    for (const letter of letters || []) {
        const marked = Boolean(letter[flag]);
        const last = groups[groups.length - 1];
        if (last && last.marked === marked) last.text += letter.text;
        else groups.push({ text: letter.text, marked });
    }
    return groups;
};
