import { z } from 'zod';
import {
    IMPORT_STANDARD_DECISION_ACTIONS,
    RETEACH_ACTION_TYPES,
    RETEACH_CYCLE_DECISIONS,
    UNIT_ASSESSMENT_ROLES,
    UNIT_ASSESSMENT_SOURCE_TYPES,
    UNIT_RESOURCE_KINDS
} from '../constants/curriculumLoop.js';

const objectIdString = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id');

const csvTargetUnitSchema = z.union([
    z.object({
        mode: z.literal('existing'),
        unitKey: z.string().trim().min(1, 'Unit key is required').max(64)
    }),
    z.object({
        mode: z.literal('new'),
        title: z.string().trim().min(1, 'Unit title is required').max(220)
    })
]);

const csvOptionsSchema = z.object({
    targetUnit: csvTargetUnitSchema.optional(),
    startWeek: z.coerce.number().int().min(1).max(53).optional()
});

export const curriculumCsvPreviewBodySchema = z.object({
    csvText: z.string().min(1, 'CSV content is required').max(2_000_000),
    options: csvOptionsSchema.optional()
}).passthrough();

const standardDecisionSchema = z.object({
    action: z.enum(IMPORT_STANDARD_DECISION_ACTIONS),
    code: z.string().trim().min(1).max(64).optional()
});

export const curriculumCsvApplyBodySchema = curriculumCsvPreviewBodySchema.extend({
    standardDecisions: z.record(z.string(), standardDecisionSchema).optional(),
    unmatchedCodeDecisions: z.record(z.string(), z.enum(['skip', 'custom'])).optional(),
    expectedUpdatedAt: z.coerce.date().optional()
}).passthrough();

export const curriculumUnitsQuerySchema = z.object({
    classId: objectIdString,
    subjectId: objectIdString,
    academicYear: z.string().trim().min(4).max(20).optional()
}).passthrough();

export const adminSummaryQuerySchema = z.object({
    academicYear: z.string().trim().min(4).max(20).optional()
}).passthrough();

export const curriculumMapIdParamSchema = z.object({
    mapId: objectIdString
}).passthrough();

export const currentUnitBodySchema = z.object({
    unitKey: z.string().trim().min(1, 'Unit key is required').max(64)
}).passthrough();

export const unitKeyParamSchema = z.object({
    unitKey: z.string().trim().min(1, 'Unit key is required').max(64)
}).passthrough();

export const unitStandardParamSchema = unitKeyParamSchema.extend({
    standardId: objectIdString
});

export const unitAssessmentLinkBodySchema = z.object({
    role: z.enum(UNIT_ASSESSMENT_ROLES),
    sourceType: z.enum(UNIT_ASSESSMENT_SOURCE_TYPES),
    standardAssignmentId: objectIdString.optional(),
    assessmentGroupId: z.string().trim().min(1).max(128).optional(),
    formAssignmentId: objectIdString.optional()
}).passthrough().superRefine((body, ctx) => {
    if (body.sourceType === 'standard_assignment' && !body.standardAssignmentId) {
        ctx.addIssue({
            code: 'custom',
            path: ['standardAssignmentId'],
            message: 'Choose a standards test to link'
        });
    }
    if (body.sourceType === 'gradebook_assessment' && !body.assessmentGroupId) {
        ctx.addIssue({
            code: 'custom',
            path: ['assessmentGroupId'],
            message: 'Choose a gradebook quiz to link'
        });
    }
    if (body.sourceType === 'google_form' && !body.formAssignmentId) {
        ctx.addIssue({
            code: 'custom',
            path: ['formAssignmentId'],
            message: 'Choose a Google Form quiz to link'
        });
    }
});

export const unitAssessmentUnlinkParamSchema = unitKeyParamSchema.extend({
    linkId: objectIdString
});

export const unitResourceBodySchema = z.object({
    title: z.string().trim().min(1, 'Resource title is required').max(200),
    url: z.string().trim().min(1, 'Resource link is required').max(2048),
    kind: z.enum(UNIT_RESOURCE_KINDS).optional(),
    standardId: objectIdString.optional()
}).passthrough();

export const unitResourceParamSchema = unitKeyParamSchema.extend({
    resourceId: objectIdString
});

const standardTagSchema = z.object({
    standardId: objectIdString,
    maxPoints: z.number().min(0).nullable().optional()
});

export const assessmentGroupParamsSchema = z.object({
    assessmentGroupId: z.string().trim().min(1).max(128)
}).passthrough();

export const assessmentTagsBodySchema = z.object({
    standards: z.array(standardTagSchema).min(1).max(10)
}).passthrough();

export const assessmentScoresBodySchema = z.object({
    entries: z.array(z.object({
        studentId: objectIdString,
        scores: z.array(z.object({
            standardId: objectIdString,
            points: z.number().min(0).nullable()
        })).max(10)
    })).min(1).max(200)
}).passthrough();

export const formAssessmentParamsSchema = z.object({
    assignmentId: objectIdString
}).passthrough();

export const formQuestionTagsBodySchema = z.object({
    tags: z.array(z.object({
        questionId: z.string().trim().min(1).max(128),
        standardId: objectIdString.nullable().optional()
    })).max(200)
}).passthrough();

export const reteachCyclesQuerySchema = curriculumUnitsQuerySchema.extend({
    unitKey: z.string().trim().min(1).max(64).optional(),
    standardId: objectIdString.optional()
});

export const reteachCycleBodySchema = z.object({
    unitKey: z.string().trim().min(1, 'Unit key is required').max(64),
    standardId: objectIdString,
    decision: z.enum(RETEACH_CYCLE_DECISIONS).optional(),
    studentIds: z.array(objectIdString).max(200).optional()
}).passthrough();

export const reteachCycleIdParamSchema = z.object({
    id: objectIdString
}).passthrough();

export const standardStudentParamSchema = z.object({
    standardId: objectIdString,
    studentId: objectIdString
}).passthrough();

export const standardHistoryQuerySchema = curriculumUnitsQuerySchema.extend({
    unitKey: z.string().trim().min(1).max(64).optional()
});

export const standardLiveGroupBodySchema = z.object({
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200)
}).passthrough();

export const levelOverrideBodySchema = z.object({
    level: z.number().int('The level must be a whole number').min(1).max(5),
    reason: z.string().trim().min(3, 'A reason is required').max(500)
}).passthrough();

const reteachActionSchema = z.object({
    type: z.enum(RETEACH_ACTION_TYPES),
    refId: objectIdString,
    refModel: z.string().trim().min(1).max(64).optional()
});

export const reteachCycleUpdateBodySchema = z.union([
    z.object({ status: z.literal('closed') }).passthrough(),
    z.object({ action: reteachActionSchema }).passthrough()
]);

export const supportPackBodySchema = z.object({
    studentIds: z.array(objectIdString).max(200).optional(),
    practiceCount: z.coerce.number().int().min(1).max(20).optional(),
    recheckCount: z.coerce.number().int().min(1).max(20).optional(),
    sessionType: z.enum(['classwork', 'homework']).optional(),
    questionSource: z.enum(['reuse', 'draft_rest']).optional()
}).passthrough();

export const supportPromptQuerySchema = z.object({
    kind: z.enum(['questions', 'lesson', 'task']).optional(),
    lang: z.enum(['en', 'ar']).optional(),
    count: z.coerce.number().int().min(1).max(20).optional()
}).passthrough();
