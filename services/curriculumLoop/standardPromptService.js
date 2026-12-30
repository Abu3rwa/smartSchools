/**
 * Copy prompt per standard. Builds one ready-to-paste prompt for the teacher's
 * own AI tool from what the Academic Excellence screen already shows: the
 * standard, the group that needs support (Not yet, or Approaching), their
 * scores and the questions they missed most, with the correct and wrong
 * answers. Stored filler questions are left out. Nothing is created, saved or sent here and no AI runs.
 *
 * Students appear only as "Student 1, Student 2…", reshuffled on every copy;
 * names, emails and long numbers are blanked out of any copied text. The prompt
 * tells the AI to teach the same ideas with new questions, never to copy the
 * missed questions or any test or exam questions, and never to mention a test.
 */

import { CONTENT_RULES } from '../aiPromptSafety.js';
import { QUESTION_PROBLEMS, findQuestionProblem, withoutCode } from '../../utils/questionQuality.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { unitResultsService } from './unitResultsService.js';
import {
    SUPPORT_PROMPT_CSV_HEADERS,
    aggregateMissedQuestions,
    assignStudentRefs
} from './supportPromptService.js';
import Standard from '../../models/Standard.js';
import Class from '../../models/Class.js';
import Subject from '../../models/Subject.js';
import PracticeAttempt from '../../models/PracticeAttempt.js';

export const STANDARD_PROMPT_KINDS = ['live_lesson', 'google_form', 'in_app', 'study_guide', 'full_pack'];
export const STANDARD_PROMPT_GROUPS = ['not_yet', 'approaching'];
const MAX_MISSED = 8;
const MAX_WRONG_ANSWER_QUESTIONS = 6;

const toId = (value) => (value ? String(value) : '');
const toText = (value) => String(value ?? '').trim();

const STATUS_WORDS = {
    not_yet: 'Not yet',
    approaching: 'Approaching',
    meets: 'Meets',
    exceeds: 'Exceeds'
};

// One student's line: the ref, the status and the score the teacher sees.
export const studentLine = (ref, cell) => {
    const rule = cell?.teachingStatus?.rule;
    if (rule && rule.state !== 'not_counted') {
        const status = STATUS_WORDS[rule.status || rule.leaning] || 'Not yet';
        const score = Number.isFinite(Number(rule.scale4)) ? Number(rule.scale4).toFixed(2) : '?';
        const percent = Number.isFinite(Number(rule.percent)) ? `${Math.round(Number(rule.percent))}%` : '';
        const early = rule.state === 'early_read' ? ' (early read, few questions so far)' : '';
        return `${ref}: ${status}, ${score} of 4${percent ? ` (${percent})` : ''}${early}`;
    }
    const percent = Number(cell?.latest?.percent);
    return Number.isFinite(percent)
        ? `${ref}: not yet, latest ${Math.round(percent)}%`
        : `${ref}: no score yet`;
};

const missedLine = (item, index) => {
    const wording = toText(item.questionText) || `question ${item.questionNumber ?? item.questionKey}`;
    return `${index + 1}. ${wording} (missed by ${item.missed} of ${item.answered} who answered)`;
};

const wrongAnswerBlock = (entry, index) => {
    const parts = [`${index + 1}. ${entry.questionText}`];
    if (entry.correctAnswer) parts.push(`   Correct answer: ${entry.correctAnswer}`);
    if (entry.wrongChoices.length) {
        parts.push(`   Wrong answers chosen: ${entry.wrongChoices
            .map((choice) => `"${choice.text}" (${choice.count})`)
            .join(', ')}`);
    }
    if (entry.otherWrong) parts.push(`   Other wrong answers (wording not shared): ${entry.otherWrong}`);
    return parts.join('\n');
};

const MAX_QUESTION_DETAILS = 10;

// Stored filler questions say nothing about the skill, so they never reach the prompt.
const isFiller = (question) => findQuestionProblem(question) === QUESTION_PROBLEMS.STOCK_WORDING;
const rowsWithoutFiller = (rows) => (Array.isArray(rows) ? rows : []).map((row) => (
    Array.isArray(row?.questions)
        ? { ...row, questions: row.questions.filter((question) => !isFiller(question)) }
        : row
));

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Blanks out anything personal that may sit inside copied question or answer
 * text: the class's student names (whole names and each part of 3+ letters),
 * email addresses and long numbers such as ids or phone numbers.
 */
export const makeScrubber = (students = []) => {
    const parts = new Set();
    for (const student of Array.isArray(students) ? students : []) {
        const name = toText(student?.name);
        if (!name) continue;
        parts.add(name);
        for (const part of name.split(/\s+/)) if (part.length >= 3) parts.add(part);
    }
    const names = [...parts].sort((a, b) => b.length - a.length).map(escapeRegExp);
    const namePattern = names.length
        ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join('|')})(?![\\p{L}\\p{N}])`, 'giu')
        : null;
    return (value) => {
        let text = toText(value);
        if (!text) return text;
        text = text.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email removed]');
        text = text.replace(/\b[0-9a-f]{24}\b/gi, '[id removed]');
        text = text.replace(/\d{9,}/g, '[number removed]');
        if (namePattern) text = text.replace(namePattern, '[name]');
        return text;
    };
};

// An answer is forwarded only when it is one of the question's own options
// (shown as "B. its words"). Typed answers are counted, never quoted.
const optionAnswer = (options, value) => {
    const answer = toText(value);
    if (!answer) return null;
    const list = Array.isArray(options) ? options : [];
    const byLabel = list.find((option) => toText(option?.label) && toText(option.label).toLowerCase() === answer.toLowerCase());
    if (byLabel) return toText(byLabel.text) ? `${toText(byLabel.label)}. ${toText(byLabel.text)}` : toText(byLabel.label);
    const byText = list.find((option) => toText(option?.text) && toText(option.text) === answer);
    if (byText) return toText(byText.label) ? `${toText(byText.label)}. ${toText(byText.text)}` : toText(byText.text);
    return null;
};

const correctAnswerText = (question) => {
    const raw = toText(question?.correctAnswer);
    if (!raw) return '';
    return optionAnswer(question?.options, raw) || raw;
};

/**
 * Summarize eligible answered questions across sources, most-missed first.
 * Callers choose a limit and decide whether assessment text may be shared.
 */
export const groupQuestionDetails = (rows = [], { studentIds = [], standardId, limit = 12 } = {}) => {
    const group = new Set((Array.isArray(studentIds) ? studentIds : []).map(toId));
    const stats = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        if (!row || !group.has(toId(row.studentId))) continue;
        if (standardId && toId(row.standardId) !== toId(standardId)) continue;
        if (row.pending === true || row.status === 'pending' || row.setAside === true) continue;
        for (const question of Array.isArray(row.questions) ? row.questions : []) {
            const questionKey = toText(question?.questionKey);
            if (!questionKey) continue;
            const key = `${row.sourceType}:${toId(row.sourceId)}:${questionKey}`;
            if (!stats.has(key)) {
                const keyText = questionKey.startsWith('text:') ? questionKey.slice(5) : '';
                stats.set(key, {
                    questionText: (toText(question.questionText) || (row.sourceType === 'standards_test' ? questionKey : keyText)).slice(0, 400),
                    questionNumber: Number.isFinite(Number(question.questionNumber)) ? Number(question.questionNumber) : null,
                    sourceTitle: toText(row.sourceTitle),
                    correctAnswer: '',
                    answers: 0,
                    right: 0,
                    students: new Set(),
                    wrongByAnswer: new Map(),
                    otherWrong: 0
                });
            }
            const stat = stats.get(key);
            if (!stat.correctAnswer) stat.correctAnswer = correctAnswerText(question);
            stat.answers += 1;
            stat.students.add(toId(row.studentId));
            if (question.isCorrect === true) {
                stat.right += 1;
                continue;
            }
            const chosen = optionAnswer(question.options, question.chosenOption);
            if (chosen) stat.wrongByAnswer.set(chosen, (stat.wrongByAnswer.get(chosen) || 0) + 1);
            else stat.otherWrong += 1;
        }
    }
    return [...stats.values()]
        .map((stat) => ({
            questionText: stat.questionText,
            questionNumber: stat.questionNumber,
            sourceTitle: stat.sourceTitle,
            correctAnswer: stat.correctAnswer,
            answers: stat.answers,
            right: stat.right,
            wrong: stat.answers - stat.right,
            students: stat.students.size,
            wrongAnswers: [...stat.wrongByAnswer.entries()]
                .map(([text, count]) => ({ text, count }))
                .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)),
            otherWrong: stat.otherWrong
        }))
        .sort((a, b) => (b.wrong - a.wrong)
            || ((b.wrong / b.answers) - (a.wrong / a.answers))
            || a.questionText.localeCompare(b.questionText))
        .slice(0, limit);
};

const questionDetailBlock = (item, index) => {
    const wording = item.questionText
        || `Question ${item.questionNumber ?? '?'}${item.sourceTitle ? ` of "${item.sourceTitle}"` : ''} (wording not recorded)`;
    const lines = [`${index + 1}. ${wording}`];
    if (item.sourceTitle) lines.push(`   From: ${item.sourceTitle}`);
    lines.push(`   Correct answer: ${item.correctAnswer || 'not recorded'}`);
    lines.push(`   Right: ${item.right} of ${item.answers} answers (${item.students} students answered)`);
    if (item.wrongAnswers.length) {
        lines.push(`   Wrong answers chosen: ${item.wrongAnswers.map((entry) => `"${entry.text}" (${entry.count})`).join(', ')}`);
    }
    if (item.otherWrong) lines.push(`   Other wrong answers (typed by students, wording not shared): ${item.otherWrong}`);
    return lines.join('\n');
};

const today = (now) => {
    const date = now instanceof Date ? now : new Date(now || Date.now());
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const INTERACTIVE_RULE = 'Every question must be interactive with answers to click or tap: multiple choice (options A-D) or true/false only. No typed-answer, short-answer or open text questions.';

const liveLessonPart = (code) => `A LIVE LESSON (teach and review in one lesson):
- The number of teaching slides I chose: a short warm-up, the idea explained simply, worked examples and guided practice, with check-for-understanding questions spread through the lesson, each with the correct answer and a one-line explanation.
- ${INTERACTIVE_RULE}
- In the speaker notes of every question slide, put this on its own line: "Standard: ${code}". Only the teacher sees the notes, and my app reads that line. Never put the code on the slide itself.
- Give it as a Google Slides deck, and also as plain text with one block per slide (Slide title, Content, Question, Options A-D, Correct answer, Speaker notes) so I can paste it into my live lesson builder.`;

const GOOGLE_FORM_PART = `A GOOGLE FORM QUIZ:
- The number of new questions I chose, in quiz mode, with the correct answers and points set, and short feedback for each wrong answer.
- ${INTERACTIVE_RULE} In Google Forms use only Multiple choice or Checkboxes, never Short answer or Paragraph.
- Use the short title as the form title.`;

const IN_APP_PART = `IN-APP ASSESSMENT QUESTIONS (CSV for my app's question import):
- The number of new questions I chose, as CSV rows with exactly these headers, comma-separated, one row per question:
${SUPPORT_PROMPT_CSV_HEADERS.join(',')}
- ${INTERACTIVE_RULE} Use question_type multiple_choice or true_false, and put the correct option letter (A-D) in correct_answer.
- Save it as a .csv file.`;

const STUDY_GUIDE_PART = `A STUDY GUIDE PDF for students (A4, 2 pages, text 12 pt or larger):

Page 1, teaching:
- Top: two blank lines to write on, "Name: ____________________" and "Date: ______________".
- The short title, then one friendly sentence that says what students will learn.
- "What to know": 2 to 4 cards, one for each key idea or step. Each card has a simple icon, a meaning in 1 or 2 short sentences, and one example.
- "Watch me": one worked example, solved in 2 to 4 numbered steps.
- "Be careful": the 2 or 3 biggest mistakes, as a small table: Example, Wrong, Right with a short reason. Use new examples, and never say that anyone in the class made these mistakes.

Page 2, "Your turn":
- The number of new practice items I chose, from easy to harder, mostly on the biggest mistakes. Use multiple choice or true/false, with clear letters or buttons to circle. If they don't fit with clear spacing, use one more page.
- End with a small "Need help? Ask yourself:" box with 2 or 3 short questions that give no answers away.

Fit the guide to the skill:
- Choose the key ideas from the skill itself: kinds of words, parts of a text, steps of a method or parts of a paragraph.
- Reading skill: write a short original text with numbered paragraphs for the practice items, and a different, shorter text for "Watch me". The guide may be 3 pages.
- Writing skill: show one short model with its parts colour-coded. In the practice items, students choose the best sentence, order or correction. Then add one "Now you write" task with blank lines. It is extra and does not count in the number I chose.
- Maths or science skill: show every step, and use clear diagrams, number lines or tables where they help.

Colour code:
- Give each key idea its own colour and use it for that idea everywhere on the teaching page: card, highlighted words, worked example and mistakes table.
- Use dark, clear colours for words, such as blue, green and orange, with very light tints behind them.
- Never use colour alone. Give each idea its own line style (solid, dashed, dotted) or icon too, so it still works in black and white.
- Do not colour-code words in the practice items, because that gives answers away.

Fonts and printing:
- Use a friendly rounded font for headings, such as Fredoka, and a clear font for text, such as Nunito, or the nearest fonts you have. For Arabic, use a clear Arabic font and a right-to-left layout. Embed the fonts.
- White page, light tints, no large dark blocks, and margins of at least 12 mm. Nothing may be cut off or split across pages.

A SEPARATE ANSWER KEY PDF for the teacher:
- For each item: the correct answer, a one-line reason and the mistake it practises.`;

const OPTIONAL_STUDY_GUIDE_PART = `ONLY IF I SAID YES TO THE PDF: ${STUDY_GUIDE_PART}`;

const partsFor = (kind, code) => {
    if (kind === 'live_lesson') return [liveLessonPart(code), OPTIONAL_STUDY_GUIDE_PART];
    if (kind === 'google_form') return [GOOGLE_FORM_PART, OPTIONAL_STUDY_GUIDE_PART];
    if (kind === 'in_app') return [IN_APP_PART, OPTIONAL_STUDY_GUIDE_PART];
    if (kind === 'study_guide') return [STUDY_GUIDE_PART];
    return [liveLessonPart(code), GOOGLE_FORM_PART, IN_APP_PART, OPTIONAL_STUDY_GUIDE_PART];
};

// What the AI asks the teacher before it makes anything, per kind. Each ask
// is a set of choices to tap, never an open question.
const SLIDES_ASK = 'How many teaching slides for the live lesson? Choices: 6, 8, 10, 12, Other';
const formAsk = 'How many questions for the Google Form quiz? Choices: 5, 8, 10, 15, Other';
const inAppAsk = 'How many questions for the in-app quiz? Choices: 5, 8, 10, 15, Other';
const PDF_ASK = 'Do you also want a study guide PDF? Choices: Yes, No';
const PRACTICE_ASK = 'How many practice items in the study guide? Choices: 4, 6, 8, Other';

export const asksFor = (kind) => {
    if (kind === 'live_lesson') return [SLIDES_ASK, PDF_ASK];
    if (kind === 'google_form') return [formAsk, PDF_ASK];
    if (kind === 'in_app') return [inAppAsk, PDF_ASK];
    if (kind === 'study_guide') return [PRACTICE_ASK];
    return [SLIDES_ASK, formAsk, inAppAsk, PDF_ASK];
};

const askFirstBlock = (kind) => `BEFORE YOU MAKE ANYTHING, ASK ME FIRST:
${asksFor(kind).map((ask, index) => `${index + 1}. ${ask}`).join('\n')}${kind === 'study_guide' ? '' : '\n(If I say Yes to the PDF, also ask: ' + PRACTICE_ASK + ')'}
- Ask these as clickable choices I can tap: use your multiple-choice or option buttons if you have them. If you don't, show each choice as a numbered option so I can answer with one number. Don't ask open text questions.
- If I pick Other, then ask me for the number.
- Ask them all together in one message, then wait. Don't create any file until I have answered.`;

const REQUEST_LABELS = {
    live_lesson: 'a live lesson',
    google_form: 'a Google Form quiz',
    in_app: 'in-app assessment questions',
    study_guide: 'a study guide PDF',
    full_pack: 'a full support pack (live lesson, Google Form quiz, in-app questions, and a study guide PDF if I want one)'
};

// The files are made outside the app, so a {{student}} token would never be
// filled in. Printed pages leave a blank line for the name instead.
const PROMPT_PRIVACY_RULES = `PRIVACY (must always hold):
- You do not know any student's name, email, phone, address or other identifier, and you must never invent one.
- Where a student's name belongs, leave a blank line to write on. Never print "Student 1" or a score.
- Never write the name of any student, family member or school staff member.
- Never describe or infer a student's appearance, family, nationality, religion, health or disability.`;

/**
 * The prompt text. Pure, so it can be tested without a database.
 */
export const buildStandardPrompt = ({
    subject = '',
    grade = '',
    standard = {},
    group = 'not_yet',
    kind = 'full_pack',
    lang = 'en',
    studentLines = [],
    mostMissed = [],
    wrongAnswers = [],
    questionDetails = [],
    moreQuestions = 0,
    groupSize = 0,
    date = ''
}) => {
    const code = toText(standard.code) || toText(standard.name) || 'the standard';
    const name = toText(standard.name);
    const description = toText(standard.description);
    const skillName = withoutCode(name, code) || withoutCode(description, code) || 'this skill';
    const groupWords = group === 'approaching'
        ? 'students who are close to meeting this standard and need practice to make it secure'
        : 'students who have not yet met this standard and need it retaught';
    const subjectFolder = toText(subject) || 'the subject';
    const languageLine = lang === 'ar'
        ? 'Write everything for students in Modern Standard Arabic (no dialect, no religious formulas).'
        : 'Write everything in English.';

    let missedBlock;
    let wrongBlock = '';
    if (questionDetails.length) {
        missedBlock = questionDetails.map(questionDetailBlock).join('\n')
            + (moreQuestions ? `\n(${moreQuestions} more missed questions are left out to keep this short.)` : '');
    } else {
        missedBlock = mostMissed.length
            ? mostMissed.map(missedLine).join('\n')
            : 'No question-level results were recorded for this group yet.';
        wrongBlock = wrongAnswers.length
            ? `\n\nWRONG ANSWERS THEY CHOSE (to understand their mistakes only):\n${wrongAnswers.map(wrongAnswerBlock).join('\n')}`
            : '';
    }

    return `You are an experienced teacher helping me prepare support for one group of my students on one skill. Use the information below to decide what they need.

ABOUT THE SKILL (for you, not for students):
Subject: ${toText(subject) || 'not specified'}
Grade: ${toText(grade) || 'not specified'}
Skill: ${skillName}
Standard code: ${code}
${description ? `Standard text: ${description}\n` : ''}Group: ${groupWords}.

STUDENTS IN THE GROUP: ${groupSize || studentLines.length} (refs only, scores out of 4)
${studentLines.length ? studentLines.join('\n') : 'No students are listed.'}

THE GROUP'S MISSED QUESTIONS, MOST-MISSED FIRST (for understanding their mistakes only):
${missedBlock}${wrongBlock}

HOW TO USE THESE ANSWERS:
- Find the 2 or 3 biggest misunderstandings about the skill and build everything around them.
- Ignore any question that does not test the skill.
- If a correct answer is "not recorded", work it out yourself. If you can't be sure, don't use that question.
- With only a few answers, treat a pattern as a clue, not a fact. If no questions are listed, cover the usual mistakes on this skill.

WHAT I NEED: ${REQUEST_LABELS[kind] || REQUEST_LABELS.full_pack}, aimed at what these students missed most.

${askFirstBlock(kind)}

SHORT TITLE: write a plain title for the skill, up to 6 words, with no code. Use the same short title in every file.

THEN MAKE:
${partsFor(kind, code).join('\n\n')}

RULES FOR THE CONTENT:
- ${languageLine} This includes titles, headings and labels.
- Write for the grade above. Use everyday words, short sentences and one idea in each sentence. Give a simple meaning the first time you use a subject word, because some students may still be learning the language of the lesson.
- Teach and review the same ideas with all-new questions, examples and texts. Never copy or reword the questions listed above, and never use questions from any test or exam.
- Never mention a test, exam or assessment in anything students will see.
- Never show a standard code in anything students will see, including titles, headers, footers, slides, forms, questions and file names.
- Every question must have only one right answer, unless it says to choose more than one. Wrong choices should match mistakes students really make.
- Make everything attractive and clear, in colours that also work when printed in black and white.

SAVING THE FILES:
- If you can use my Google Drive, save every file in my main teaching folder, inside a topic folder for ${subjectFolder}, then a folder named ${code} (use the folders that are already there, and create them only if they don't exist). Name each file "<short title> - <what it is> - ${date || 'today'}".
- Then give me a link to open or download each file.
- If you can't reach my Drive, give me each file to download instead.

${PROMPT_PRIVACY_RULES}

${CONTENT_RULES}

BEFORE YOU GIVE ME THE FILES, CHECK AND FIX:
1. No standard code, student ref or score is in anything students will see.
2. You answered every question yourself, and every answer key is right.
3. No question is copied or reworded from the list above.
4. The number of slides, questions or practice items matches what I chose.
5. You looked at every page or slide: nothing is cut off, overlapping or hard to read.
6. The study guide, if you made one, has the Name and Date lines, uses one colour for each idea, works in black and white, and gives no colour clues in the practice items.`;
};

export const createStandardPromptService = ({
    resultsService = unitResultsService,
    models = { Standard, Class, Subject, PracticeAttempt },
    shuffle,
    now = () => new Date()
} = {}) => {
    const getPrompt = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        standardId,
        group = 'not_yet',
        kind = 'full_pack',
        lang = 'en'
    }) => {
        const safeGroup = STANDARD_PROMPT_GROUPS.includes(group) ? group : 'not_yet';
        const safeKind = STANDARD_PROMPT_KINDS.includes(kind) ? kind : 'full_pack';
        const safeLang = lang === 'ar' ? 'ar' : 'en';

        // The results call checks the teacher's access to the class and subject.
        const results = unitKey
            ? await resultsService.getUnitResults({
                req, classId, subjectId, academicYear, unitKey, includeEvidenceRows: true
            })
            : await resultsService.getClassResults({ req, classId, subjectId, academicYear, includeEvidenceRows: true });
        const summary = (Array.isArray(results?.standardSummaries) ? results.standardSummaries : [])
            .find((entry) => toId(entry?.standardId) === toId(standardId));
        assertCondition(summary, 404, 'The standard is not part of these results', { code: 'UNIT_STANDARD_NOT_FOUND' });

        const studentIds = (safeGroup === 'approaching'
            ? summary.approachingStudentIds
            : summary.notYetStudentIds) || [];
        assertCondition(studentIds.length > 0, 400, 'No students are in this group', {
            code: 'STANDARD_PROMPT_NO_STUDENTS'
        });

        const [standardDoc, classDoc, subjectDoc] = await Promise.all([
            models.Standard.findOne({ _id: standardId, school: req.schoolId }).select('code name description').lean(),
            models.Class.findById(classId).select('grade').lean(),
            models.Subject.findById(subjectId).select('name').lean()
        ]);
        const resultStandard = (Array.isArray(results.standards) ? results.standards : [])
            .find((entry) => toId(entry?.id) === toId(standardId)) || {};

        // Students appear only as "Student 1, Student 2...": never a name,
        // email or id.
        const shuffled = assignStudentRefs(studentIds, shuffle);
        const refs = shuffled.refs.map((entry, index) => ({ ...entry, ref: `Student ${index + 1}` }));
        const refByStudent = new Map(refs.map((entry) => [entry.studentId, entry.ref]));
        const cellByStudent = new Map((Array.isArray(results.cells) ? results.cells : [])
            .filter((cell) => cell && toId(cell.standardId) === toId(standardId))
            .map((cell) => [toId(cell.studentId), cell]));
        const studentLines = refs.map((entry) => studentLine(entry.ref, cellByStudent.get(entry.studentId)));

        // The whole group's answers on this standard, most-missed first, with
        // the wording, the correct answer and each wrong option chosen. The
        // AI needs these to see the mistakes; any student name, email or long
        // number that turns up in that text is blanked out first.
        const scrub = makeScrubber(results?.students);
        const mostMissed = ((safeGroup === 'approaching'
            ? summary.approachingMostMissed
            : summary.mostMissed) || []).filter((item) => !isFiller(item)).slice(0, MAX_MISSED)
            .map((item) => ({ ...item, questionText: scrub(item?.questionText), sourceTitle: scrub(item?.sourceTitle) }));
        const code = toText(standardDoc?.code || resultStandard.code);
        const allDetails = groupQuestionDetails(rowsWithoutFiller(results?.evidence?.rows), {
            studentIds, standardId, limit: Infinity
        }).filter((detail) => detail.wrong > 0);
        const questionDetails = allDetails.slice(0, MAX_QUESTION_DETAILS).map((detail) => ({
            ...detail,
            questionText: scrub(detail.questionText),
            sourceTitle: withoutCode(scrub(detail.sourceTitle), code),
            correctAnswer: scrub(detail.correctAnswer),
            wrongAnswers: detail.wrongAnswers.map((answer) => ({ ...answer, text: scrub(answer.text) }))
        }));
        const moreQuestions = Math.max(0, allDetails.length - questionDetails.length);

        const attempts = questionDetails.length ? [] : await models.PracticeAttempt.find({
            school: req.schoolId,
            student: { $in: studentIds },
            standard: standardId,
            status: { $in: ['answered', 'pending_review'] }
        }).select('student questionText correctAnswer options studentAnswer isCorrect teacherOverride').lean();
        const wrongAnswers = aggregateMissedQuestions(attempts.filter((attempt) => !isFiller(attempt)), refByStudent).slice(0, MAX_WRONG_ANSWER_QUESTIONS)
            .map((entry) => ({
                ...entry,
                questionText: scrub(entry.questionText),
                correctAnswer: scrub(entry.correctAnswer),
                wrongChoices: (entry.wrongChoices || []).map((choice) => ({ ...choice, text: scrub(choice.text) }))
            }));

        const prompt = buildStandardPrompt({
            subject: subjectDoc?.name || '',
            grade: classDoc?.grade ?? '',
            standard: {
                code,
                name: standardDoc?.name || resultStandard.name || '',
                description: standardDoc?.description || ''
            },
            group: safeGroup,
            kind: safeKind,
            lang: safeLang,
            studentLines,
            mostMissed,
            wrongAnswers,
            questionDetails,
            moreQuestions,
            groupSize: studentIds.length,
            date: today(now())
        });

        return { prompt, group: safeGroup, kind: safeKind, studentCount: studentIds.length };
    };

    return { getPrompt };
};

export const standardPromptService = createStandardPromptService();

export default standardPromptService;
