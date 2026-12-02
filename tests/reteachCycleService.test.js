import test from 'node:test';
import assert from 'node:assert/strict';

import { createReteachCycleService } from '../services/curriculumLoop/reteachCycleService.js';

const SCHOOL = '65f000000000000000000001';
const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const STANDARD = '65f000000000000000000004';
const LESSON = '65f000000000000000000005';
const ASSIGNMENT = '65f000000000000000000006';
const ASSIGNMENT2 = '65f000000000000000000008';
const OTHER_CLASS_LESSON = '65f000000000000000000007';

let idCounter = 0;
const nextId = () => {
    idCounter += 1;
    return `65f00000000000000000${String(1000 + idCounter)}`;
};

const makeStore = (initial = []) => {
    const docs = initial;
    const matches = (query) => (doc) => Object.entries(query).every(([key, value]) => (
        String(doc[key]) === String(value)
    ));

    return {
        docs,
        async create(payload) {
            const doc = {
                _id: nextId(),
                actions: Array.isArray(payload.actions) ? [...payload.actions] : [],
                status: payload.status || 'open',
                createdAt: new Date(),
                async save() { return this; },
                ...payload
            };
            docs.push(doc);
            return doc;
        },
        findOne(query) {
            const found = docs.find(matches(query)) || null;
            const promise = Promise.resolve(found);
            return {
                lean: async () => found,
                then: (onFulfilled, onRejected) => promise.then(onFulfilled, onRejected)
            };
        },
        find(query) {
            const rows = docs.filter(matches(query));
            return {
                sort() { return this; },
                limit(count) { this.count = count; return this; },
                lean: async () => rows.slice(0, this.count || rows.length)
            };
        }
    };
};

const makeRefModels = (refs = {}) => ({
    findById: (id) => ({
        select: () => ({
            lean: async () => refs[String(id)] || null
        })
    })
});

const UNIT = {
    unitKey: 'u1',
    items: [{ standards: [{ standardId: STANDARD, code: '5.RL.1', title: 'Quote accurately' }] }]
};

const makeResults = ({ notYetStudentIds = ['s2', 's3'], met = 1 } = {}) => ({
    standardSummaries: [{
        standardId: STANDARD,
        met,
        notYet: notYetStudentIds.length,
        noEvidence: 0,
        decision: notYetStudentIds.length <= 3 ? 'individual' : 'whole_class',
        notYetStudentIds
    }],
    students: [
        { id: 's1', name: 'Student One' },
        { id: 's2', name: 'Student Two' },
        { id: 's3', name: 'Student Three' },
        { id: 's4', name: 'Student Four' }
    ],
    cells: [
        { studentId: 's1', standardId: STANDARD, level: 'met', latest: { percent: 90 } },
        { studentId: 's2', standardId: STANDARD, level: 'met', latest: { percent: 85 } },
        { studentId: 's3', standardId: STANDARD, level: 'not_yet', latest: { percent: 40 } },
        { studentId: 's4', standardId: STANDARD, level: 'not_yet', latest: { percent: 30 } }
    ]
});

const makeService = (overrides = {}) => {
    const accessCalls = [];
    const cycleStore = makeStore();
    const service = createReteachCycleService({
        models: {
            ReteachCycle: cycleStore,
            LessonPlan: makeRefModels({
                [LESSON]: { school: SCHOOL, class: CLASS, subject: SUBJECT },
                [OTHER_CLASS_LESSON]: { school: SCHOOL, class: '65f000000000000000000099', subject: SUBJECT }
            }),
            StandardAssignment: makeRefModels({
                [ASSIGNMENT]: { school: SCHOOL, class: CLASS, subject: SUBJECT },
                [ASSIGNMENT2]: { school: SCHOOL, class: CLASS, subject: SUBJECT }
            })
        },
        loadUnit: async () => ({ map: { academicYear: '2026-2027' }, unit: UNIT }),
        resultsLoader: async () => makeResults(),
        policyLoader: async () => ({ reassessment: { maxPerStandard: 2, correctiveRequired: false } }),
        assertAccess: async (scope) => { accessCalls.push(scope); },
        now: () => new Date('2026-11-30T10:00:00.000Z'),
        ...overrides
    });
    return { service, accessCalls, cycleStore };
};

const req = {
    schoolId: SCHOOL,
    user: { _id: '65f0000000000000000000aa', role: 'teacher' }
};

const scope = {
    classId: CLASS,
    subjectId: SUBJECT,
    academicYear: '2026-2027',
    unitKey: 'u1',
    standardId: STANDARD
};

test('createCycle captures the baseline and defaults to the not-yet students', async () => {
    const { service, accessCalls, cycleStore } = makeService();

    const cycle = await service.createCycle({ req, ...scope });

    assert.equal(cycle.status, 'open');
    assert.equal(cycle.decision, 'individual');
    assert.deepEqual(cycle.studentIds, ['s2', 's3']);
    assert.equal(cycle.baseline.notYetCount, 2);
    assert.equal(cycle.baseline.assessedCount, 3);
    assert.equal(cycle.baseline.at.toISOString(), '2026-11-30T10:00:00.000Z');
    assert.equal(cycleStore.docs[0].school, SCHOOL);
    assert.equal(cycleStore.docs[0].createdBy, req.user._id);
    assert.equal(accessCalls[0].classId, CLASS);
    assert.equal(accessCalls[0].subjectId, SUBJECT);
});

test('createCycle keeps only students from the class roster', async () => {
    const { service } = makeService();

    const cycle = await service.createCycle({ req, ...scope, decision: 'small_group', studentIds: ['s3'] });
    assert.deepEqual(cycle.studentIds, ['s3']);
    assert.equal(cycle.decision, 'small_group');

    await assert.rejects(
        () => service.createCycle({ req, ...scope, studentIds: ['outsider'] }),
        (error) => error.statusCode === 400 && error.code === 'RETEACH_CYCLE_UNKNOWN_STUDENT'
    );
});

test('createCycle rejects a standard with no not-yet students and one outside the unit', async () => {
    const { service } = makeService({
        resultsLoader: async () => makeResults({ notYetStudentIds: [], met: 4 })
    });
    await assert.rejects(
        () => service.createCycle({ req, ...scope }),
        (error) => error.statusCode === 400 && error.code === 'RETEACH_CYCLE_NOT_NEEDED'
    );

    const outside = makeService();
    await assert.rejects(
        () => outside.service.createCycle({ req, ...scope, standardId: '65f0000000000000000000bb' }),
        (error) => error.statusCode === 404 && error.code === 'UNIT_STANDARD_NOT_FOUND'
    );
});

test('attachAction records an action once and rejects references from another class', async () => {
    const { service } = makeService();
    const cycle = await service.createCycle({ req, ...scope });

    const updated = await service.attachAction({
        req,
        id: cycle.id,
        action: { type: 'reteach_lesson', refId: LESSON }
    });
    assert.equal(updated.actions.length, 1);
    assert.deepEqual(updated.actions[0], {
        type: 'reteach_lesson',
        refModel: 'LessonPlan',
        refId: LESSON,
        createdAt: new Date('2026-11-30T10:00:00.000Z')
    });

    const again = await service.attachAction({
        req,
        id: cycle.id,
        action: { type: 'reteach_lesson', refId: LESSON }
    });
    assert.equal(again.actions.length, 1);

    await assert.rejects(
        () => service.attachAction({ req, id: cycle.id, action: { type: 'practice', refId: OTHER_CLASS_LESSON } }),
        (error) => error.statusCode === 400 && error.code === 'RETEACH_ACTION_REF_INVALID'
    );
});

test('a closed cycle cannot accept new actions', async () => {
    const { service } = makeService();
    const cycle = await service.createCycle({ req, ...scope });

    const closed = await service.updateCycle({ req, id: cycle.id, status: 'closed' });
    assert.equal(closed.status, 'closed');

    await assert.rejects(
        () => service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } }),
        (error) => error.statusCode === 409 && error.code === 'RETEACH_CYCLE_CLOSED'
    );
});

test('getCycle reports the latest counts for the cycle students only', async () => {
    const { service } = makeService();
    const cycle = await service.createCycle({ req, ...scope });

    const detail = await service.getCycle({ req, id: cycle.id });

    assert.equal(detail.cycle.id, cycle.id);
    assert.equal(detail.students.length, 2);
    assert.deepEqual(detail.students.map((student) => student.id), ['s2', 's3']);
    assert.equal(detail.latest.metCount, 1);
    assert.equal(detail.latest.notYetCount, 1);
    assert.equal(detail.latest.assessedCount, 2);
});

test('listCycles scopes to the class, subject, and unit', async () => {
    const { service } = makeService();
    await service.createCycle({ req, ...scope });

    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });
    assert.equal(cycles.length, 1);
    assert.equal(cycles[0].standardId, STANDARD);

    const empty = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u2'
    });
    assert.deepEqual(empty.cycles, []);
});

test('a re-check needs a recorded corrective action when the policy requires it', async () => {
    const { service } = makeService({
        policyLoader: async () => ({ reassessment: { maxPerStandard: 2, correctiveRequired: true } })
    });
    const cycle = await service.createCycle({ req, ...scope });

    await assert.rejects(
        () => service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } }),
        (error) => error.statusCode === 400 && error.code === 'REASSESSMENT_CORRECTIVE_REQUIRED'
    );

    await service.attachAction({ req, id: cycle.id, action: { type: 'practice', refId: ASSIGNMENT } });
    const updated = await service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } });
    assert.equal(updated.actions.filter((action) => action.type === 'recheck').length, 1);
});

test('the reassessment cap blocks an extra re-check for the standard', async () => {
    const { service } = makeService({
        policyLoader: async () => ({ reassessment: { maxPerStandard: 1, correctiveRequired: false } })
    });
    const cycle = await service.createCycle({ req, ...scope });

    await service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } });
    await assert.rejects(
        () => service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT2 } }),
        (error) => error.statusCode === 409 && error.code === 'REASSESSMENT_CAP_REACHED'
    );
});

test('move_on records a closed cycle with no students and no actions', async () => {
    const { service } = makeService();

    const cycle = await service.createCycle({ req, ...scope, decision: 'move_on' });

    assert.equal(cycle.status, 'closed');
    assert.equal(cycle.decision, 'move_on');
    assert.deepEqual(cycle.studentIds, []);
    assert.deepEqual(cycle.actions, []);
    assert.equal(cycle.baseline.notYetCount, 2);
    assert.equal(cycle.baseline.assessedCount, 3);

    await assert.rejects(
        () => service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } }),
        (error) => error.statusCode === 409 && error.code === 'RETEACH_CYCLE_CLOSED'
    );
});

test('move_on is accepted even when every student has already met the standard', async () => {
    const { service } = makeService({
        resultsLoader: async () => makeResults({ notYetStudentIds: [], met: 4 })
    });

    const cycle = await service.createCycle({ req, ...scope, decision: 'move_on' });

    assert.equal(cycle.status, 'closed');
    assert.deepEqual(cycle.studentIds, []);
    assert.equal(cycle.baseline.notYetCount, 0);
    assert.equal(cycle.baseline.assessedCount, 4);
});
