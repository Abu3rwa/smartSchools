import { z } from 'zod';
import {
    EVIDENCE_SOURCE_TYPES,
    IMPORT_STANDARD_DECISION_ACTIONS,
    IN_PERSON_ACTION,
    IN_PERSON_RESULTS,
    RETEACH_ACTION_TYPES,
    RETEACH_CYCLE_DECISIONS,
    STUDENT_MESSAGE_KINDS,
    UNIT_ASSESSMENT_ROLES,
    UNIT_ASSESSMENT_SOURCE_TYPES,
    UNIT_RESOURCE_KINDS
} from '../constants/curriculumLoop.js';
import { PERIOD_KEYS } from '../utils/schoolPeriods.js';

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

export const teacherSummaryQuerySchema = adminSummaryQuerySchema.extend({
    // One class to read; 'default' means the teacher's first. Left out, every class.
    classId: z.union([z.literal('default'), objectIdString]).optional(),
    refresh: z.literal('1').optional()
});

export const teacherClassLevelsQuerySchema = teacherSummaryQuerySchema.extend({
    period: z.enum(PERIOD_KEYS).optional()
});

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

const optionalFollowUpDate = z.union([z.null(), z.coerce.date()]).optional();

export const reteachCycleBodySchema = z.object({
    unitKey: z.string().trim().min(1, 'Unit key is required').max(64),
    standardId: objectIdString,
    decision: z.enum(RETEACH_CYCLE_DECISIONS).optional(),
    note: z.string().trim().max(500).optional(),
    followUpDate: optionalFollowUpDate,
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

export const studentMessagesBodySchema = z.object({
    kind: z.enum(Object.values(STUDENT_MESSAGE_KINDS)),
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200)
}).passthrough();

export const levelOverrideBodySchema = z.object({
    level: z.number().int('The level must be a whole number').min(1).max(5),
    reason: z.string().trim().min(3, 'A reason is required').max(500)
}).passthrough();

const respondQuestion = z.object({
    questionText: z.string().trim().min(1).max(2000),
    questionType: z.string().trim().min(1).max(40)
}).passthrough();

const respondQuestions = z.array(respondQuestion).max(20);

const studentIdList = z.string().max(6000).default('')
    .transform((value) => value.split(',').map((id) => id.trim()).filter(Boolean))
    .pipe(z.array(objectIdString).max(200));

export const respondScopeSchema = curriculumUnitsQuerySchema.extend({
    unitKey: z.string().trim().min(1).max(64),
    standardId: objectIdString
});

export const respondPreviewQuerySchema = respondScopeSchema.extend({
    studentIds: studentIdList,
    roundId: objectIdString.optional(),
    purpose: z.enum(['practice', 'lesson', 'quiz', 'in_person']).optional()
});

export const respondBodySchema = z.object({
    sendKey: z.string().trim().min(8).max(64),
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200),
    decision: z.enum(['individual', 'small_group', 'whole_class']).optional(),
    practice: respondQuestions.min(1, 'Add at least one question'),
    check: respondQuestions.optional(),
    sessionType: z.enum(['classwork', 'homework']).optional(),
    dueDate: z.union([z.null(), z.coerce.date()]).optional(),
    title: z.string().trim().max(200).optional(),
    checkTitle: z.string().trim().max(200).optional(),
    notifyStudents: z.boolean().optional()
}).passthrough();

export const respondLessonBodySchema = z.object({
    sendKey: z.string().trim().min(8).max(64),
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200),
    onlyChosen: z.boolean(),
    decision: z.enum(['individual', 'small_group', 'whole_class']).optional(),
    questions: respondQuestions.min(1, 'Add at least one question'),
    explanation: z.string().trim().max(2000).optional(),
    example: z.string().trim().max(2000).optional(),
    title: z.string().trim().max(200).optional(),
    language: z.enum(['en', 'ar']).optional()
}).passthrough();

export const respondTeachingBodySchema = z.object({
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200),
    language: z.enum(['en', 'ar']).optional()
}).passthrough();

export const respondQuestionsBodySchema = z.object({
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200),
    count: z.number().int().min(1).max(20),
    language: z.enum(['en', 'ar']).optional(),
    avoid: z.array(z.string().trim().max(2000)).max(60).optional()
}).passthrough();

export const respondAssessBodySchema = z.object({
    sendKey: z.string().trim().min(8).max(64),
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200),
    questions: respondQuestions.min(1, 'Add at least one question'),
    title: z.string().trim().max(200).optional(),
    notifyStudents: z.boolean().optional()
}).passthrough();

export const respondInPersonBodySchema = z.object({
    sendKey: z.string().trim().min(8).max(64),
    studentId: objectIdString,
    result: z.enum(IN_PERSON_RESULTS),
    note: z.string().trim().max(300).optional(),
    // The questions asked aloud, so the quiz that follows never repeats them.
    asked: z.array(z.string().trim().min(1).max(2000)).max(10).optional()
}).passthrough();

export const reportQuizBodySchema = z.object({
    sendKey: z.string().trim().min(8).max(64),
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200),
    questions: respondQuestions.min(1, 'Add at least one question'),
    title: z.string().trim().max(200).optional(),
    notifyStudents: z.boolean().optional()
}).passthrough();

export const respondCheckBodySchema = z.object({
    questions: respondQuestions.min(1, 'Add at least one question'),
    title: z.string().trim().max(200).optional()
}).passthrough();

export const withdrawBodySchema = z.object({
    closeForOthers: z.boolean().optional()
}).passthrough();

export const roundStudentsBodySchema = z.object({
    studentIds: z.array(objectIdString).min(1, 'Choose at least one student').max(200)
}).passthrough();

const reteachActionSchema = z.object({
    type: z.enum(RETEACH_ACTION_TYPES.filter((type) => type !== IN_PERSON_ACTION)),
    refId: objectIdString,
    refModel: z.string().trim().min(1).max(64).optional()
});

export const reteachCycleUpdateBodySchema = z.union([
    z.object({ status: z.literal('closed') }).passthrough(),
    z.object({ status: z.literal('undone') }).passthrough(),
    z.object({ action: reteachActionSchema }).passthrough(),
    z.object({
        note: z.string().trim().max(500).optional(),
        followUpDate: optionalFollowUpDate
    }).passthrough().refine(
        (body) => body.note !== undefined || body.followUpDate !== undefined,
        { message: 'Provide a note or a follow-up date to update' }
    )
]);

const draftIndexList = z.array(z.coerce.number().int().min(0).max(39)).max(40).optional();

export const supportPackBodySchema = z.object({
    studentIds: z.array(objectIdString).max(200).optional(),
    practiceCount: z.coerce.number().int().min(1).max(20).optional(),
    recheckCount: z.coerce.number().int().min(1).max(20).optional(),
    sessionType: z.enum(['classwork', 'homework']).optional(),
    questionSource: z.enum(['reuse', 'draft_rest']).optional(),
    // Sending a reviewed draft: the question positions the teacher kept.
    fromDraft: z.boolean().optional(),
    keepPractice: draftIndexList,
    keepRecheck: draftIndexList
}).passthrough();

export const supportPromptQuerySchema = z.object({
    kind: z.enum(['questions', 'lesson', 'task']).optional(),
    lang: z.enum(['en', 'ar']).optional(),
    count: z.coerce.number().int().min(1).max(20).optional()
}).passthrough();

export const standardPromptQuerySchema = z.object({
    classId: objectIdString,
    subjectId: objectIdString,
    academicYear: z.string().trim().min(4).max(20).optional(),
    unitKey: z.string().trim().max(64).optional(),
    group: z.enum(['not_yet', 'approaching']).optional(),
    kind: z.enum(['live_lesson', 'google_form', 'in_app', 'study_guide', 'full_pack']).optional(),
    lang: z.enum(['en', 'ar']).optional()
}).passthrough();

export const standardIdParamSchema = z.object({
    standardId: objectIdString
}).passthrough();

export const responsesVisitBodySchema = z.object({
    // '' is the class-level "All standards" view.
    unitKey: z.string().trim().max(64).optional()
}).passthrough();

export const setAsideBodySchema = z.object({
    studentId: objectIdString,
    standardId: objectIdString,
    sourceType: z.enum(EVIDENCE_SOURCE_TYPES),
    sourceId: z.string().trim().min(1, 'An answer set is required').max(128),
    sourceTitle: z.string().trim().max(300).optional(),
    evidenceDate: z.coerce.date().optional(),
    percent: z.coerce.number().min(0).max(100).optional(),
    reason: z.string().trim().min(3, 'A reason is required').max(500)
}).passthrough();

export const standardAnswerOverrideParamSchema = z.object({
    standardId: objectIdString
}).passthrough();

export const acceptStandardAnswerBodySchema = z.object({
    questionKey: z.string().trim().min(1, 'A question is required').max(600),
    questionText: z.string().trim().max(2000).optional(),
    answer: z.string().trim().min(1, 'An answer is required').max(500),
    reason: z.string().trim().max(500).optional()
}).passthrough();

export const setAsideIdParamSchema = z.object({
    id: objectIdString
}).passthrough();

export const questionFlagBodySchema = z.object({
    standardId: objectIdString,
    questionKey: z.string().trim().min(1, 'A question is required').max(600),
    questionText: z.string().trim().max(2000).optional(),
    reason: z.string().trim().max(500).optional()
}).passthrough();

export const questionFlagIdParamSchema = z.object({
    id: objectIdString
}).passthrough();

export const teacherCheckBodySchema = z.object({
    standardId: objectIdString,
    studentId: objectIdString,
    score: z.number().int('The score must be a whole number').min(0).max(4),
    countsYear: z.boolean().optional()
}).passthrough();

export const narrativeQuerySchema = curriculumUnitsQuerySchema.extend({
    unitKey: z.string().trim().min(1, 'Unit key is required').max(64),
    lang: z.enum(['en', 'ar']).optional()
});

export const narrativeStudentParamSchema = z.object({
    studentId: objectIdString
}).passthrough();

export const narrativeAcceptBodySchema = z.object({
    // The locked template (placeholders), never the filled sentence, so the
    // server re-validates and re-fills every number it stored.
    template: z.string().trim().min(1, 'The sentence template is required').max(6000)
}).passthrough();

export const narrativeStudentBodySchema = z.object({
    nextStep: z.string().trim().max(500),
    phraseKey: z.string().trim().max(40).optional()
}).passthrough();
