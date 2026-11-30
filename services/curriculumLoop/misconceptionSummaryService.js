/**
 * Optional AI misconception summary for one standard in a unit (Slice 3.4).
 *
 * The prompt carries only authored wording — question text, correct answer,
 * option text — plus counts of wrong answers. It never carries a student id,
 * name, email or a student's own free-text answer. `connectAi` performs the
 * credit gate and usage metering for the request; results are cached per
 * (unit, standard, evidence fingerprint) so identical evidence is not re-billed.
 */

import crypto from 'node:crypto';
import logger from '../../utils/logger.js';
import { connectAi } from '../../utils/connectAi.js';
import aiService from '../aiservice.js';
import {
    CONTENT_RULES,
    PRIVACY_RULES,
    sanitizeGeneratedFields
} from '../aiPromptSafety.js';
import {
    deriveAssessmentKind,
    ASSESSMENT_KIND
} from '../../utils/assessmentKind.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import PracticeAttempt from '../../models/PracticeAttempt.js';
import Standard from '../../models/Standard.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import {
    loadUnitForRequest,
    getUnitStandards,
    assertClassSubjectStaffAccess
} from './unitLookup.js';

// Matches itemAnalysis: a handful of answers is noise, not a misconception.
export const MIN_ANSWERS = 3;
// Long question sets are trimmed so one summary stays cheap and focused.
export const MAX_QUESTIONS = 8;
const CACHE_LIMIT = 200;

const toText = (value) => String(value ?? '').trim();

const normalizeOptions = (options) => (Array.isArray(options) ? options : [])
    .map((option) => ({ label: toText(option?.label), text: toText(option?.text) }))
    .filter((option) => option.label || option.text);

/**
 * A chosen answer is forwarded only when it matches an authored option (label
 * or text). Anything else is a student's own wording and is counted but never
 * forwarded to the model.
 */
const authoredChoice = (options, answer) => {
    const value = toText(answer);
    if (!value) return null;
    const byLabel = options.find((option) => option.label && option.label === value);
    if (byLabel) return toText(byLabel.text) || byLabel.label;
    const byText = options.find((option) => option.text && option.text === value);
    if (byText) return byText.text;
    return null;
};

/**
 * Groups raw attempts into per-question evidence. Output rows carry no student
 * identity and no student free text — only authored wording and counts.
 */
export const aggregateQuestionStats = (attempts = []) => {
    const byQuestion = new Map();

    for (const attempt of Array.isArray(attempts) ? attempts : []) {
        const questionText = toText(attempt?.questionText);
        if (!questionText) continue;
        if (attempt?.isCorrect === null || attempt?.isCorrect === undefined) continue;

        if (!byQuestion.has(questionText)) {
            byQuestion.set(questionText, {
                questionText,
                correctAnswer: toText(attempt?.correctAnswer),
                options: normalizeOptions(attempt?.options),
                answers: 0,
                incorrect: 0,
                wrongByChoice: new Map(),
                otherWrong: 0
            });
        }
        const entry = byQuestion.get(questionText);
        if (!entry.correctAnswer) entry.correctAnswer = toText(attempt?.correctAnswer);
        if (entry.options.length === 0) entry.options = normalizeOptions(attempt?.options);

        entry.answers += 1;
        if (attempt.isCorrect) continue;

        entry.incorrect += 1;
        const choice = authoredChoice(entry.options, attempt?.studentAnswer);
        if (choice) {
            entry.wrongByChoice.set(choice, (entry.wrongByChoice.get(choice) || 0) + 1);
        } else {
            entry.otherWrong += 1;
        }
    }

    return [...byQuestion.values()].map((entry) => ({
        questionText: entry.questionText,
        correctAnswer: entry.correctAnswer,
        answers: entry.answers,
        incorrect: entry.incorrect,
        incorrectPercent: entry.answers
            ? Math.round((entry.incorrect / entry.answers) * 10000) / 100
            : 0,
        wrongChoices: [...entry.wrongByChoice.entries()]
            .map(([text, count]) => ({ text, count }))
            .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)),
        otherWrong: entry.otherWrong
    }));
};

/** Questions worth summarising: enough answers to be a pattern, most-missed first. */
export const selectQuestionsForPrompt = (stats = []) => [...(Array.isArray(stats) ? stats : [])]
    .filter((entry) => entry.answers >= MIN_ANSWERS && entry.incorrect > 0)
    .sort((a, b) => b.incorrectPercent - a.incorrectPercent || b.answers - a.answers)
    .slice(0, MAX_QUESTIONS);

const formatQuestionLine = (entry, index) => {
    const parts = [`Question ${index + 1}: ${entry.questionText}`];
    if (entry.correctAnswer) parts.push(`Correct answer: ${entry.correctAnswer}`);
    parts.push(`Answers: ${entry.answers}; incorrect: ${entry.incorrect}`);
    if (entry.wrongChoices.length) {
        parts.push(`Wrong answers chosen: ${entry.wrongChoices
            .map((choice) => `"${choice.text}" (${choice.count})`)
            .join(', ')}`);
    }
    if (entry.otherWrong) parts.push(`Other incorrect answers (wording withheld): ${entry.otherWrong}`);
    return parts.join('\n');
};

export const buildMisconceptionSummaryPrompt = ({ standard = {}, questions = [] } = {}) => {
    const code = toText(standard.code);
    const name = toText(standard.name);
    const questionBlocks = questions
        .map((entry, index) => formatQuestionLine(entry, index))
        .join('\n\n');

    return `You are an experienced K-12 teacher analysing student answers to help a colleague plan a reteach lesson. Using only the question wording, the correct answer and the counts of wrong answers below, explain the most likely misconception behind each question and give one concrete teaching move.

Standard: ${code}${name ? ` — ${name}` : ''}

QUESTION EVIDENCE:
${questionBlocks}

${PRIVACY_RULES}

${CONTENT_RULES}

RULES:
- Return ONLY one JSON object with this exact shape: {"summary": string, "questions": [{"number": number, "likelyMisconception": string, "teachingMove": string}]}.
- "summary" is 2 to 4 plain sentences for the teacher.
- One entry in "questions" for every numbered question above, matching the number exactly.
- Refer to "students" only in the plural; never name or describe any individual.
- Base every claim on the evidence given; do not invent question wording or answers.
- Do not mention "AI" or "artificial intelligence".
- Use neutral, professional language; no religious, cultural or family references.`;
};

export const questionFingerprint = (questions = []) => crypto
    .createHash('sha256')
    .update(JSON.stringify(questions))
    .digest('hex')
    .slice(0, 32);

export const createMisconceptionSummaryService = ({
    models = { StandardAssignment, PracticeAttempt, Standard },
    ai = (prompt) => connectAi(prompt),
    parseJson = (text) => aiService.parseJsonObject(text),
    loadUnit = loadUnitForRequest,
    assertAccess = assertClassSubjectStaffAccess,
    cache = new Map(),
    now = () => new Date(),
    deriveKind = deriveAssessmentKind
} = {}) => {
    const remember = (key, value) => {
        if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
        cache.set(key, value);
    };

    const loadQuestionStats = async ({ req, classId, subjectId, academicYear, standardId }) => {
        const assignments = await models.StandardAssignment.find({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            standard: standardId
        }).select('_id practiceConfig generalTest').lean();
        if (!assignments.length) return [];

        const standardDoc = await models.Standard.findOne({ _id: standardId, school: req.schoolId })
            .select('_id category')
            .lean();

        const testIds = assignments
            .filter((assignment) => deriveKind(assignment, standardDoc) === ASSESSMENT_KIND.STANDARDS_TEST)
            .map((assignment) => String(assignment._id));
        if (!testIds.length) return [];

        const attempts = await models.PracticeAttempt.find({
            school: req.schoolId,
            assignment: { $in: testIds },
            standard: standardId
        }).select('questionText correctAnswer options studentAnswer isCorrect').lean();

        return aggregateQuestionStats(attempts);
    };

    const getSummary = async ({ req, classId, subjectId, academicYear, unitKey, standardId }) => {
        await assertAccess({ req, classId, subjectId });

        const { map, unit } = await loadUnit({ req, classId, subjectId, academicYear, unitKey });
        const year = String(map.academicYear || academicYear || '');

        const unitStandard = getUnitStandards(unit)
            .find((standard) => standard.id && String(standard.id) === String(standardId));
        assertCondition(unitStandard, 404, 'The standard is not part of this unit', {
            code: 'UNIT_STANDARD_NOT_FOUND'
        });

        const standard = {
            id: String(standardId),
            code: unitStandard.code,
            name: unitStandard.name
        };

        const stats = await loadQuestionStats({
            req,
            classId,
            subjectId,
            academicYear: year,
            standardId
        });
        const questions = selectQuestionsForPrompt(stats);

        // No question-level evidence yet: say so, do not spend an AI call on nothing.
        if (questions.length === 0) {
            return {
                available: false,
                cached: false,
                standard,
                questionsAnalysed: 0,
                summary: '',
                misconceptions: []
            };
        }

        const cacheKey = `${String(req.schoolId)}:${unitKey}:${String(standardId)}:${questionFingerprint(questions)}`;
        const hit = cache.get(cacheKey);
        if (hit) return { ...hit, cached: true };

        const prompt = buildMisconceptionSummaryPrompt({ standard, questions });
        const response = await ai(prompt);
        const parsed = parseJson(response?.text || '');
        assertCondition(
            parsed && typeof parsed === 'object' && !Array.isArray(parsed),
            502,
            'The AI summary could not be read. Try again.',
            { code: 'MISCONCEPTION_SUMMARY_INVALID' }
        );

        const sanitized = sanitizeGeneratedFields(parsed, { skipKeys: [] });
        if (sanitized.problems.length) {
            logger.warn('misconception_summary_content_flagged', { problems: sanitized.problems });
        }
        const clean = sanitized.value || {};

        const byNumber = new Map(
            (Array.isArray(clean.questions) ? clean.questions : [])
                .map((entry) => [Number(entry?.number), entry])
                .filter(([number]) => Number.isInteger(number))
        );

        const misconceptions = questions.map((entry, index) => {
            const match = byNumber.get(index + 1) || {};
            return {
                question: entry.questionText,
                correctAnswer: entry.correctAnswer,
                likelyMisconception: toText(match.likelyMisconception),
                teachingMove: toText(match.teachingMove)
            };
        });

        const summary = {
            available: true,
            cached: false,
            standard,
            questionsAnalysed: questions.length,
            summary: toText(clean.summary),
            misconceptions,
            generatedAt: now().toISOString()
        };
        remember(cacheKey, summary);
        return summary;
    };

    return { getSummary };
};

export const misconceptionSummaryService = createMisconceptionSummaryService();

export default misconceptionSummaryService;
