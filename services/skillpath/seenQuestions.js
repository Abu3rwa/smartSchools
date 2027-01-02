// SkillPath never shows a student a question from one of their quick checks.
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import { cleanQuestionText } from './questionFields.js';

const QUICK_CHECK_DAYS = 120;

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
