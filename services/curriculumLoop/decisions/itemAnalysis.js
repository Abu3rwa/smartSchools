const MIN_ANSWERS = 3;

const toKey = (value) => String(value ?? '').trim();

/**
 * Per-standard item analysis from question-level evidence rows. Questions with
 * fewer than 3 answers are dropped so a single answer cannot look like a trend;
 * the rest are sorted by share incorrect, then by volume.
 */
export const analyseItems = ({ evidenceRows = [], standardId = null } = {}) => {
    const stats = new Map();

    for (const row of Array.isArray(evidenceRows) ? evidenceRows : []) {
        if (standardId && String(row?.standardId) !== String(standardId)) continue;
        if (row?.precision !== 'question') continue;

        for (const question of Array.isArray(row.questions) ? row.questions : []) {
            const questionKey = toKey(question?.questionKey);
            if (!questionKey) continue;

            if (!stats.has(questionKey)) {
                stats.set(questionKey, { questionKey, answers: 0, incorrect: 0, wrongOptions: new Map() });
            }
            const entry = stats.get(questionKey);
            entry.answers += 1;

            if (!question.isCorrect) {
                entry.incorrect += 1;
                const chosen = question.chosenOption === null || question.chosenOption === undefined
                    ? null
                    : String(question.chosenOption);
                if (chosen !== null) {
                    entry.wrongOptions.set(chosen, (entry.wrongOptions.get(chosen) || 0) + 1);
                }
            }
        }
    }

    return [...stats.values()]
        .filter((entry) => entry.answers >= MIN_ANSWERS)
        .map((entry) => {
            let mostChosenWrong = null;
            for (const [chosenOption, count] of entry.wrongOptions.entries()) {
                if (
                    !mostChosenWrong
                    || count > mostChosenWrong.count
                    || (count === mostChosenWrong.count && chosenOption < mostChosenWrong.chosenOption)
                ) {
                    mostChosenWrong = { chosenOption, count };
                }
            }

            return {
                questionKey: entry.questionKey,
                answers: entry.answers,
                incorrect: entry.incorrect,
                incorrectPercent: Math.round((entry.incorrect / entry.answers) * 10000) / 100,
                mostChosenWrong
            };
        })
        .sort((a, b) => (
            b.incorrectPercent - a.incorrectPercent
            || b.answers - a.answers
            || a.questionKey.localeCompare(b.questionKey)
        ));
};

export default analyseItems;
