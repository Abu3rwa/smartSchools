import assert from 'node:assert/strict';
import test from 'node:test';

import { createUnitAssessmentService } from '../services/curriculumLoop/unitAssessmentService.js';

const buildReq = (role = 'admin') => ({
    schoolId: 'school-1',
    departmentId: null,
    user: { _id: 'user-1', role }
});

const buildMap = (overrides = {}) => ({
    _id: 'map-1',
    classId: 'class-1',
    subject: 'subject-1',
    academicYear: '2026-2027',
    status: 'published',
    createdBy: 'teacher-1',
    sections: [{
        unitKey: 'unit-1',
        title: 'Unit 1',
        items: [{
            itemKey: 'week-1',
            title: 'Week 1',
            startWeek: 2,
            endWeek: 3,
            standards: [{ standardId: 'std-in-unit', code: 'RL.5.1', title: 'Read closely' }]
        }]
    }],
    ...overrides
});

const buildRepository = (map = buildMap()) => ({
    findCurrentCurriculumMapByScope: async () => map,
    getTeacherScope: async () => ({ classSubjectKeys: ['class-1:subject-1'] })
});

const query = (value) => ({
    select: () => query(value),
    sort: () => query(value),
    lean: async () => value
});

const buildModels = ({
    assignment = null,
    standard = null,
    gradeRow = null,
    existingLink = null,
    links = [],
    assignments = [],
    distinctGroups = [],
    storedLink = null,
    onCreate = null,
    onDelete = null
} = {}) => ({
    StandardAssignment: {
        findById: () => query(assignment),
        find: () => query(assignments)
    },
    Standard: {
        findById: () => query(standard)
    },
    Grade: {
        findOne: () => query(gradeRow),
        distinct: async () => distinctGroups
    },
    CurriculumUnitAssessment: {
        findOne: () => query(existingLink),
        find: () => query(links),
        findById: () => query(storedLink),
        create: async (payload) => {
            if (onCreate) onCreate(payload);
            return { _id: 'link-new', ...payload };
        },
        deleteOne: async (filter) => {
            if (onDelete) onDelete(filter);
            return { deletedCount: 1 };
        }
    }
});

const buildService = (overrides = {}) => createUnitAssessmentService({
    repository: buildRepository(),
    models: buildModels(),
    resolveTeacher: async () => ({ _id: 'teacher-1' }),
    canTeach: async () => true,
    resourceLister: async () => [],
    ...overrides
});

const linkPayload = (overrides = {}) => ({
    req: buildReq(),
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    unitKey: 'unit-1',
    role: 'unit_test',
    sourceType: 'standard_assignment',
    standardAssignmentId: 'assign-1',
    assessmentGroupId: null,
    ...overrides
});

const expectError = async (promise, statusCode, code) => {
    await assert.rejects(promise, (error) => {
        assert.equal(error.statusCode, statusCode);
        if (code) assert.equal(error.code, code);
        return true;
    });
};

test('a standards test from another class cannot be linked', async () => {
    const service = buildService({
        models: buildModels({
            assignment: {
                _id: 'assign-1',
                school: 'school-1',
                class: 'other-class',
                subject: 'subject-1',
                academicYear: '2026-2027',
                title: 'Quiz',
                standard: 'std-1'
            }
        })
    });

    await expectError(service.linkAssessment(linkPayload()), 400, 'ASSESSMENT_LINK_SCOPE_MISMATCH');
});

test('a standards test from another academic year cannot be linked', async () => {
    const service = buildService({
        models: buildModels({
            assignment: {
                _id: 'assign-1',
                school: 'school-1',
                class: 'class-1',
                subject: 'subject-1',
                academicYear: '2025-2026',
                title: 'Quiz',
                standard: 'std-1'
            }
        })
    });

    await expectError(service.linkAssessment(linkPayload()), 400, 'ASSESSMENT_LINK_SCOPE_MISMATCH');
});

test('hidden assessment kinds are rejected', async () => {
    const service = buildService({
        models: buildModels({
            assignment: {
                _id: 'assign-1',
                school: 'school-1',
                class: 'class-1',
                subject: 'subject-1',
                academicYear: '2026-2027',
                title: 'General test',
                standard: 'std-1',
                generalTest: true
            },
            standard: { category: 'general_assessment' }
        })
    });

    await expectError(service.linkAssessment(linkPayload()), 400, 'ASSESSMENT_LINK_HIDDEN_KIND');
});

test('a missing standards test reports a missing source', async () => {
    const service = buildService({ models: buildModels({ assignment: null }) });
    await expectError(service.linkAssessment(linkPayload()), 404, 'ASSESSMENT_SOURCE_MISSING');
});

test('a missing gradebook quiz reports a missing source', async () => {
    const service = buildService({ models: buildModels({ gradeRow: null }) });
    await expectError(
        service.linkAssessment(linkPayload({
            sourceType: 'gradebook_assessment',
            standardAssignmentId: null,
            assessmentGroupId: 'grp-1'
        })),
        404,
        'ASSESSMENT_SOURCE_MISSING'
    );
});

test('linking the same assessment twice is a conflict', async () => {
    const service = buildService({
        models: buildModels({
            assignment: {
                _id: 'assign-1',
                school: 'school-1',
                class: 'class-1',
                subject: 'subject-1',
                academicYear: '2026-2027',
                title: 'Quiz',
                standard: 'std-1'
            },
            standard: { category: 'reading' },
            existingLink: { _id: 'link-existing' }
        })
    });

    await expectError(service.linkAssessment(linkPayload()), 409, 'ASSESSMENT_LINK_EXISTS');
});

test('a valid link stores the source title and returns the payload', async () => {
    let createdPayload = null;
    const service = buildService({
        models: buildModels({
            assignment: {
                _id: 'assign-1',
                school: 'school-1',
                class: 'class-1',
                subject: 'subject-1',
                academicYear: '2026-2027',
                title: 'Unit 2 reading check',
                standard: 'std-1'
            },
            standard: { category: 'reading' },
            onCreate: (payload) => { createdPayload = payload; }
        })
    });

    const link = await service.linkAssessment(linkPayload());
    assert.equal(link.id, 'link-new');
    assert.equal(link.title, 'Unit 2 reading check');
    assert.equal(link.role, 'unit_test');
    assert.equal(link.sourceRemoved, false);
    assert.equal(createdPayload.academicYear, '2026-2027');
    assert.equal(createdPayload.unitKey, 'unit-1');
    assert.equal(createdPayload.titleSnapshot, 'Unit 2 reading check');
});

test('a gradebook quiz link snapshots the quiz title', async () => {
    const service = buildService({
        models: buildModels({
            gradeRow: { title: 'Fractions quiz', category: 'quiz', gradeType: 'quiz' }
        })
    });

    const link = await service.linkAssessment(linkPayload({
        sourceType: 'gradebook_assessment',
        standardAssignmentId: null,
        assessmentGroupId: 'grp-9'
    }));

    assert.equal(link.title, 'Fractions quiz');
    assert.equal(link.assessmentGroupId, 'grp-9');
    assert.equal(link.standardAssignmentId, null);
});

test('a teacher outside the class and subject is refused', async () => {
    const service = buildService({
        resolveTeacher: async () => ({ _id: 'teacher-2' }),
        canTeach: async () => false
    });

    await expectError(service.linkAssessment(linkPayload({ req: buildReq('teacher') })), 403);
});

test('an administrator may link without a teacher profile', async () => {
    const service = buildService({
        models: buildModels({
            assignment: {
                _id: 'assign-1',
                school: 'school-1',
                class: 'class-1',
                subject: 'subject-1',
                academicYear: '2026-2027',
                title: 'Quiz',
                standard: 'std-1'
            },
            standard: { category: 'reading' }
        }),
        resolveTeacher: async () => null
    });
    const link = await service.linkAssessment(linkPayload({ req: buildReq('admin') }));
    assert.equal(link.id, 'link-new');
});

test('unlinking another school link is not found', async () => {
    const service = buildService({
        models: buildModels({ storedLink: { _id: 'link-1', school: 'school-2', unitKey: 'unit-1' } })
    });

    await expectError(service.unlinkAssessment({ req: buildReq(), unitKey: 'unit-1', linkId: 'link-1' }), 404, 'UNIT_LINK_NOT_FOUND');
});

test('unlinking a link of another unit is not found', async () => {
    const service = buildService({
        models: buildModels({ storedLink: { _id: 'link-1', school: 'school-1', unitKey: 'unit-2' } })
    });

    await expectError(service.unlinkAssessment({ req: buildReq(), unitKey: 'unit-1', linkId: 'link-1' }), 404, 'UNIT_LINK_NOT_FOUND');
});

test('unlinking removes the link for staff of the class and subject', async () => {
    let deletedFilter = null;
    const service = buildService({
        models: buildModels({
            storedLink: { _id: 'link-1', school: 'school-1', unitKey: 'unit-1', class: 'class-1', subject: 'subject-1' },
            onDelete: (filter) => { deletedFilter = filter; }
        })
    });

    const result = await service.unlinkAssessment({ req: buildReq(), unitKey: 'unit-1', linkId: 'link-1' });
    assert.equal(result.id, 'link-1');
    assert.deepEqual(deletedFilter, { _id: 'link-1', school: 'school-1' });
});

test('the hub marks links whose source disappeared', async () => {
    const links = [
        {
            _id: 'link-a',
            role: 'pre_check',
            sourceType: 'standard_assignment',
            standardAssignment: 'assign-gone',
            assessmentGroupId: null,
            titleSnapshot: 'Removed test'
        },
        {
            _id: 'link-b',
            role: 'unit_test',
            sourceType: 'gradebook_assessment',
            standardAssignment: null,
            assessmentGroupId: 'grp-live',
            titleSnapshot: 'Live quiz'
        }
    ];

    const service = buildService({
        models: buildModels({
            links,
            assignments: [{ _id: 'assign-other' }],
            distinctGroups: ['grp-live']
        }),
        resourceLister: async (scope) => [{ id: 'resource-1', title: 'Video', url: scope.unitKey }]
    });

    const hub = await service.getUnitHub({
        req: buildReq(),
        classId: 'class-1',
        subjectId: 'subject-1',
        academicYear: '2026-2027',
        unitKey: 'unit-1'
    });

    assert.equal(hub.mapId, 'map-1');
    assert.equal(hub.unit.key, 'unit-1');
    assert.equal(hub.unit.startWeek, 2);
    assert.equal(hub.unit.endWeek, 3);
    assert.equal(hub.unit.standards[0].code, 'RL.5.1');
    assert.equal(hub.assessments[0].sourceRemoved, true);
    assert.equal(hub.assessments[1].sourceRemoved, false);
    assert.equal(hub.resources.length, 1);
    assert.equal(hub.resources[0].url, 'unit-1');
});

test('the hub reports a missing current map instead of an empty unit', async () => {
    const service = buildService({ repository: buildRepository(null) });
    await expectError(
        service.getUnitHub({
            req: buildReq(),
            classId: 'class-1',
            subjectId: 'subject-1',
            academicYear: '2026-2027',
            unitKey: 'unit-1'
        }),
        404,
        'UNIT_MAP_MISSING'
    );
});

test('the hub reports an unknown unit', async () => {
    const service = buildService();
    await expectError(
        service.getUnitHub({
            req: buildReq(),
            classId: 'class-1',
            subjectId: 'subject-1',
            academicYear: '2026-2027',
            unitKey: 'unit-missing'
        }),
        404,
        'UNIT_NOT_FOUND'
    );
});
