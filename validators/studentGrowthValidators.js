import { z } from 'zod';
import { PDF_PERIODS } from '../services/plpPdf/period.js';
import { AWARD_RANGES } from '../services/studentGrowth/awardService.js';

const id = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Choose from the list.');
const requestKey = z.string().regex(/^[a-zA-Z0-9_-]{16,80}$/, 'Refresh the page and try again.');
const academicYear = z.string().trim().max(20).optional();
const day = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Choose a valid date.');

export const classQuerySchema = z.object({ classId: id, academicYear });
export const anyClassQuerySchema = z.object({ classId: id.optional(), academicYear });
export const scopeQuerySchema = z.object({ teacherId: id.optional(), academicYear });
export const recordParamSchema = z.object({ recordId: id });
export const recordQuerySchema = z.object({ goalId: id.optional(), taskId: id.optional(), academicYear });
export const studentParamSchema = z.object({ studentId: id });
export const suggestedGoalsQuerySchema = z.object({ classId: id, subjectId: id, academicYear });
export const awardsQuerySchema = z.object({
    traitId: id, classId: id.optional(), range: z.enum(AWARD_RANGES).optional(), academicYear
});

export const noteBodySchema = z.object({
    classId: id,
    studentId: id,
    kind: z.enum(['positive', 'observation', 'reflection', 'problem'], { error: 'Choose what kind of note this is.' }),
    text: z.string().trim().max(1000, 'Keep the note to 1,000 characters or fewer.').default(''),
    originalText: z.string().trim().max(2000).optional(),
    traitId: id.nullish(),
    visibility: z.enum(['staff', 'family']).optional(),
    cycleId: id.nullish(),
    periodId: z.string().max(60).nullish(),
    tzOffset: z.number().nullish(),
    academicYear,
    suggested: z.object({
        confidence: z.number().min(0).max(1).nullish(), reason: z.string().max(500).nullish()
    }).nullish(),
    // Checked again by the Behavior form's own rules when it is saved.
    problem: z.record(z.string(), z.unknown()).optional(),
    requestKey
}).refine((body) => body.kind === 'problem' || body.text.length > 0, { path: ['text'], message: 'Write the note first.' });

export const noteParamSchema = z.object({ noteId: id });
export const confirmNoteBodySchema = z.object({ traitId: id.nullish(), academicYear });
export const draftBodySchema = z.object({
    classId: id, academicYear,
    text: z.string().trim().min(1, 'Write the note first.').max(1000, 'Keep the note to 1,000 characters or fewer.')
});

export const giveGoalBodySchema = z.object({
    classId: id,
    studentIds: z.array(id).min(1, 'Choose at least one student.').max(60),
    kind: z.enum(['character', 'academic']),
    title: z.string().trim().min(1, 'Write the goal first.').max(200, 'Keep the goal under 200 characters.'),
    description: z.string().trim().max(1000).optional(),
    traitId: id.nullish(),
    subjectId: id.nullish(),
    standardId: id.nullish(),
    checkInDate: day.nullish(),
    tasks: z.array(z.object({
        title: z.string().trim().min(1).max(200), dueDate: day.nullish()
    })).max(12, 'Add up to 12 tasks.').default([]),
    academicYear,
    requestKey
});

export const awardBodySchema = z.object({
    classId: id,
    studentId: id,
    traitId: id,
    decision: z.enum(['selected', 'not_selected']),
    reason: z.string().trim().max(500, 'Keep the reason under 500 characters.').optional(),
    awardId: id.nullish(),
    academicYear,
    requestKey
});

export const placesBodySchema = z.object({
    places: z.array(z.object({
        key: z.string().max(60).nullish(), en: z.string(), ar: z.string(), isActive: z.boolean().optional()
    }))
});

const pdfPeriod = z.enum(PDF_PERIODS).default('round');
const pdfKind = z.enum(['family', 'staff']);
const pdfLanguage = z.enum(['en', 'ar']).default('en');
const familyMessage = z.string().trim().max(400, 'Keep this to 400 characters or fewer.');
const homeHelp = z.string().trim().max(300, 'Keep this to 300 characters or fewer.');
export const pdfChoicesQuerySchema = z.object({ period: pdfPeriod, recordId: id.optional(), academicYear });
export const studentPdfBodySchema = z.object({
    kind: pdfKind, language: pdfLanguage, period: pdfPeriod, recordId: id.nullish(), academicYear,
    noteIds: z.array(id).max(50).optional(),
    message: familyMessage.optional(),
    homeHelp: homeHelp.optional()
});
export const classPdfBodySchema = z.object({ classId: id, kind: pdfKind, language: pdfLanguage, period: pdfPeriod, academicYear });
export const familyWordsBodySchema = z.object({ recordId: id, message: familyMessage.default(''), homeHelp: homeHelp.default(''), academicYear });
