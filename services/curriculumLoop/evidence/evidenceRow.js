import {
    EVIDENCE_PRECISION,
    EVIDENCE_PURPOSES,
    EVIDENCE_SOURCE_TYPES,
    SUMMATIVE_GRADE_TYPES,
    UNIT_ASSESSMENT_ROLES
} from '../../../constants/curriculumLoop.js';

const FORMATIVE_ROLES = ['pre_check', 'quick_check'];
const SUMMATIVE_ROLES = ['unit_test', 'performance_task'];

/**
 * A7 purpose rules in one place. A linked unit role wins; otherwise the
 * source decides. Standards tests are assessments (summative); gradebook
 * rows follow their grade type/category. Anything uncovered is unclassified.
 */
export const resolveEvidencePurpose = ({
    role = null,
    sourceType,
    category = null,
    gradeType = null
} = {}) => {
    if (FORMATIVE_ROLES.includes(role)) return 'formative';
    if (SUMMATIVE_ROLES.includes(role)) return 'summative';

    if (sourceType === 'standards_test') return 'summative';

    // A Google Form carries no grade category of its own, so treat it as an
    // in-class check rather than leaving it unclassified.
    if (sourceType === 'google_form') return 'formative';

    // A reading is practice unless the teacher chose that it counts for the report.
    if (sourceType === 'reading_lesson') return 'formative';

    // A teacher's quick score is their own teaching judgement by default.
    if (sourceType === 'teacher_check') return 'formative';

    // In-app quizzes follow their gradebook category like an ordinary mark.
    if (sourceType === 'gradebook_assessment' || sourceType === 'in_app_quiz') {
        const signals = [gradeType, category]
            .map((value) => String(value || '').trim().toLowerCase())
            .filter(Boolean);
        if (signals.some((signal) => SUMMATIVE_GRADE_TYPES.includes(signal))) return 'summative';
        if (signals.length > 0) return 'formative';
    }

    return 'unclassified';
};

const invalidRow = (message) => {
    const error = new Error(message);
    error.code = 'EVIDENCE_ROW_INVALID';
    return error;
};

const toNumber = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const clampPercent = (value) => Math.max(0, Math.min(100, Math.round(value * 100) / 100));

export const computePercent = (earned, possible) => {
    const points = toNumber(earned);
    const total = toNumber(possible);
    if (points === null || total === null || total <= 0) return null;
    return clampPercent((points / total) * 100);
};

/**
 * The single normalised evidence shape. Every source builds rows through
 * this factory so Phase 3 reads one contract, not one per source.
 */
export const createEvidenceRow = (fields = {}) => {
    const studentId = String(fields.studentId || '').trim();
    if (!studentId) throw invalidRow('An evidence row needs a student');

    const standardId = String(fields.standardId || '').trim();
    if (!standardId) throw invalidRow('An evidence row needs a standard');

    if (!EVIDENCE_SOURCE_TYPES.includes(fields.sourceType)) {
        throw invalidRow('Unknown evidence source type');
    }

    const sourceId = String(fields.sourceId || '').trim();
    if (!sourceId) throw invalidRow('An evidence row needs a source id');

    const date = fields.date ? new Date(fields.date) : null;
    if (!date || Number.isNaN(date.getTime())) {
        throw invalidRow('An evidence row needs a valid date');
    }

    if (!EVIDENCE_PRECISION.includes(fields.precision)) {
        throw invalidRow('Unknown evidence precision');
    }

    if (fields.role !== null && fields.role !== undefined && !UNIT_ASSESSMENT_ROLES.includes(fields.role)) {
        throw invalidRow('Unknown assessment role');
    }

    const exploredPercent = fields.percent !== null && fields.percent !== undefined
        ? clampPercent(Number(fields.percent))
        : computePercent(fields.earned, fields.possible);
    if (exploredPercent === null || Number.isNaN(exploredPercent)) {
        throw invalidRow('An evidence row needs a percent');
    }

    const scale4 = toNumber(fields.scale4);
    if (scale4 !== null && (scale4 < 0 || scale4 > 4)) {
        throw invalidRow('scale4 must be between 0 and 4');
    }

    const purpose = fields.purpose || resolveEvidencePurpose({
        role: fields.role,
        sourceType: fields.sourceType,
        category: fields.category,
        gradeType: fields.gradeType
    });
    if (!EVIDENCE_PURPOSES.includes(purpose)) {
        throw invalidRow('Unknown evidence purpose');
    }

    const scoredPoints = fields.scoredPoints === null || fields.scoredPoints === undefined
        ? 1
        : Math.round(Number(fields.scoredPoints));
    if (!Number.isFinite(scoredPoints) || scoredPoints < 1) {
        throw invalidRow('scoredPoints must be a positive integer');
    }

    return {
        studentId,
        standardId,
        sourceType: fields.sourceType,
        sourceId,
        sourceTitle: String(fields.sourceTitle || ''),
        date,
        occasionDate: date.toISOString().slice(0, 10),
        earned: toNumber(fields.earned),
        possible: toNumber(fields.possible),
        percent: exploredPercent,
        scale4,
        precision: fields.precision,
        role: fields.role || null,
        purpose,
        // Live-lesson answers marked "teaching status only" count toward the
        // current status but never the reported level.
        teachingOnly: fields.teachingOnly === true,
        // Some answers still wait for the teacher, so the score is not final.
        ...(fields.awaitingMarking === true ? { awaitingMarking: true } : {}),
        scoredPoints,
        questions: Array.isArray(fields.questions)
            ? fields.questions.map((question) => {
                const normalized = {
                    questionKey: String(question?.questionKey || '').trim(),
                    isCorrect: Boolean(question?.isCorrect),
                    chosenOption: question?.chosenOption === null || question?.chosenOption === undefined
                        ? null
                        : String(question.chosenOption)
                };
                const correctAnswer = String(question?.correctAnswer ?? '').trim();
                if (correctAnswer) normalized.correctAnswer = correctAnswer.slice(0, 500);
                const questionEarned = toNumber(question?.earned);
                if (questionEarned !== null) normalized.earned = questionEarned;
                const questionPossible = toNumber(question?.possible);
                if (questionPossible !== null && questionPossible > 0) normalized.possible = questionPossible;
                // Display metadata for the item-analysis panel. Emitted only
                // when a source supplies it, so a source without question
                // details keeps producing the original compact shape.
                const questionText = String(question?.questionText || '').trim();
                if (questionText) normalized.questionText = questionText;
                const questionType = String(question?.questionType || '').trim();
                if (questionType) normalized.questionType = questionType;
                const questionNumber = toNumber(question?.questionNumber);
                if (questionNumber !== null) normalized.questionNumber = questionNumber;
                if (Array.isArray(question?.options) && question.options.length > 0) {
                    normalized.options = question.options
                        .map((option) => ({
                            label: String(option?.label || '').trim(),
                            text: String(option?.text || '').trim()
                        }))
                        .filter((option) => option.label || option.text);
                }
                if (Array.isArray(question?.blanks) && question.blanks.length > 0) {
                    const blankIds = question.blanks
                        .map((blank) => String(blank?.id || '').trim())
                        .filter(Boolean);
                    if (blankIds.length > 0) normalized.blanks = blankIds;
                }
                return normalized;
            })
            : []
    };
};

export default createEvidenceRow;
