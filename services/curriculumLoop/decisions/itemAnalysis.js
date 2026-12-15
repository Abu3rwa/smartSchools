const MIN_ANSWERS = 3;

const toKey = (value) => String(value ?? '').trim();

const textOf = (value) => String(value ?? '').trim();

const optionList = (options) => (Array.isArray(options) ? options : [])
    .map((option) => ({
        label: textOf(option?.label),
        text: textOf(option?.text)
    }))
    .filter((option) => option.label || option.text);

const blankList = (blanks) => (Array.isArray(blanks) ? blanks : [])
    .map((blank) => textOf(blank))
    .filter(Boolean);

/**
 * Per-standard item analysis from question-level evidence rows. Questions with
 * fewer than 3 answers are dropped so a single answer cannot look like a trend;
 * the rest are sorted by share incorrect, then by volume.
 *
 * Besides the scoring counts, each item carries display metadata (question
 * text/type/number, options, blanks), the students who answered it wrong so a
 * small group can be formed, and the spread of every chosen option. The
 * metadata is only read, never scored.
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
                stats.set(questionKey, {
                    questionKey,
                    answers: 0,
                    incorrect: 0,
                    wrongOptions: new Map(),
                    chosenOptions: new Map(),
                    correctOptions: new Map(),
                    wrongStudentIds: new Set(),
                    sourceTypes: new Set(),
                    sourceTitle: '',
                    sourceId: '',
                    explicitCorrectAnswer: '',
                    flagged: false,
                    flagId: null,
                    questionText: '',
                    questionType: '',
                    questionNumber: null,
                    options: [],
                    blanks: []
                });
            }
            const entry = stats.get(questionKey);
            entry.answers += 1;
            if (row.sourceType) entry.sourceTypes.add(String(row.sourceType));
            if (!entry.sourceTitle) entry.sourceTitle = textOf(row.sourceTitle);
            if (!entry.sourceId) entry.sourceId = toKey(row.sourceId);

            if (!entry.questionText) entry.questionText = textOf(question.questionText);
            if (!entry.questionType) entry.questionType = textOf(question.questionType);
            if (entry.questionNumber === null && Number.isFinite(Number(question.questionNumber))) {
                entry.questionNumber = Number(question.questionNumber);
            }
            const options = optionList(question.options);
            if (options.length > entry.options.length) entry.options = options;
            const blanks = blankList(question.blanks);
            if (blanks.length > entry.blanks.length) entry.blanks = blanks;

            const explicitCorrectAnswer = textOf(question.correctAnswer);
            if (!entry.explicitCorrectAnswer && explicitCorrectAnswer) {
                entry.explicitCorrectAnswer = explicitCorrectAnswer;
            }
            if (question.flagged) {
                entry.flagged = true;
                if (question.flagId) entry.flagId = toKey(question.flagId);
            }

            const chosen = question.chosenOption === null || question.chosenOption === undefined
                ? null
                : String(question.chosenOption);
            if (chosen !== null) {
                entry.chosenOptions.set(chosen, (entry.chosenOptions.get(chosen) || 0) + 1);
            }

            if (question.isCorrect) {
                if (chosen !== null) {
                    entry.correctOptions.set(chosen, (entry.correctOptions.get(chosen) || 0) + 1);
                }
            } else {
                entry.incorrect += 1;
                const studentId = toKey(row.studentId);
                if (studentId) entry.wrongStudentIds.add(studentId);
                if (chosen !== null) {
                    entry.wrongOptions.set(chosen, (entry.wrongOptions.get(chosen) || 0) + 1);
                }
            }
        }
    }

    return [...stats.values()]
        .filter((entry) => entry.answers >= MIN_ANSWERS)
        .map((entry) => {
            const wrongAnswers = [...entry.wrongOptions.entries()]
                .map(([option, count]) => ({ option, count }))
                .sort((a, b) => b.count - a.count || a.option.localeCompare(b.option));
            const wrongChoices = wrongAnswers.map((answer) => ({
                chosenOption: answer.option,
                count: answer.count
            }));
            const topWrongCount = wrongChoices.length > 0 ? wrongChoices[0].count : 0;
            const mostChosenWrongs = wrongChoices.filter((answer) => answer.count === topWrongCount);
            const mostChosenWrong = mostChosenWrongs[0] || null;

            let inferredCorrectAnswer = null;
            for (const [chosenOption, count] of entry.correctOptions.entries()) {
                if (
                    !inferredCorrectAnswer
                    || count > inferredCorrectAnswer.count
                    || (count === inferredCorrectAnswer.count && chosenOption < inferredCorrectAnswer.chosenOption)
                ) {
                    inferredCorrectAnswer = { chosenOption, count };
                }
            }
            const correctAnswer = entry.explicitCorrectAnswer
                || (inferredCorrectAnswer ? inferredCorrectAnswer.chosenOption : '');

            const optionBreakdown = [...entry.chosenOptions.entries()]
                .map(([option, count]) => ({
                    option,
                    count,
                    percent: Math.round((count / entry.answers) * 10000) / 100
                }))
                .sort((a, b) => (
                    b.count - a.count
                    || a.option.localeCompare(b.option)
                ));

            return {
                questionKey: entry.questionKey,
                answers: entry.answers,
                incorrect: entry.incorrect,
                incorrectPercent: Math.round((entry.incorrect / entry.answers) * 10000) / 100,
                mostChosenWrong,
                mostChosenWrongs,
                correctAnswer,
                sourceTitle: entry.sourceTitle,
                sourceId: entry.sourceId,
                flagged: entry.flagged,
                flagId: entry.flagId,
                questionText: entry.questionText,
                questionType: entry.questionType,
                questionNumber: entry.questionNumber,
                options: entry.options,
                blanks: entry.blanks,
                wrongStudentIds: [...entry.wrongStudentIds],
                sourceTypes: [...entry.sourceTypes],
                optionBreakdown,
                wrongAnswers
            };
        })
        .sort((a, b) => (
            b.incorrectPercent - a.incorrectPercent
            || b.answers - a.answers
            || a.questionKey.localeCompare(b.questionKey)
        ));
};

export default analyseItems;
