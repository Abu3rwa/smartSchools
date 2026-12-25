// Free SkillPath practice, for the people who read Academic Excellence. It is
// kept apart from the evidence on purpose: nothing here is a mark.
import mongoose from 'mongoose';
import GameAttempt from '../../models/GameAttempt.js';
import { percentRight } from './rules.js';

const known = (ids) => (ids || []).filter((id) => mongoose.isValidObjectId(id));

/** Map "student:standard" -> first tries as { correct, date, questionType }. */
export const loadSkillpathPractice = async ({ schoolId, studentIds, standardIds, includes = null, AttemptModel = GameAttempt }) => {
    const students = known(studentIds);
    const standards = known(standardIds);
    if (students.length === 0 || standards.length === 0) return new Map();
    const rows = await AttemptModel.find({ school: schoolId, standardId: { $in: standards }, student: { $in: students } })
        .select('student standardId correct answeredAt questionType')
        .lean();
    const byCell = new Map();
    for (const row of rows) {
        if (includes && !includes(row.answeredAt)) continue;
        const key = `${row.student}:${row.standardId}`;
        if (!byCell.has(key)) byCell.set(key, []);
        byCell.get(key).push({ correct: row.correct === true, date: row.answeredAt, questionType: row.questionType });
    }
    return byCell;
};

/** Questions done and the share right first time; no share when there are few. */
export const practiceFigures = (answers = []) => {
    const right = answers.filter((answer) => answer.correct).length;
    return { answered: answers.length, right, rightFirstTime: percentRight(right, answers.length) };
};
