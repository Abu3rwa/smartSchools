// Chooses today's practice. Pure: give it the questions a student may
// practise and how their first tries went, and it returns up to ten.
import { DAILY_MIX, DAILY_QUESTIONS, REST_DAYS } from './rules.js';
import { shuffleGameItems } from '../languageGameScoring.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * questions: [{ key, standardId, passage, otherGrade }], one per question key.
 * lastTry:   Map key -> { correct, at } with the newest first try.
 * notYet, almost: ids of the standards the student still needs help with.
 */
export const chooseDailyQuestions = ({
    questions, lastTry = new Map(), notYet = [], almost = [], now = new Date(), rng = Math.random, size = DAILY_QUESTIONS, mix = DAILY_MIX
}) => {
    const rank = new Map([...almost.map((standard) => [String(standard), 1]), ...notYet.map((standard) => [String(standard), 0])]);
    const rankOf = (question) => rank.get(String(question.standardId));
    const restUntil = now.getTime() - REST_DAYS * DAY_MS;
    const at = (question) => new Date(lastTry.get(question.key)?.at || 0).getTime();
    const oldestFirst = (list) => shuffleGameItems(list, rng).sort((a, b) => at(a) - at(b));

    const groups = { missed: [], focusNew: [], focusSeen: [], review: [], other: [], resting: [], otherGrade: [] };
    for (const question of questions) {
        const last = lastTry.get(question.key);
        const inFocus = rank.has(String(question.standardId));
        if (last && !last.correct) groups.missed.push(question);
        else if (last && new Date(last.at).getTime() > restUntil) groups.resting.push(question);
        else if (question.otherGrade) groups.otherGrade.push(question);
        else if (last && inFocus) groups.focusSeen.push(question);
        else if (last) groups.review.push(question);
        else if (inFocus) groups.focusNew.push(question);
        else groups.other.push(question);
    }
    const missed = oldestFirst(groups.missed);
    // "Not yet" comes before "Almost"; inside each, new questions come first.
    const focusSeen = oldestFirst(groups.focusSeen);
    const focus = [...oldestFirst(groups.focusNew), ...focusSeen].sort((a, b) => rankOf(a) - rankOf(b));
    const review = [...oldestFirst(groups.review), ...focusSeen];
    const other = oldestFirst(groups.other);

    const chosen = new Map();
    const take = (list, count, reason) => {
        let taken = 0;
        for (const question of list) {
            if (taken >= count || chosen.size >= size) return;
            if (chosen.has(question.key)) continue;
            chosen.set(question.key, { ...question, reason });
            taken += 1;
        }
    };
    take(missed, mix.missed, 'missed');
    take(focus, mix.focus, 'focus');
    take(review, mix.review, 'review');
    // A short group is filled from the others. The mixed questions go first, so
    // a practice is not all about what is hard; resting questions come last.
    [[other, 'other'], [review, 'review'], [missed, 'missed'], [focus, 'focus'],
        [oldestFirst(groups.otherGrade), 'other'], [oldestFirst(groups.resting), 'resting']]
        .forEach(([list, reason]) => take(list, size - chosen.size, reason));

    // Questions about the same text stay together, so it is read once.
    const mixed = shuffleGameItems([...chosen.values()], rng);
    const byPassage = new Map();
    mixed.forEach((question, index) => {
        const key = question.passage ? `text:${question.passage}` : `one:${index}`;
        byPassage.set(key, [...(byPassage.get(key) || []), question]);
    });
    return [...byPassage.values()].flat();
};

/** "4 to try again, 4 new ones, and 2 from before." */
export const describeChoice = (chosen, lastTry = new Map()) => chosen.reduce((counts, question) => {
    const last = lastTry.get(question.key);
    if (!last) counts.fresh += 1;
    else if (last.correct) counts.before += 1;
    else counts.again += 1;
    return counts;
}, { total: chosen.length, again: 0, fresh: 0, before: 0 });
