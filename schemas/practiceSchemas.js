import { z } from 'zod';
import { PRACTICE_QUESTION_TYPES } from '../constants/practiceQuestionTypes.js';

export const QUESTION_TYPES = PRACTICE_QUESTION_TYPES;
export const DIFFICULTIES = ['easy', 'medium', 'hard'];
export const SESSION_TYPES = ['assessment', 'homework', 'classwork', 'practice'];
export const AI_LANGUAGE_CODES = ['en', 'ar', 'fr', 'es', 'pt', 'tr', 'ur'];
export const GRAMMAR_LEVELS = [
    'beginner',
    'elementary',
    'pre_intermediate',
    'intermediate',
    'upper_intermediate',
    'advanced'
];

export const practiceConfigSchema = z.object({
    sessionType: z.enum(SESSION_TYPES).optional(),
    questionLimit: z.number().int().min(1).max(200).nullable().optional(),
    timeLimitSeconds: z.number().int().min(60).max(6 * 60 * 60).nullable().optional(),
    allowedQuestionTypes: z.array(z.enum(QUESTION_TYPES)).min(1).optional(),
    allowedDifficulties: z.array(z.enum(DIFFICULTIES)).min(1).optional(),
    enableGrammarLeveling: z.boolean().optional(),
    grammarLevels: z.array(z.enum(GRAMMAR_LEVELS)).min(1).optional(),
    aiLanguages: z.array(z.enum(AI_LANGUAGE_CODES)).min(1).max(2).optional(),
    availability: z.object({
        startAt: z.coerce.date().nullable().optional(),
        endAt: z.coerce.date().nullable().optional()
    }).optional(),
    lockStudentOptions: z.boolean().optional()
}).strict().superRefine((value, ctx) => {
    if (value.enableGrammarLeveling && (!Array.isArray(value.grammarLevels) || value.grammarLevels.length === 0)) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['grammarLevels'],
            message: 'grammarLevels is required when enableGrammarLeveling is true'
        });
    }
});

export const assessmentConfigSchema = z.object({
    maxMarks: z.number().min(1).max(1000).optional(),
    passMarks: z.number().min(0).max(1000).optional(),
    resultsVisibility: z.enum(['immediate', 'manual_release']).optional(),
    resultsReleaseAt: z.coerce.date().nullable().optional()
}).strict().superRefine((value, ctx) => {
    if (value.maxMarks !== undefined && value.passMarks !== undefined && value.passMarks > value.maxMarks) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['passMarks'],
            message: 'passMarks cannot be greater than maxMarks'
        });
    }
});

export const masterySchema = z.object({
    isMastered: z.boolean(),
    totalAttempts: z.number(),
    correctCount: z.number(),
    percentage: z.number(),
    needsMore: z.number().optional(),
    // Extended adaptive mastery
    lifetimeStats: z.object({
        totalAttempts: z.number(),
        correctCount: z.number(),
        percentage: z.number()
    }).optional(),
    rollingWindowStats: z.object({
        windowAttempts: z.number(),
        windowCorrect: z.number(),
        percentage: z.number(),
        weightedPercentage: z.number(),
        currentStreak: z.number(),
        bestStreak: z.number().optional(),
        meetsStreak: z.boolean()
    }).optional(),
    masteryStatus: z.enum(['not_started', 'in_progress', 'mastered', 'needs_review']).optional(),
    masteredAt: z.coerce.date().nullable().optional(),
    needsReview: z.boolean().optional(),
    confidenceScore: z.number().optional()
}).passthrough();

export const sessionSchema = z.object({
    id: z.string(),
    sessionType: z.enum(SESSION_TYPES),
    questionLimit: z.number().nullable(),
    timeLimitSeconds: z.number().nullable(),
    timeRemainingSeconds: z.number().nullable(),
    status: z.enum(['active', 'completed', 'expired']),
    questionsAnswered: z.number(),
    correctCount: z.number().nullable()
});

export const sessionContextSchema = z.object({
    confidenceHint: z.string().optional(),
    recentAccuracy: z.number().optional(),
    correctStreak: z.number().optional(),
    incorrectStreak: z.number().optional()
}).optional();

export const feedbackPartsSchema = z.object({
    headline: z.string().optional(),
    personalGreeting: z.string().optional(),
    whatYouDidWell: z.string().optional(),
    correctionOrConfirmation: z.string().optional(),
    nextStep: z.string().optional(),
    encouragement: z.string().optional(),
    displayAnswer: z.string().optional(),
    explanation: z.string().optional(),
    reviewTag: z.string().optional(),
    confidenceLevel: z.enum(['low', 'medium', 'high']).optional(),
    reasonSummary: z.string().optional(),
    conceptChecks: z.object({
        matched: z.array(z.string()).optional(),
        missing: z.array(z.string()).optional()
    }).optional()
});

export const studentMatchingColumnsSchema = z.object({
    terms: z.array(z.string()),
    choices: z.array(z.string())
}).optional();

export const studentOrderingItemsSchema = z.array(z.object({
    id: z.string(),
    text: z.string()
})).optional();

export const studentNumericHintSchema = z.object({
    unit: z.string(),
    acceptFractions: z.boolean(),
    acceptPercent: z.boolean(),
    decimalPlaces: z.number().nullable(),
    prompt: z.string()
}).nullable().optional();

export const studentPassageSchema = z.object({
    passageId: z.string(),
    passageKey: z.string(),
    title: z.string(),
    text: z.string(),
    source: z.string().optional(),
    language: z.string().optional(),
    accessibilityText: z.string().optional(),
    contentHash: z.string().optional()
}).nullable().optional();

export const sessionAssignmentSchema = z.object({
    title: z.string().nullable().optional(),
    assessmentKind: z.string().nullable().optional(),
    gradebookCategory: z.string().nullable().optional(),
    gradebookMarks: z.number().nullable().optional(),
    academicYear: z.string().nullable().optional(),
    sessionType: z.enum(SESSION_TYPES).nullable().optional()
}).optional();

const finalResultSchema = z.object({ score: z.number(), maxScore: z.number() }).nullable().optional();

// What a student sees of one question. It has no answer key, explanation or
// accepted answers, and unknown fields are removed.
export const presentedQuestionSchema = z.object({
    instruction: z.string().nullable().optional(),
    questionText: z.string(),
    questionType: z.enum(QUESTION_TYPES),
    options: z.array(z.object({
        label: z.string(),
        text: z.string()
    })).optional(),
    difficulty: z.enum(DIFFICULTIES),
    grammarLevel: z.enum(GRAMMAR_LEVELS).nullable().optional(),
    skill: z.string().nullable().optional(),
    subskill: z.string().nullable().optional(),
    attemptNumber: z.number(),
    // Presentation-only fields for the key-bearing types: shuffled columns and items,
    // blank ids, the numeric answer format and the passage the student reads.
    matchingColumns: studentMatchingColumnsSchema,
    orderingItems: studentOrderingItemsSchema,
    blankIds: z.array(z.string()).optional(),
    numericHint: studentNumericHintSchema,
    passage: studentPassageSchema
});

export const generateQuestionResponseSchema = z.object({
    status: z.enum(['mastered', 'question', 'session_complete', 'practice_updating', 'ready']),
    message: z.string().nullable().optional(),
    studentFirstName: z.string().nullable().optional(),
    assignmentInstructions: z.string().nullable().optional(),
    assignment: sessionAssignmentSchema,
    mastery: masterySchema.optional(),
    suggestRemediation: z.boolean().optional(),
    sessionContext: sessionContextSchema,
    question: presentedQuestionSchema.extend({ attemptId: z.string() }).nullable(),
    // Only the next question, so it can open without waiting. Null when it is not certain.
    upNext: presentedQuestionSchema.nullable().optional(),
    session: sessionSchema.nullable().optional(),
    // Only with "ready": what a timed quiz says before its clock starts.
    start: z.object({ questions: z.number().nullable(), seconds: z.number() }).optional(),
    result: finalResultSchema,
    resultsVisible: z.boolean().optional()
});

export const submitAnswerResponseSchema = z.object({
    isCorrect: z.boolean().nullable(),
    partlyRight: z.boolean().optional(),
    requiresTeacherReview: z.boolean().optional(),
    correctAnswer: z.string(),
    correctAnswerDisplay: z.string().nullable().optional(),
    // Each blank, pair or step with its own mark. Empty while the results are hidden.
    answerParts: z.array(z.object({
        name: z.string(), given: z.string(), answer: z.string(), right: z.boolean()
    })).optional(),
    explanation: z.string().nullable().optional(),
    feedback: z.string().nullable().optional(),
    feedbackParts: feedbackPartsSchema.nullable().optional(),
    studentFirstName: z.string().nullable().optional(),
    sessionContext: sessionContextSchema,
    mastery: masterySchema.optional(),
    newlyMastered: z.boolean().optional(),
    sessionComplete: z.boolean().optional(),
    // The next question in the same shape as /generate, saved and ready to answer.
    next: generateQuestionResponseSchema.nullable().optional(),
    session: sessionSchema.nullable().optional(),
    result: finalResultSchema,
    resultsVisible: z.boolean().optional()
});

export const integrityEventSchema = z.object({
    assignmentId: z.string(),
    attemptId: z.string().nullable().optional(),
    eventType: z.enum(['tab_hidden', 'window_blur', 'visibility_visible', 'window_focus']),
    metadata: z.record(z.string(), z.any()).optional()
});
