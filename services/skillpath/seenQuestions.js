// Keeps free practice and quick checks apart. A quick check must show a
// question the student has never met, so: questions met in SkillPath stay out
// of a new quick check, and questions of a quick check stay out of SkillPath.
import mongoose from 'mongoose';
import GameSession from '../../models/GameSession.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import { cleanQuestionText } from './questionFields.js';

const QUICK_CHECK_DAYS = 120;

/**
 * The words of every question SkillPath has shown these students. Older
 * questions carried their text inside the question, so the last line counts
 * as the question too.
 */
export const loadSkillpathQuestions = async ({ schoolId, studentIds, SessionModel = GameSession }) => {
    const ids = (studentIds || []).filter((id) => mongoose.isValidObjectId(id));
    if (ids.length === 0 || !mongoose.isValidObjectId(schoolId)) return new Set();
    const rows = await SessionModel.aggregate([
        { $match: { school: new mongoose.Types.ObjectId(String(schoolId)), student: { $in: ids.map((id) => new mongoose.Types.ObjectId(String(id))) } } },
        { $unwind: '$items' },
        { $group: { _id: '$items.prompt' } }
    ]);
    return new Set(rows.flatMap((row) => {
        const prompt = String(row._id || '');
        return [cleanQuestionText(prompt), cleanQuestionText(prompt.split(/\n\s*\n/).at(-1))];
    }).filter(Boolean));
};

export const wasSeenInSkillpath = (seen, questionText) => seen.has(cleanQuestionText(questionText));

/** The words of the questions kept for this student's quick checks. */
export const loadQuickCheckQuestions = async ({ schoolId, studentId, now = new Date() }) => {
    const checks = await StandardAssignment.find({
        school: schoolId,
        students: studentId,
        isActive: { $ne: false },
        // A quick check is for named students and goes in no gradebook
        // category; a quiz for some students does.
        'practiceConfig.sessionType': 'assessment',
        gradebookCategory: null,
        createdAt: { $gte: new Date(now.getTime() - QUICK_CHECK_DAYS * 24 * 60 * 60 * 1000) }
    }).select('_id').lean();
    if (checks.length === 0) return new Set();
    const pools = await StandardQuestionPool.find({ school: schoolId, assignment: { $in: checks.map((check) => check._id) } })
        .select('questions.questionText')
        .lean();
    return new Set(pools.flatMap((pool) => (pool.questions || []).map((question) => cleanQuestionText(question.questionText))));
};
