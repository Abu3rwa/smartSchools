// One student's practice on one standard. Worked out from the answers
// themselves each time, so a retry or two answers at once cannot count twice.
import GameAttempt from '../../models/GameAttempt.js';
import GameStandardProgress from '../../models/GameStandardProgress.js';
import { NEWEST_ANSWERS, skillWordFor } from './rules.js';

export const refreshStandardProgress = async ({ schoolId, studentId, standardId, subject = null }) => {
    const who = { school: schoolId, student: studentId, standard: standardId };
    const answers = await GameAttempt.find({ school: schoolId, student: studentId, standardId })
        .select('questionKey correct answeredAt')
        .sort({ answeredAt: 1 })
        .lean();
    const write = () => GameStandardProgress.findOneAndUpdate(who, {
        $set: {
            subject,
            firstTries: answers.length,
            firstTriesRight: answers.filter((answer) => answer.correct).length,
            differentQuestions: new Set(answers.map((answer) => answer.questionKey)).size,
            recent: answers.slice(-NEWEST_ANSWERS).map((answer) => ({ questionKey: answer.questionKey, correct: answer.correct, at: answer.answeredAt })),
            lastPractisedAt: answers.at(-1)?.answeredAt || null
        }
    }, { upsert: true, new: true }).lean();
    try {
        return await write();
    } catch (error) {
        // Two first answers on a new standard at the same moment.
        if (error?.code === 11000) return write();
        throw error;
    }
};

/** Map standard id -> { word, lastPractisedAt } for one student. */
export const loadSkillWords = async ({ schoolId, studentId, standardIds }) => {
    const rows = await GameStandardProgress.find({ school: schoolId, student: studentId, standard: { $in: standardIds } })
        .select('standard recent lastPractisedAt')
        .lean();
    return new Map(rows.map((row) => [String(row.standard), { word: skillWordFor(row.recent), lastPractisedAt: row.lastPractisedAt }]));
};
