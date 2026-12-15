import { computePercent } from './evidenceRow.js';

const toId = (value) => (value ? String(value) : '');

const round4 = (value) => Math.round(value * 10000) / 10000;

const finite = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const weightable = (questions) => questions.every((question) => {
    const possible = finite(question?.possible);
    return possible !== null && possible > 0;
});

/**
 * Applies active question flags to one question-precision evidence row. A
 * flagged question stays visible in the analysis row (so the teacher can see
 * and unflag it) but leaves the scoring row's earned/possible/percent; the
 * reported level is recomputed from the remaining questions. Returns
 * `scoringRow: null` when every question in the row is flagged.
 */
export const applyQuestionFlagsToRow = (row, flagMap) => {
    if (!(flagMap instanceof Map) || flagMap.size === 0) return { scoringRow: row, analysisRow: row };
    if (row?.precision !== 'question') return { scoringRow: row, analysisRow: row };
    const questions = Array.isArray(row.questions) ? row.questions : [];
    if (questions.length === 0) return { scoringRow: row, analysisRow: row };

    let anyFlagged = false;
    const marked = questions.map((question) => {
        const flag = flagMap.get(String(question?.questionKey ?? ''));
        if (!flag) return question;
        anyFlagged = true;
        return { ...question, flagged: true, flagId: toId(flag._id || flag.id) };
    });
    if (!anyFlagged) return { scoringRow: row, analysisRow: row };

    const analysisRow = { ...row, questions: marked };
    const remaining = marked.filter((question) => !question.flagged);
    if (remaining.length === 0) return { scoringRow: null, analysisRow };

    const removed = marked.filter((question) => question.flagged);
    const rowEarned = finite(row.earned);
    const rowPossible = finite(row.possible);

    let earned;
    let possible;
    if (
        weightable(marked)
        && rowEarned !== null
        && rowPossible !== null
        && rowPossible > 0
    ) {
        const totalWeight = marked.reduce((sum, question) => sum + Number(question.possible), 0);
        const removedWeight = removed.reduce((sum, question) => sum + Number(question.possible), 0);
        const removedEarned = removed.reduce((sum, question) => {
            const value = finite(question.earned);
            return sum + (value === null ? (question.isCorrect ? Number(question.possible) : 0) : value);
        }, 0);
        const scale = rowPossible / totalWeight;
        possible = round4(rowPossible - removedWeight * scale);
        earned = round4(rowEarned - removedEarned * scale);
    } else {
        possible = remaining.length;
        earned = remaining.filter((question) => question.isCorrect).length;
    }
    if (!(possible > 0)) {
        possible = remaining.length;
        earned = remaining.filter((question) => question.isCorrect).length;
    }
    earned = round4(Math.min(possible, Math.max(0, earned)));
    const percent = computePercent(earned, possible);

    return {
        analysisRow,
        scoringRow: {
            ...row,
            earned,
            possible,
            percent: percent ?? row.percent,
            scale4: null,
            scoredPoints: Math.max(1, remaining.length),
            questions: remaining
        }
    };
};
