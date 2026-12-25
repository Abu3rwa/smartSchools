import Class from '../models/Class.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import School from '../models/School.js';
import Standard from '../models/Standard.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import { findQuestionProblem } from '../utils/questionQuality.js';
import { usablePracticeQuestions } from './practicePlan.js';

const DEFAULT_MODELS = { Class, PracticeAttempt, School, Standard, StandardAssignment, StandardQuestionPool };
const ATTEMPT_FIELDS = 'assignment instruction questionText questionType options correctAnswer explanation';

const toId = (value) => String(value?._id || value || '');
const byId = (rows) => new Map(rows.map((row) => [toId(row), row]));

/** Splits one pool into the questions to keep, the filler and the extra copies. */
export const sortPoolQuestions = (questions = [], { standardCode = '' } = {}) => {
    const kept = usablePracticeQuestions(questions, { standardCode });
    const keep = new Set(kept);
    const removed = questions.filter((question) => !keep.has(question));
    const filler = removed.filter((question) => findQuestionProblem(question, { standardCode }));
    return { kept, removed, fillerCount: filler.length, duplicateCount: removed.length - filler.length };
};

const countFillerAnswers = async ({ models, schoolId, rows }) => {
    const codeByAssignment = new Map(rows.map((row) => [row.assignmentId, row.standardCode]));
    const counts = new Map();
    if (rows.length === 0) return counts;
    const attempts = models.PracticeAttempt.find({
        school: schoolId,
        assignment: { $in: rows.map((row) => row.assignmentId) },
        status: { $in: ['answered', 'pending_review'] }
    }).select(ATTEMPT_FIELDS).lean().cursor();
    for await (const attempt of attempts) {
        const key = toId(attempt.assignment);
        if (findQuestionProblem(attempt, { standardCode: codeByAssignment.get(key) })) {
            counts.set(key, (counts.get(key) || 0) + 1);
        }
    }
    return counts;
};

const reportSchool = async ({ models, school }) => {
    const [pools, assignments] = await Promise.all([
        models.StandardQuestionPool.find({ school: school._id, isActive: true }).lean(),
        models.StandardAssignment.find({ school: school._id, isActive: true })
            .select('title standard class practiceConfig.sessionType').lean()
    ]);
    const [standards, classes] = await Promise.all([
        models.Standard.find({ _id: { $in: assignments.map((row) => row.standard) } }).select('code name').lean(),
        models.Class.find({ _id: { $in: assignments.map((row) => row.class) } }).select('name grade section').lean()
    ]);
    const assignmentById = byId(assignments);
    const standardById = byId(standards);
    const classById = byId(classes);

    const rows = pools.flatMap((pool) => {
        const assignment = assignmentById.get(toId(pool.assignment));
        if (!assignment) return [];
        const standard = standardById.get(toId(assignment.standard));
        const classDoc = classById.get(toId(assignment.class));
        const standardCode = standard?.code || '';
        const { kept, removed, fillerCount, duplicateCount } = sortPoolQuestions(pool.questions, { standardCode });
        if (removed.length === 0) return [];
        return [{
            poolId: toId(pool),
            poolVersion: pool.currentVersion,
            assignmentId: toId(assignment),
            title: assignment.title || '',
            standardCode,
            standardName: standard?.name || '',
            className: classDoc?.name || '',
            isAssessment: assignment.practiceConfig?.sessionType === 'assessment',
            status: pool.status,
            fillerCount,
            usableCount: kept.length,
            duplicateCount,
            removed
        }];
    });
    const answers = await countFillerAnswers({ models, schoolId: school._id, rows });
    return {
        schoolId: toId(school),
        schoolName: school.name || '',
        poolCount: pools.length,
        rows: rows.map((row) => ({ ...row, fillerAnswerCount: answers.get(row.assignmentId) || 0 }))
    };
};

/** Reads only. Lists every active pool that holds filler or repeated questions. */
export const buildFillerReport = async ({ schoolId = null, models = DEFAULT_MODELS } = {}) => {
    const schools = await models.School.find(schoolId ? { _id: schoolId } : {}).select('name').lean();
    const report = [];
    for (const school of schools) report.push(await reportSchool({ models, school }));
    return report;
};

/** Why a row is left alone by the clean-up, or an empty string when it can be cleaned. */
export const cleanUpBlock = (row) => {
    if (row.isAssessment) return 'assessment, left for the teacher';
    if (row.usableCount === 0) return 'no good question would be left';
    if (row.removed.some((question) => !question._id)) return 'a question has no id';
    return '';
};

/**
 * Removes filler and extra copies from practice pools. Attempts and grades are
 * never touched, and a pool the teacher changed since the report is left alone.
 */
export const applyFillerCleanUp = async ({ report, models = DEFAULT_MODELS }) => {
    const results = [];
    for (const row of report.flatMap((school) => school.rows)) {
        const blocked = cleanUpBlock(row);
        if (blocked) {
            results.push({ ...row, outcome: blocked });
            continue;
        }
        const { modifiedCount } = await models.StandardQuestionPool.updateOne(
            { _id: row.poolId, currentVersion: row.poolVersion },
            {
                $pull: { questions: { _id: { $in: row.removed.map((question) => question._id) } } },
                $set: { generatedQuestionCount: row.usableCount },
                $inc: { currentVersion: 1 }
            }
        );
        results.push({ ...row, outcome: modifiedCount === 1 ? 'cleaned' : 'changed since the report' });
    }
    return results;
};
