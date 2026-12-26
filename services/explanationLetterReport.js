import Class from '../models/Class.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import School from '../models/School.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';

/**
 * Finds explanations that name a choice by its letter ("Option D is ...").
 * The choices are mixed after the explanation is written, so such a letter can
 * point to another choice on the student's page. Reads only.
 */

const DEFAULT_MODELS = { Class, PracticeAttempt, School, StandardAssignment, StandardQuestionPool };
const CHOICE_TYPES = ['multiple_choice', 'multiple_select'];
const ATTEMPT_FIELDS = 'assignment questionId questionText questionType options correctAnswer explanation';

const text = (value) => String(value ?? '').trim();
const toId = (value) => String(value?._id || value || '');
const byId = (rows) => new Map(rows.map((row) => [toId(row), row]));

// A letter counts only beside a word such as "option" or "answer", or when it
// is called right or wrong, so "a", "Vitamin C" and "Plan B" are left alone.
const LETTERS = '\\(?[A-F]\\b\\)?(?:\\s*(?:,\\s*(?:and|or)?|and|or|&)\\s*\\(?[A-F]\\b\\)?)*';
const NAMED = [
    new RegExp(`\\b(?:[Oo]ptions?|[Cc]hoices?|[Aa]nswers?|[Ll]etters?)(?:\\s+(?:is|are|was))?:?\\s+(${LETTERS})`, 'g'),
    new RegExp(`(?:^|[\\s(])(${LETTERS})\\s+(?:is|are)\\s+(?:the\\s+)?(?:right|correct|best|wrong|incorrect)\\b`, 'g'),
    /(?:^|\s)(\([A-F]\))/g
];

/** The letters that an explanation uses as the names of choices. */
export const lettersNamedIn = (explanation) => {
    const found = new Set();
    for (const pattern of NAMED) {
        for (const match of text(explanation).matchAll(pattern)) {
            for (const letter of match[1].match(/\b[A-F]\b/g)) found.add(letter);
        }
    }
    return [...found].sort();
};

const wordsAt = (question, letter) => text((question.options || [])
    .find((option) => text(option?.label).toUpperCase() === letter)?.text).toLowerCase();

const namesLetters = (question) => (
    CHOICE_TYPES.includes(question.questionType) ? lettersNamedIn(question.explanation) : []
);

/** True when a named letter stands beside other words than in the teacher's copy. */
export const lettersMoved = (served, stored) => lettersNamedIn(served.explanation)
    .some((letter) => wordsAt(served, letter) !== wordsAt(stored, letter));

const reportSchool = async ({ models, school }) => {
    const [pools, assignments] = await Promise.all([
        models.StandardQuestionPool.find({ school: school._id, isActive: true }).select('assignment questions').lean(),
        models.StandardAssignment.find({ school: school._id, isActive: true }).select('title class practiceConfig.sessionType').lean()
    ]);
    const classById = byId(await models.Class.find({ _id: { $in: assignments.map((row) => row.class) } }).select('name').lean());
    const assignmentById = byId(assignments);

    const rows = new Map();
    const storedById = new Map();
    let choiceCount = 0;
    for (const pool of pools) {
        const assignment = assignmentById.get(toId(pool.assignment));
        if (!assignment) continue;
        const choices = (pool.questions || []).filter((question) => CHOICE_TYPES.includes(question.questionType));
        choices.forEach((question) => storedById.set(toId(question), question));
        choiceCount += choices.length;
        rows.set(toId(assignment), {
            title: assignment.title || '',
            className: classById.get(toId(assignment.class))?.name || '',
            isAssessment: assignment.practiceConfig?.sessionType === 'assessment',
            choiceCount: choices.length,
            questions: choices.filter((question) => namesLetters(question).length > 0),
            answerCount: 0,
            movedCount: 0
        });
    }

    const attempts = models.PracticeAttempt.find({
        school: school._id,
        assignment: { $in: [...rows.keys()] },
        questionType: { $in: CHOICE_TYPES },
        status: 'answered'
    }).select(ATTEMPT_FIELDS).lean().cursor();
    for await (const attempt of attempts) {
        if (namesLetters(attempt).length === 0) continue;
        const row = rows.get(toId(attempt.assignment));
        row.answerCount += 1;
        const stored = storedById.get(toId(attempt.questionId));
        if (stored && lettersMoved(attempt, stored)) row.movedCount += 1;
    }
    return {
        schoolName: school.name || '',
        choiceCount,
        rows: [...rows.values()].filter((row) => row.questions.length > 0 || row.answerCount > 0)
    };
};

export const buildExplanationLetterReport = async ({ schoolId = null, models = DEFAULT_MODELS } = {}) => {
    const schools = await models.School.find(schoolId ? { _id: schoolId } : {}).select('name').lean();
    const report = [];
    for (const school of schools) report.push(await reportSchool({ models, school }));
    return report;
};
