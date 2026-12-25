// The rules for finished work: what may be offered, and how its questions are
// copied. Pure functions; the service next door loads the records.
// Only questions are ever copied. No answer, mark or name leaves the work.
import { resolvePracticeQuestionType } from '../../constants/practiceQuestionTypes.js';
import { ASSESSMENT_KIND, deriveAssessmentKind } from '../../utils/assessmentKind.js';
import { normalizeGradebookCategoryKey } from '../../utils/gradebookCategories.js';
import { parseStandardCodesFromNotes } from '../../utils/standardCodeNotes.js';
import { isAssessmentResultVisible } from '../assessment/resultVisibility.js';
import { canShowFormAnswerKey, googleFormResultState } from '../assessment/studentFormResult.js';
import { resolveInAppQuizWindowEnd } from '../inAppQuizService.js';
import { fieldsFromItem } from './questionFields.js';

export const WORK_KINDS = Object.freeze({ IN_APP: 'in_app', GOOGLE_FORM: 'google_form', LIVE_LESSON: 'live_lesson' });

const id = (value) => String(value?._id || value || '');
const text = (value) => String(value ?? '').trim();

/* ------------------------------------------------------------------ */
/* Never an exam or a test                                             */
/* ------------------------------------------------------------------ */

const EXAM_CATEGORIES = new Set(['test', 'monthly_test', 'midterm', 'midterm_exam', 'final', 'final_exam', 'semester_exam', 'exam', 'oral', 'practical']);
const EXAM_WORDS = /\b(?:exams?|tests?|mid-?terms?)\b|اختبار|امتحان|نهائي/i;
const DAILY_CATEGORIES = new Set(['homework', 'classwork', 'quiz']);

export const isExamCategory = (value) => EXAM_CATEGORIES.has(normalizeGradebookCategoryKey(value));
// A teacher who calls a quiz "Unit test" means a test.
export const isExamTitle = (value) => EXAM_WORDS.test(text(value));

/* ------------------------------------------------------------------ */
/* Closed and released                                                 */
/* ------------------------------------------------------------------ */

const isPast = (value, now) => {
    const time = value ? new Date(value).getTime() : Number.NaN;
    return Number.isFinite(time) && time <= now.getTime();
};

/**
 * In-app work (homework and classwork practice, and in-app quizzes):
 * closed   = the answering time has ended, or the due day is over;
 * released = the results are shown straight away, or their release time has
 *            come, or every handed-in result is released. An answer that
 *            still waits for a mark keeps the work back.
 */
export const inAppWorkState = ({ work, standard, linkedAssignment = null, entries = [], isUnitTest = false, now = new Date() }) => {
    if (!work || work.isActive === false || work.supportLink?.reteachCycle) return { offered: false, reason: 'not_offered' };
    // Questions students never got to see are not finished work.
    const flow = work.questionWorkflow;
    if (flow && flow.requireApprovalBeforeStudentAccess !== false && !['approved', 'published'].includes(flow.status)) {
        return { offered: false, reason: 'not_offered' };
    }
    const kind = deriveAssessmentKind(work, standard);
    const category = normalizeGradebookCategoryKey(work.gradebookCategory);
    let label = '';
    if (kind === ASSESSMENT_KIND.STANDARDS_PRACTICE) {
        const type = work.practiceConfig?.sessionType;
        if (DAILY_CATEGORIES.has(type)) label = type;
    } else if (kind === ASSESSMENT_KIND.GENERAL_TEST) {
        // The class card's own type decides where there is one: a quiz made
        // from a "Test" assignment is a test.
        const type = normalizeGradebookCategoryKey(linkedAssignment?.assignmentTypeKey);
        if (!isExamCategory(type) && !isExamCategory(category)) {
            label = DAILY_CATEGORIES.has(type) ? type : DAILY_CATEGORIES.has(category) ? category : '';
        }
    }
    if (!label || isUnitTest || isExamCategory(category) || isExamTitle(work.title) || isExamTitle(linkedAssignment?.title)) {
        return { offered: false, reason: 'exam_or_other' };
    }
    const endAt = work.practiceConfig?.availability?.endAt;
    const closed = endAt ? isPast(endAt, now) : isPast(resolveInAppQuizWindowEnd(work.dueDate), now);
    if (!closed) return { offered: false, reason: 'open' };
    const handedIn = entries.filter((entry) => ['submitted', 'released'].includes(entry.status));
    const waiting = handedIn.some((entry) => Number(entry.metadata?.pendingReviewCount || 0) > 0);
    const released = !waiting && (
        isAssessmentResultVisible(work.assessmentConfig, null, now)
        || (handedIn.length > 0 && handedIn.every((entry) => isAssessmentResultVisible(work.assessmentConfig, entry, now)))
    );
    return released ? { offered: true, label, closedAt: endAt || work.dueDate } : { offered: false, reason: 'not_released' };
};

/**
 * Google Form work:
 * closed   = the assignment is closed, or its due day has ended and it takes
 *            no late work;
 * released = at least one student handed it in, and every response that came
 *            in is marked and in the gradebook.
 */
export const googleFormWorkState = ({ assignment, typeCategory = '', submissions = [], gradings = [], grades = [], isUnitTest = false, now = new Date() }) => {
    if (!(assignment?.metadata?.googleForm?.questions || []).length || assignment.status === 'draft') return { offered: false, reason: 'not_offered' };
    const type = normalizeGradebookCategoryKey(assignment.assignmentTypeKey);
    if (isUnitTest || isExamCategory(type) || isExamCategory(typeCategory) || isExamTitle(assignment.title)) return { offered: false, reason: 'exam_or_other' };
    const label = DAILY_CATEGORIES.has(type) ? type : 'quiz';
    const shut = ['closed', 'archived'].includes(assignment.status);
    if (!shut && (assignment.allowLateSubmission || !canShowFormAnswerKey(assignment, now))) return { offered: false, reason: 'open' };
    const gradingBy = new Map(gradings.map((row) => [id(row.student), row]));
    const gradeBy = new Map(grades.map((row) => [id(row.student), row]));
    const released = submissions.length > 0 && submissions.every((submission) => googleFormResultState({
        submission, grading: gradingBy.get(id(submission.student)), grade: gradeBy.get(id(submission.student))
    }) === 'graded');
    return released ? { offered: true, label, closedAt: assignment.dueDate } : { offered: false, reason: 'not_released' };
};

/**
 * A live lesson: closed = the lesson has ended; released = only the question
 * slides whose results the teacher showed, or all of them once the replay is
 * shared with the class.
 */
export const liveLessonWorkState = ({ sessions = [] }) => {
    const ended = sessions.filter((session) => session.status === 'ended')
        .sort((a, b) => new Date(b.endedAt || 0) - new Date(a.endedAt || 0));
    if (ended.length === 0) return { offered: false, reason: 'open' };
    const title = ended[0].lessonSnapshot?.title || '';
    if (isExamTitle(title)) return { offered: false, reason: 'exam_or_other' };
    const slides = new Map();
    ended.forEach((session) => {
        const shown = new Set((session.revealedSlideIds || []).map(String));
        (session.lessonSnapshot?.slides || []).forEach((slide) => {
            if (!slide?.question || slides.has(id(slide))) return;
            if (session.replayAvailable || shown.has(id(slide))) slides.set(id(slide), slide);
        });
    });
    return slides.size > 0
        ? { offered: true, label: 'live_lesson', closedAt: ended[0].endedAt, slides: [...slides.values()], title }
        : { offered: false, reason: 'not_released' };
};

/* ------------------------------------------------------------------ */
/* Copying the questions                                               */
/* ------------------------------------------------------------------ */

const SKILLPATH_TYPES = new Set(['multiple_choice', 'true_false', 'multiple_select', 'matching', 'ordering', 'fill_in_blank', 'numeric_response']);
const LIVE_TYPES = { mcq: 'multiple_choice', tf: 'true_false', multi_select: 'multiple_select', numeric: 'numeric_response', text: 'short_answer' };

// Pool answers name an option by its label, its text or its place.
const optionTextFor = (options, wanted) => {
    const key = text(wanted).toLowerCase();
    const found = options.find((option) => text(option.id ?? option.label).toLowerCase() === key && key)
        || options.find((option) => text(option.text).toLowerCase() === key);
    return text(found?.text) || text(wanted);
};

const toFields = (question) => {
    const type = question.type;
    if (type === 'multiple_choice' || type === 'multiple_select') {
        const options = question.options.map((option) => ({ ...option, text: text(option.text) })).filter((option) => option.text);
        const keys = type === 'multiple_choice' ? [question.answer] : question.answers;
        return fieldsFromItem({
            type,
            prompt: question.prompt,
            options: options.map((option, index) => ({ id: String(index + 1), text: option.text })),
            correctOptionId: String(options.findIndex((option) => option.text === optionTextFor(options, keys[0])) + 1),
            correctAnswer: keys.map((key) => options.findIndex((option) => option.text === optionTextFor(options, key)) + 1).join('|')
        });
    }
    if (type === 'fill_in_blank') {
        return fieldsFromItem({ type, prompt: question.prompt, acceptedAnswers: question.blanks?.[0]?.accepts || [] });
    }
    return fieldsFromItem({
        type,
        prompt: question.prompt,
        correctAnswer: question.answer,
        matchingPairs: question.matchingPairs,
        orderingItems: question.orderingItems,
        numericRule: question.numericRule
    });
};

const collect = (questions) => {
    const usable = questions.filter((question) => (
        SKILLPATH_TYPES.has(question.type) && !(question.type === 'fill_in_blank' && (question.blanks || []).length > 1)
    ));
    return {
        leftOut: questions.length - usable.length,
        questions: usable.map((question) => ({
            ...toFields(question),
            passage: text(question.passage),
            explanation: text(question.explanation),
            standardId: question.standardId ? id(question.standardId) : null,
            standardText: text(question.standardText),
            sourceRef: question.sourceRef
        }))
    };
};

export const questionsFromPool = ({ work, pool, generalStandard = false }) => collect((pool?.questions || []).map((question) => {
    const type = resolvePracticeQuestionType(question.questionType);
    return {
        type,
        prompt: [text(question.instruction), text(question.questionText)].filter(Boolean).join('\n'),
        options: question.options || [],
        answer: text(question.correctAnswer),
        answers: text(question.correctAnswer).split('|').map(text).filter(Boolean),
        blanks: (question.blanks || []).map((blank, index) => ({
            accepts: index === 0 ? [...new Set([...(blank.accepts || []), ...(question.acceptableAnswers || [])])] : blank.accepts
        })),
        matchingPairs: question.matchingPairs || [],
        orderingItems: question.orderingItems || [],
        numericRule: question.numericRule || null,
        passage: [text(question.passageTitle), text(question.passageText)].filter(Boolean).join('\n'),
        explanation: question.explanation,
        // A standards practice asks every question about its own standard.
        standardId: question.standard || (generalStandard ? null : pool.standard),
        sourceRef: { kind: WORK_KINDS.IN_APP, workId: id(work), questionId: id(question) }
    };
}));

export const questionsFromForm = ({ assignment, tags = [] }) => {
    const standardBy = new Map(tags.map((tag) => [String(tag.questionId), tag.standard]));
    return collect((assignment.metadata?.googleForm?.questions || []).map((question) => {
        const answers = text(question.correctAnswer).split('|').map(text).filter(Boolean);
        const options = (question.options || []).map((option) => ({ text: text(option?.value ?? option?.text ?? option) }));
        const isOption = options.some((option) => option.text === text(question.correctAnswer));
        const type = resolvePracticeQuestionType(question.type);
        return {
            type: type === 'multiple_choice' && !isOption && answers.length > 1 ? 'multiple_select' : type,
            prompt: question.title,
            options,
            answer: text(question.correctAnswer),
            answers,
            standardId: standardBy.get(String(question.questionId)) || null,
            sourceRef: { kind: WORK_KINDS.GOOGLE_FORM, workId: id(assignment), questionId: text(question.questionId) }
        };
    }));
};

export const questionsFromSlides = ({ lessonId, slides }) => collect(slides.map((slide) => {
    const question = slide.question;
    const type = LIVE_TYPES[question.kind] || question.kind;
    const correct = (question.options || []).find((option) => String(option.id) === String(question.correctOptionId));
    return {
        // A question about a picture cannot be asked without it.
        type: text(slide.imageUrl) ? 'picture' : type,
        prompt: question.prompt,
        options: question.options || [],
        answer: type === 'true_false' ? text(correct?.text) : text(question.correctOptionId),
        answers: (question.correctOptionIds || []).map(text),
        blanks: question.blanks || [],
        matchingPairs: question.matchingPairs || [],
        orderingItems: question.orderingItems || [],
        numericRule: question.numericRule || null,
        passage: slide.body,
        explanation: question.explanation,
        standardId: question.standardId || null,
        standardText: parseStandardCodesFromNotes(slide.speakerNotes)[0] || '',
        sourceRef: { kind: WORK_KINDS.LIVE_LESSON, workId: id(lessonId), questionId: id(slide) }
    };
}));
