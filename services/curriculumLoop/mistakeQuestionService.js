/**
 * Practice questions written from what a group of students got wrong on one
 * skill. The teacher reads, edits or removes every question before anything is
 * sent; nothing is saved here.
 *
 * The model sees the skill, the grade, each student's level and the choices
 * they made as "Student 1, Student 2". Names, emails, long numbers and answers
 * students typed themselves never leave the server.
 */

import aiService from '../aiservice.js';
import { CONTENT_RULES, PRIVACY_RULES, inspectGeneratedText } from '../aiPromptSafety.js';
import { logAIUsage } from '../../utils/aiUsageTracker.js';
import { balanceTrueFalse, findQuestionProblem, showsCode } from '../../utils/questionQuality.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { sanitizeImportedQuestions } from '../standardAssignmentService.js';
import { groupQuestionDetails, makeScrubber, studentLine } from './standardPromptService.js';
import { assignStudentRefs } from './supportPromptService.js';
import { supportPackService } from './supportPackService.js';
import { unitResultsService } from './unitResultsService.js';

const MAX_MISTAKES = 10;
const LANGUAGES = { en: 'English', ar: 'Modern Standard Arabic' };

const toId = (value) => (value ? String(value) : '');
const toKey = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const MAX_TEACHING = 2000;
const ANSWER_LABELS = { en: 'Answer:', ar: 'الإجابة:' };
const toLines = (value) => String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n');

const PLAIN_TEXT_RULE = 'Write plain text only: no Markdown, asterisks or backticks.';

// Slides and questions show text as written, so Markdown would reach students as symbols.
export const stripMarkdown = (value) => String(value || '')
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '$1')
    .replace(/(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1');

const plainQuestion = (question) => ({
    ...question,
    questionText: stripMarkdown(question?.questionText),
    explanation: stripMarkdown(question?.explanation),
    options: Array.isArray(question?.options)
        ? question.options.map((option) => ({ ...option, text: stripMarkdown(option?.text) }))
        : []
});

const modelName = () => process.env.OPENAI_MODEL || 'gpt-5.4-mini';

export const toMistakes = ({ rows, studentIds, standardId, scrub = (text) => text }) => (
    groupQuestionDetails(rows, { studentIds, standardId, limit: Infinity })
        .filter((detail) => detail.wrong > 0 && detail.questionText)
        .slice(0, MAX_MISTAKES)
        .map((detail, index) => ({
            ref: `M${index + 1}`,
            question: scrub(detail.questionText),
            correctAnswer: scrub(detail.correctAnswer),
            missed: detail.wrong,
            answered: detail.answers,
            choices: detail.wrongAnswers.map((answer) => ({ text: scrub(answer.text), count: answer.count })),
            typedWrong: detail.otherWrong
        }))
);

const mistakeLine = (mistake) => {
    const parts = [`${mistake.ref}: "${mistake.question}" - missed in ${mistake.missed} of ${mistake.answered} answers.`];
    if (mistake.correctAnswer) parts.push(`Correct answer: "${mistake.correctAnswer}".`);
    if (mistake.choices.length > 0) {
        parts.push(`Wrong choices: ${mistake.choices.map((choice) => `"${choice.text}" (${choice.count})`).join(', ')}.`);
    }
    if (mistake.typedWrong > 0) parts.push(`Typed wrong answers, not shown: ${mistake.typedWrong}.`);
    return `- ${parts.join(' ')}`;
};

export const buildQuestionPrompt = ({
    subject, grade, standard, studentLines, mistakes, count, language, avoid = []
}) => `You are an experienced teacher writing short practice for students who have not yet mastered one skill.

Subject: ${subject || 'not given'}
Grade: ${grade || 'not given'}
Skill: ${standard.name}
${standard.description ? `What it asks for: ${standard.description}\n` : ''}Students:
${studentLines.join('\n')}

${mistakes.length > 0
        ? `What they got wrong:\n${mistakes.map(mistakeLine).join('\n')}`
        : 'Only total marks are known, so cover the usual mistakes on this skill.'}

Write ${count} new questions in ${LANGUAGES[language]}.
- Each question practises the thinking behind one of the mistakes above. Put its label in "mistake", or "" when it answers none of them.
- Never copy or reword a question listed above, and never repeat a question.
- Start easy and get slightly harder. Keep sentences short and right for the grade.
- "questionType" is "multiple_choice" with exactly four different options labelled A, B, C, D and "correctAnswer" one of those letters, or "true_false" with no options and "correctAnswer" "True" or "False". Use mostly multiple_choice, and make about half of the true_false answers "True".
- The wrong options should tempt a student who makes the same mistake, and only one option may be right.
- If a question needs a text, write a short original one inside "questionText".
- "explanation" says in one short sentence why the answer is right.
- Never mention a standard code, a test or an exam.
- ${PLAIN_TEXT_RULE}
${avoid.length > 0 ? `\nDo not write these again:\n${avoid.map((text) => `- ${text}`).join('\n')}\n` : ''}
${PRIVACY_RULES}

${CONTENT_RULES}

Required JSON schema:
{ "questions": [ { "mistake": "M1", "questionText": "string", "questionType": "multiple_choice | true_false", "options": [ { "label": "A", "text": "string" } ], "correctAnswer": "string", "explanation": "string", "difficulty": "easy | medium | hard" } ] }`;

export const buildTeachingPrompt = ({
    subject, grade, standard, studentLines, mistakes, language
}) => `You are an experienced teacher preparing two slides for students who have not yet mastered one skill. Many of them are still learning the language of the lesson.

Subject: ${subject || 'not given'}
Grade: ${grade || 'not given'}
Skill: ${standard.name}
${standard.description ? `What it asks for: ${standard.description}\n` : ''}Students:
${studentLines.join('\n')}

${mistakes.length > 0
        ? `What they got wrong:\n${mistakes.map(mistakeLine).join('\n')}`
        : 'Only total marks are known, so help with the usual mistakes on this skill.'}

Write in ${LANGUAGES[language]}:
- "explanation": 2 to 4 short sentences that explain the skill to the students in simple words. Put each sentence on its own line. Help with the mistakes above, but never mention that anyone made them.
- "example": one new worked example. First the question, then "steps" as 1 to 3 short lines of thinking, then the answer. Never copy or reword a question listed above.
- Never mention a standard code, a test or an exam.
- ${PLAIN_TEXT_RULE}

${PRIVACY_RULES}

${CONTENT_RULES}

Required JSON schema:
{ "explanation": "string", "example": { "question": "string", "steps": ["string"], "answer": "string" } }`;

const isSafe = (question) => [
    question.questionText,
    question.explanation,
    ...question.options.map((option) => option.text)
].every((text) => !text || inspectGeneratedText(text).ok);

/** Why a question was written, in numbers the screen can put into words. */
const reasonFor = (mistake) => {
    if (!mistake) return null;
    const [choice] = mistake.choices;
    return choice
        ? { kind: 'choice', count: choice.count, answered: mistake.answered, choice: choice.text }
        : { kind: 'missed', count: mistake.missed, answered: mistake.answered, question: mistake.question };
};

export const createMistakeQuestionService = ({
    results = unitResultsService,
    materials = supportPackService,
    ai = aiService,
    logUsage = logAIUsage,
    sanitizeQuestions = sanitizeImportedQuestions,
    shuffle
} = {}) => {
    const loadContext = async ({ req, classId, subjectId, academicYear, unitKey, standardId, studentIds }) => {
        // The results call checks the teacher's access to the class and subject.
        const unitResults = await results.getUnitResults({
            req, classId, subjectId, academicYear, unitKey, includeEvidenceRows: true
        });
        const roster = new Set((unitResults.students || []).map((student) => toId(student.id)));
        const chosen = [...new Set((studentIds || []).map(toId))].filter((id) => roster.has(id));
        assertCondition(chosen.length > 0, 400, 'Choose at least one student', { code: 'RESPOND_NO_STUDENTS' });
        assertCondition(
            (unitResults.standards || []).some((standard) => toId(standard.id) === toId(standardId)),
            404,
            'The skill is not part of this unit',
            { code: 'UNIT_STANDARD_NOT_FOUND' }
        );

        const { standard, classDoc, subjectName } = await materials.loadStandardContext({
            req,
            cycle: { class: classId, subject: subjectId, standard: standardId }
        });
        const scrub = makeScrubber(unitResults.students);
        const cells = new Map((unitResults.cells || [])
            .filter((cell) => toId(cell.standardId) === toId(standardId))
            .map((cell) => [toId(cell.studentId), cell]));
        const { refs } = assignStudentRefs(chosen, shuffle);

        return {
            subject: subjectName,
            grade: String(classDoc.grade ?? ''),
            standard: {
                name: standard.name || standard.description || '',
                description: standard.name ? standard.description || '' : ''
            },
            standardCode: standard.code || '',
            studentLines: refs.map((entry, index) => studentLine(`Student ${index + 1}`, cells.get(entry.studentId))),
            mistakes: toMistakes({ rows: unitResults.evidence?.rows, studentIds: chosen, standardId, scrub }),
            studentIds: chosen
        };
    };

    const getMistakes = async (payload) => {
        const { studentIds: _studentIds, standardCode: _standardCode, ...context } = await loadContext(payload);
        return context;
    };

    /** One call to the model, with its credits recorded. Null when it did not answer. */
    const askModel = async ({ req, feature, prompt, metadata }) => {
        let reply;
        try {
            reply = await ai.generateStructuredJson({ prompt, modelName: modelName(), maxRetries: 1 });
        } catch {
            return null;
        }
        await logUsage({
            model: reply.modelName || modelName(),
            feature,
            schoolId: req.schoolId,
            userId: req.user?._id,
            entityType: 'Standard',
            metadata,
            response: {
                inputtokenCount: reply.tokenUsage?.input || 0,
                outputtokenCount: reply.tokenUsage?.output || 0,
                totalTokenCount: reply.tokenUsage?.total || 0
            }
        });
        return reply;
    };

    const writeQuestions = async ({ count, language = 'en', avoid = [], ...scope }) => {
        const context = await loadContext(scope);
        const { req, classId, subjectId, standardId } = scope;
        const missedTexts = await materials.loadMissedTexts({
            req, cycle: { standard: standardId }, studentIds: context.studentIds
        });
        const taken = new Set([...missedTexts, ...avoid.map(toKey), ...context.mistakes.map((entry) => toKey(entry.question))]);
        const mistakesByRef = new Map(context.mistakes.map((mistake) => [mistake.ref, mistake]));

        const reply = await askModel({
            req,
            feature: 'support_practice_questions',
            prompt: buildQuestionPrompt({ ...context, count, language, avoid }),
            metadata: { classId: toId(classId), subjectId: toId(subjectId), standardId: toId(standardId), requested: count }
        });

        const written = [];
        for (const raw of Array.isArray(reply?.parsed?.questions) ? reply.parsed.questions : []) {
            if (written.length === count) break;
            if (!['multiple_choice', 'true_false'].includes(raw?.questionType)) continue;
            const { questions: [question] } = sanitizeQuestions([plainQuestion(raw)]);
            const key = toKey(question?.questionText);
            if (!question || taken.has(key) || !isSafe(question)) continue;
            if (findQuestionProblem(question, { standardCode: context.standardCode })) continue;
            taken.add(key);
            written.push({ ...question, reason: reasonFor(mistakesByRef.get(String(raw.mistake || '').trim())) });
        }
        const questions = balanceTrueFalse(written);
        assertCondition(questions.length > 0, 502, 'The AI could not write questions. Nothing was sent.', {
            code: 'AI_GENERATION_FAILED'
        });
        return { questions, requested: count };
    };

    /** The explanation and worked example of a live lesson, for the teacher to edit. */
    const writeTeaching = async ({ language = 'en', ...scope }) => {
        const context = await loadContext(scope);
        const { req, classId, subjectId, standardId } = scope;
        const reply = await askModel({
            req,
            feature: 'support_lesson_teaching',
            prompt: buildTeachingPrompt({ ...context, language }),
            metadata: { classId: toId(classId), subjectId: toId(subjectId), standardId: toId(standardId) }
        });
        const { explanation, example } = reply?.parsed || {};
        const teaching = {
            explanation: toLines(stripMarkdown(explanation)),
            example: toLines(stripMarkdown(example?.question && example?.answer
                ? [example.question, ...(Array.isArray(example.steps) ? example.steps : []), `${ANSWER_LABELS[language]} ${example.answer}`].join('\n')
                : ''))
        };
        const isUsable = Object.values(teaching).every((value) => (
            value && value.length <= MAX_TEACHING && inspectGeneratedText(value).ok && !showsCode(value, context.standardCode)
        ));
        assertCondition(isUsable, 502, 'The AI could not write the explanation. Nothing was saved.', {
            code: 'AI_GENERATION_FAILED'
        });
        return teaching;
    };

    return { getMistakes, writeQuestions, writeTeaching };
};

export const mistakeQuestionService = createMistakeQuestionService();
