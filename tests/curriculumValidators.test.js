import assert from 'node:assert/strict';
import test from 'node:test';

import { validateRequestSchema } from '../middleware/schemaValidator.js';
import {
    curriculumCsvApplyBodySchema,
    curriculumCsvPreviewBodySchema,
    curriculumUnitsQuerySchema,
    unitAssessmentLinkBodySchema,
    unitResourceBodySchema,
    assessmentGroupParamsSchema,
    assessmentTagsBodySchema,
    assessmentScoresBodySchema,
    reteachCycleBodySchema,
    reteachCycleUpdateBodySchema
} from '../validators/curriculumLoopValidators.js';
import {
    curriculumImportApplyBodySchema,
    curriculumImportGoogleDocBodySchema,
    curriculumImportJobParamsSchema,
    curriculumMapCreateBodySchema,
    curriculumMapReviewBodySchema
} from '../validators/curriculumValidators.js';

test('curriculumMapCreateBodySchema accepts valid payload', () => {
    const parsed = curriculumMapCreateBodySchema.parse({
        academicYear: '2026-2027',
        classId: '507f1f77bcf86cd799439012',
        subjectId: '507f1f77bcf86cd799439011',
        title: 'Class 5A ELA Scope',
        units: [{ title: 'Numbers', startWeek: 1, endWeek: 3 }]
    });

    assert.equal(parsed.academicYear, '2026-2027');
    assert.equal(parsed.units.length, 1);
});

test('curriculumMapReviewBodySchema rejects unknown decision', () => {
    assert.throws(
        () => curriculumMapReviewBodySchema.parse({ decision: 'publish' }),
        /Invalid option/i
    );
});

test('validateRequestSchema returns validation details for curriculum payload', async () => {
    const middleware = validateRequestSchema({ bodySchema: curriculumMapCreateBodySchema });
    const req = {
        body: {
            academicYear: 'bad',
            classId: 'bad',
            subjectId: 'bad',
            title: ''
        }
    };

    let nextError = null;
    await new Promise((resolve) => {
        middleware(req, {}, (error) => {
            nextError = error || null;
            resolve();
        });
    });

    assert.equal(nextError.statusCode, 400);
    assert.equal(nextError.code, 'VALIDATION_ERROR');
    assert.equal(Array.isArray(nextError.details), true);
    assert.ok(nextError.details.length >= 3);
});

test('curriculumImportGoogleDocBodySchema requires docId or docUrl', () => {
    const parsed = curriculumImportGoogleDocBodySchema.parse({
        docUrl: 'https://docs.google.com/document/d/abc1234567890/edit'
    });
    assert.equal(typeof parsed.docUrl, 'string');

    assert.throws(
        () => curriculumImportGoogleDocBodySchema.parse({}),
        /docId or docUrl is required/i
    );
});

test('curriculumImportJobParamsSchema validates map and job ids', () => {
    const parsed = curriculumImportJobParamsSchema.parse({
        mapId: '507f1f77bcf86cd799439011',
        jobId: '507f1f77bcf86cd799439012'
    });
    assert.equal(parsed.mapId.length, 24);
});

test('curriculumImportApplyBodySchema validates apply mode payload', () => {
    const parsed = curriculumImportApplyBodySchema.parse({
        applyMode: 'selected',
        selectedSectionIds: ['section_1', 'section_3']
    });
    assert.equal(parsed.applyMode, 'selected');
    assert.equal(parsed.selectedSectionIds.length, 2);
});

test('curriculumCsvPreviewBodySchema requires CSV text and valid options', () => {
    const parsed = curriculumCsvPreviewBodySchema.parse({
        csvText: 'Date,Instructional Group,Teaching Level,Lesson,Standards\n',
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-1' }, startWeek: 3 }
    });
    assert.equal(parsed.options.startWeek, 3);

    assert.throws(() => curriculumCsvPreviewBodySchema.parse({ csvText: '' }), /CSV content is required/i);
    assert.throws(() => curriculumCsvPreviewBodySchema.parse({
        csvText: 'x',
        options: { targetUnit: { mode: 'existing' } }
    }));
});

test('curriculumCsvApplyBodySchema accepts decisions and keeps unknown top-level keys', () => {
    const parsed = curriculumCsvApplyBodySchema.parse({
        csvText: 'x',
        unmatchedCodeDecisions: { 'RL.5.1': 'skip', 'RL.5.2': 'custom' },
        expectedUpdatedAt: '2026-01-21T00:00:00.000Z'
    });
    assert.equal(parsed.unmatchedCodeDecisions['RL.5.2'], 'custom');
    assert.equal(parsed.expectedUpdatedAt.toISOString(), '2026-01-21T00:00:00.000Z');

    assert.throws(() => curriculumCsvApplyBodySchema.parse({
        csvText: 'x',
        unmatchedCodeDecisions: { 'RL.5.1': 'drop' }
    }), /Invalid option/i);
});

test('curriculumCsvApplyBodySchema accepts standard decisions with edited codes', () => {
    const parsed = curriculumCsvApplyBodySchema.parse({
        csvText: 'x',
        standardDecisions: {
            'RL.5.1': { action: 'use_existing' },
            'RL.5.2': { action: 'create', code: 'ELA.5.RL.2' },
            'W.5.1': { action: 'skip' },
            'W.5.2': { action: 'keep_both' }
        }
    });
    assert.equal(parsed.standardDecisions['RL.5.2'].code, 'ELA.5.RL.2');
    assert.equal(parsed.standardDecisions['W.5.2'].action, 'keep_both');

    assert.throws(() => curriculumCsvApplyBodySchema.parse({
        csvText: 'x',
        standardDecisions: { 'RL.5.1': { action: 'drop' } }
    }));
});

test('item standard links keep the priority flag', () => {
    const parsed = curriculumMapCreateBodySchema.parse({
        academicYear: '2026-2027',
        classId: '507f1f77bcf86cd799439012',
        subjectId: '507f1f77bcf86cd799439011',
        title: 'Class 5A ELA Scope',
        sections: [{
            title: 'Unit 1',
            items: [{
                title: 'Week 1',
                standards: [
                    { code: 'RL.5.1', isPriority: true },
                    { code: 'RL.5.2' }
                ]
            }]
        }]
    });

    const [priority, regular] = parsed.sections[0].items[0].standards;
    assert.equal(priority.isPriority, true);
    assert.equal(regular.isPriority, undefined);
});

test('curriculumUnitsQuerySchema requires class, subject and keeps an optional year', () => {
    const parsed = curriculumUnitsQuerySchema.parse({
        classId: '507f1f77bcf86cd799439012',
        subjectId: '507f1f77bcf86cd799439011',
        academicYear: '2026-2027'
    });
    assert.equal(parsed.academicYear, '2026-2027');

    assert.throws(() => curriculumUnitsQuerySchema.parse({ subjectId: '507f1f77bcf86cd799439011' }));
    assert.throws(() => curriculumUnitsQuerySchema.parse({
        classId: 'not-an-id',
        subjectId: '507f1f77bcf86cd799439011'
    }));
});

test('unitAssessmentLinkBodySchema requires the source field that matches the source type', () => {
    const assignmentId = '507f1f77bcf86cd799439011';

    const parsed = unitAssessmentLinkBodySchema.parse({
        role: 'unit_test',
        sourceType: 'standard_assignment',
        standardAssignmentId: assignmentId
    });
    assert.equal(parsed.standardAssignmentId, assignmentId);

    assert.throws(() => unitAssessmentLinkBodySchema.parse({ role: 'unit_test', sourceType: 'standard_assignment' }));
    assert.throws(() => unitAssessmentLinkBodySchema.parse({ role: 'unit_test', sourceType: 'gradebook_assessment' }));
    assert.throws(() => unitAssessmentLinkBodySchema.parse({
        role: 'final_exam',
        sourceType: 'gradebook_assessment',
        assessmentGroupId: 'grp-1'
    }));
});

test('unitResourceBodySchema requires a title and keeps optional standard and kind', () => {
    const parsed = unitResourceBodySchema.parse({
        title: 'Reading video',
        url: 'https://example.com/video',
        kind: 'link',
        standardId: '507f1f77bcf86cd799439011'
    });
    assert.equal(parsed.kind, 'link');
    assert.equal(parsed.standardId, '507f1f77bcf86cd799439011');

    assert.throws(() => unitResourceBodySchema.parse({ url: 'https://example.com' }));
    assert.throws(() => unitResourceBodySchema.parse({ title: 'Video', url: 'https://example.com', kind: 'video' }));
});

test('assessmentGroupParamsSchema requires a quiz id', () => {
    const parsed = assessmentGroupParamsSchema.parse({ assessmentGroupId: 'asg_123' });
    assert.equal(parsed.assessmentGroupId, 'asg_123');

    assert.throws(() => assessmentGroupParamsSchema.parse({ assessmentGroupId: '' }));
});

test('assessmentTagsBodySchema allows 1-10 standards with optional points', () => {
    const parsed = assessmentTagsBodySchema.parse({
        standards: [
            { standardId: '507f1f77bcf86cd799439011', maxPoints: 5 },
            { standardId: '507f1f77bcf86cd799439012', maxPoints: null }
        ]
    });
    assert.equal(parsed.standards.length, 2);

    assert.throws(() => assessmentTagsBodySchema.parse({ standards: [] }));
    assert.throws(() => assessmentTagsBodySchema.parse({
        standards: Array.from({ length: 11 }, () => ({ standardId: '507f1f77bcf86cd799439011' }))
    }));
    assert.throws(() => assessmentTagsBodySchema.parse({ standards: [{ standardId: 'bad-id' }] }));
    assert.throws(() => assessmentTagsBodySchema.parse({ standards: [{ standardId: '507f1f77bcf86cd799439011', maxPoints: -1 }] }));
});

test('assessmentScoresBodySchema validates student entries and score points', () => {
    const parsed = assessmentScoresBodySchema.parse({
        entries: [{
            studentId: '507f1f77bcf86cd799439011',
            scores: [{ standardId: '507f1f77bcf86cd799439012', points: 3 }]
        }]
    });
    assert.equal(parsed.entries[0].scores[0].points, 3);

    assert.throws(() => assessmentScoresBodySchema.parse({ entries: [] }));
    assert.throws(() => assessmentScoresBodySchema.parse({ entries: [{ studentId: 'bad-id', scores: [] }] }));
    assert.throws(() => assessmentScoresBodySchema.parse({
        entries: [{ studentId: '507f1f77bcf86cd799439011', scores: [{ standardId: '507f1f77bcf86cd799439012', points: -2 }] }]
    }));
});

test('reteachCycleBodySchema accepts move_on without any students', () => {
    const parsed = reteachCycleBodySchema.parse({
        unitKey: 'u1',
        standardId: '507f1f77bcf86cd799439011',
        decision: 'move_on'
    });
    assert.equal(parsed.decision, 'move_on');
    assert.equal(parsed.studentIds, undefined);

    assert.throws(() => reteachCycleBodySchema.parse({
        unitKey: 'u1',
        standardId: '507f1f77bcf86cd799439011',
        decision: 'later'
    }));
});

test('reteachCycleBodySchema accepts extend and an optional followUpDate', () => {
    const parsed = reteachCycleBodySchema.parse({
        unitKey: 'u1',
        standardId: '507f1f77bcf86cd799439011',
        decision: 'extend',
        followUpDate: '2026-12-05'
    });
    assert.equal(parsed.decision, 'extend');
    assert.equal(parsed.followUpDate.toISOString().slice(0, 10), '2026-12-05');

    const cleared = reteachCycleBodySchema.parse({
        unitKey: 'u1',
        standardId: '507f1f77bcf86cd799439011',
        followUpDate: null
    });
    assert.equal(cleared.followUpDate, null);
});

test('reteachCycleUpdateBodySchema accepts note/date edits and undo', () => {
    const edited = reteachCycleUpdateBodySchema.parse({
        note: 'Switch to modelling',
        followUpDate: '2026-12-10'
    });
    assert.equal(edited.note, 'Switch to modelling');
    assert.equal(edited.followUpDate.toISOString().slice(0, 10), '2026-12-10');

    assert.equal(reteachCycleUpdateBodySchema.parse({ followUpDate: null }).followUpDate, null);
    assert.equal(reteachCycleUpdateBodySchema.parse({ status: 'undone' }).status, 'undone');
    assert.throws(() => reteachCycleUpdateBodySchema.parse({ status: 'open' }));
});
