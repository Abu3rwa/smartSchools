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
    const actionTypes = (doc) => (doc.actions || []).map((action) => action.type);
    const matches = (query) => (doc) => Object.entries(query).every(([key, value]) => {
        if (key === 'actions.type') return actionTypes(doc).includes(value);
        if (value?.$in) return value.$in.map(String).includes(String(doc[key]));
        if (value?.$ne) return String(doc[key]) !== String(value.$ne);
        return String(doc[key]) === String(value);
    });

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
            let rows = docs.filter(matches(query));
            return {
                select() { return this; },
                sort() { rows = [...rows].sort((a, b) => b.createdAt - a.createdAt); return this; },
                limit(count) { rows = rows.slice(0, count); return this; },
                lean: async () => rows
            };
        }
    };
};

const makeRefModels = (refs = {}) => ({
    updateOne: async () => ({ modifiedCount: 1 }),
    find: (query) => {
        const rows = query._id.$in.filter((id) => refs[String(id)]).map((id) => ({ _id: id, students: [] }));
        const chain = { select: () => chain, lean: async () => rows };
        return chain;
    },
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
        settle: async () => {},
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

test('createCycle calculates only its own skill, from the unit it already read', async () => {
    const asked = [];
    const { service } = makeService({ resultsLoader: async (request) => { asked.push(request); return makeResults(); } });
    await service.createCycle({ req, ...scope, decision: 'small_group' });
    assert.deepEqual(asked[0].standardIds, [STANDARD]);
    assert.equal(asked[0].loadedUnit.unit, UNIT);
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

const evidenceRow = (studentId, date) => ({
    studentId,
    standardId: STANDARD,
    date,
    percent: 90,
    sourceType: 'standards_test',
    sourceId: `quiz-${studentId}`,
    purpose: 'summative',
    scoredPoints: 5
});

const withEvidence = (rows, base = makeResults()) => ({ ...base, evidence: { rows } });

test('createCycle stores the per-student baseline', async () => {
    const { service, cycleStore } = makeService();

    const cycle = await service.createCycle({ req, ...scope });

    assert.deepEqual(cycle.baseline.students, [
        { studentId: 's2', level: 'met', latestDate: null },
        { studentId: 's3', level: 'not_yet', latestDate: null }
    ]);
    const stored = cycleStore.docs[0].baseline.students;
    assert.deepEqual(stored.map((entry) => ({ student: String(entry.student), level: entry.level })), [
        { student: 's2', level: 'met' },
        { student: 's3', level: 'not_yet' }
    ]);
});

test('listCycles reports honest outcomes for open cycles', async () => {
    let results = makeResults();
    const { service } = makeService({ resultsLoader: async () => results });

    await service.createCycle({ req, ...scope });

    results = withEvidence([evidenceRow('s2', '2026-12-01T10:00:00.000Z')]);
    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });

    const cycle = cycles[0];
    assert.deepEqual(cycle.outcomes.counts, {
        supported: 2,
        done: 1,
        metAfterSupport: 1,
        stillNotYet: 0,
        practiceNotDone: 0,
        noNewEvidence: 1
    });
    assert.equal(cycle.outcomes.readyToClose, false);
    assert.equal(cycle.outcomes.students.find((student) => student.studentId === 's2').outcome, 'met_after_support');
});

test('evidence dated before the cycle start never counts as after', async () => {
    let results = makeResults();
    const { service } = makeService({ resultsLoader: async () => results });
    await service.createCycle({ req, ...scope });

    results = withEvidence([evidenceRow('s2', '2026-11-30T09:00:00.000Z')]);
    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });

    assert.equal(cycles[0].outcomes.counts.metAfterSupport, 0);
    assert.equal(cycles[0].outcomes.counts.noNewEvidence, 2);
});

test('an unfinished practice is reported before waiting for evidence', async () => {
    let results = makeResults();
    let completedSessions = new Map();
    const { service } = makeService({
        resultsLoader: async () => results,
        progressLoader: async () => ({ completedSessions, submittedEntries: new Map() })
    });

    const cycle = await service.createCycle({ req, ...scope });
    await service.attachAction({ req, id: cycle.id, action: { type: 'practice', refId: ASSIGNMENT } });

    const first = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });
    assert.equal(first.cycles[0].outcomes.counts.practiceNotDone, 2);
    assert.equal(first.cycles[0].outcomes.counts.noNewEvidence, 0);

    completedSessions = new Map([[`${ASSIGNMENT}:s2`, true]]);
    const second = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });
    assert.equal(second.cycles[0].outcomes.counts.practiceNotDone, 1);
    assert.equal(second.cycles[0].outcomes.counts.noNewEvidence, 1);

    results = withEvidence([evidenceRow('s2', '2026-12-01T10:00:00.000Z')]);
    const third = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });
    assert.equal(third.cycles[0].outcomes.counts.metAfterSupport, 1);
    assert.equal(third.cycles[0].outcomes.counts.practiceNotDone, 1);
});

test('readyToClose appears only when every student passed on the report card', async () => {
    const metCells = makeResults();
    metCells.cells = metCells.cells.map((cell) => (
        cell.studentId === 's3' ? { ...cell, level: 'met' } : cell
    ));
    const results = withEvidence([
        evidenceRow('s2', '2026-12-01T10:00:00.000Z'),
        evidenceRow('s3', '2026-12-01T10:00:00.000Z')
    ], metCells);
    const { service } = makeService({ resultsLoader: async () => results });

    await service.createCycle({ req, ...scope });
    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });

    assert.equal(cycles[0].outcomes.counts.metAfterSupport, 2);
    assert.equal(cycles[0].outcomes.readyToClose, true);
});

test('a submitted re-check alone does not make the round ready to close', async () => {
    const results = withEvidence([evidenceRow('s2', '2026-12-01T10:00:00.000Z')]);
    const { service } = makeService({
        resultsLoader: async () => results,
        progressLoader: async () => ({
            completedSessions: new Map(),
            submittedEntries: new Map([[`${ASSIGNMENT}:s3`, true]])
        })
    });

    const cycle = await service.createCycle({ req, ...scope });
    await service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } });

    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });
    const outcomes = cycles[0].outcomes;
    assert.equal(outcomes.students.find((student) => student.studentId === 's3').recheckSubmitted, true);
    assert.equal(outcomes.readyToClose, false);
});

test('old cycles without a per-student baseline still compute outcomes', async () => {
    let results = makeResults();
    const { service, cycleStore } = makeService({ resultsLoader: async () => results });
    await service.createCycle({ req, ...scope });

    cycleStore.docs[0].baseline = { notYetCount: 2, assessedCount: 3 };
    cycleStore.docs[0].createdAt = new Date('2026-11-30T10:00:00.000Z');

    results = withEvidence([evidenceRow('s2', '2026-12-01T10:00:00.000Z')]);
    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });

    assert.deepEqual(cycles[0].baseline.students, []);
    assert.equal(cycles[0].outcomes.counts.metAfterSupport, 1);
});

test('a closed cycle lists without outcomes and close stays unchanged', async () => {
    const { service } = makeService();
    await service.createCycle({ req, ...scope, decision: 'move_on' });

    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });

    assert.equal(cycles[0].status, 'closed');
    assert.equal(cycles[0].outcomes, null);
});

test('getCycle returns outcomes, readyToClose and per-student rows', async () => {
    const base = makeResults();
    base.cells = base.cells.map((cell) => (
        cell.studentId === 's3' ? { ...cell, level: 'met' } : cell
    ));
    const results = withEvidence([evidenceRow('s3', '2026-12-01T10:00:00.000Z')], base);
    const { service } = makeService({ resultsLoader: async () => results });

    const cycle = await service.createCycle({ req, ...scope, studentIds: ['s3'] });
    const detail = await service.getCycle({ req, id: cycle.id });

    assert.equal(detail.cycle.outcomes.counts.metAfterSupport, 1);
    assert.equal(detail.cycle.outcomes.readyToClose, true);
    assert.equal(detail.students.length, 1);
    assert.equal(detail.students[0].outcome, 'met_after_support');
    assert.equal(detail.students[0].recheckSubmitted, false);
    assert.equal(detail.latest.metCount, 1);
});

test('createCycle stores the optional staff note and returns it', async () => {
    const { service, cycleStore } = makeService();

    const cycle = await service.createCycle({
        req,
        ...scope,
        note: '  Reteach with fraction strips  '
    });

    assert.equal(cycle.decisionNote, 'Reteach with fraction strips');
    assert.equal(cycleStore.docs[0].decisionNote, 'Reteach with fraction strips');
});

test('an open cycle note can be edited, and a closed cycle rejects the edit', async () => {
    const { service } = makeService();
    const cycle = await service.createCycle({ req, ...scope, note: 'First plan' });

    const patched = await service.updateCycle({ req, id: cycle.id, note: 'Second plan' });
    assert.equal(patched.decisionNote, 'Second plan');

    await service.updateCycle({ req, id: cycle.id, status: 'closed' });

    await assert.rejects(
        () => service.updateCycle({ req, id: cycle.id, note: 'Too late' }),
        (error) => error.statusCode === 409 && error.code === 'RETEACH_CYCLE_CLOSED'
    );
});

test('extend records a closed cycle with no students and no actions', async () => {
    const { service } = makeService();

    const cycle = await service.createCycle({ req, ...scope, decision: 'extend' });

    assert.equal(cycle.status, 'closed');
    assert.equal(cycle.decision, 'extend');
    assert.deepEqual(cycle.studentIds, []);
    assert.deepEqual(cycle.actions, []);
    assert.equal(cycle.followUpDate, null);

    await assert.rejects(
        () => service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } }),
        (error) => error.statusCode === 409 && error.code === 'RETEACH_CYCLE_CLOSED'
    );
});

test('followUpDate is stored, editable on an open cycle, and cleared with null', async () => {
    const { service, cycleStore } = makeService();

    const cycle = await service.createCycle({ req, ...scope, followUpDate: '2026-12-05' });
    assert.equal(new Date(cycle.followUpDate).toISOString().slice(0, 10), '2026-12-05');
    assert.equal(new Date(cycleStore.docs[0].followUpDate).toISOString().slice(0, 10), '2026-12-05');

    const moved = await service.updateCycle({ req, id: cycle.id, followUpDate: '2026-12-12' });
    assert.equal(new Date(moved.followUpDate).toISOString().slice(0, 10), '2026-12-12');

    const cleared = await service.updateCycle({ req, id: cycle.id, followUpDate: null });
    assert.equal(cleared.followUpDate, null);

    await assert.rejects(
        () => service.updateCycle({ req, id: cycle.id, followUpDate: 'not-a-date' }),
        (error) => error.statusCode === 400 && error.code === 'RETEACH_FOLLOW_UP_INVALID'
    );
});

test('a new response supersedes the open cycle for the same standard and unit', async () => {
    const { service } = makeService();

    const first = await service.createCycle({ req, ...scope });
    assert.equal(first.status, 'open');

    const second = await service.createCycle({ req, ...scope, decision: 'whole_class' });
    assert.equal(second.status, 'open');

    const { cycles } = await service.listCycles({
        req,
        classId: CLASS,
        subjectId: SUBJECT,
        academicYear: '2026-2027',
        unitKey: 'u1'
    });
    const byId = new Map(cycles.map((cycle) => [cycle.id, cycle]));
    assert.equal(byId.get(first.id).status, 'closed');
    assert.equal(byId.get(second.id).status, 'open');
});

test('undo marks the cycle undone and blocks further actions', async () => {
    const { service } = makeService();
    const cycle = await service.createCycle({ req, ...scope });

    const undone = await service.updateCycle({ req, id: cycle.id, status: 'undone' });
    assert.equal(undone.status, 'undone');

    await assert.rejects(
        () => service.attachAction({ req, id: cycle.id, action: { type: 'recheck', refId: ASSIGNMENT } }),
        (error) => error.statusCode === 409 && error.code === 'RETEACH_CYCLE_CLOSED'
    );
});

test('supporting one student keeps the open round running for the others', async () => {
    const { service, cycleStore } = makeService();

    const round = await service.createCycle({ req, ...scope });
    assert.deepEqual(round.studentIds, ['s2', 's3']);

    const single = await service.createCycle({ req, ...scope, decision: 'individual', studentIds: ['s3'] });
    assert.equal(single.status, 'open');
    assert.deepEqual(single.studentIds, ['s3']);

    const first = cycleStore.docs.find((doc) => doc._id === round.id);
    assert.equal(first.status, 'open');
    assert.deepEqual(first.students.map(String), ['s2']);
});

test('moving on one student keeps the open round running for the others', async () => {
    const { service, cycleStore } = makeService();

    const round = await service.createCycle({ req, ...scope });
    const moved = await service.createCycle({ req, ...scope, decision: 'move_on', studentIds: ['s2'] });

    assert.equal(moved.status, 'closed');
    assert.deepEqual(moved.studentIds, ['s2']);

    const first = cycleStore.docs.find((doc) => doc._id === round.id);
    assert.equal(first.status, 'open');
    assert.deepEqual(first.students.map(String), ['s3']);
});

test('a round closes only when its last student is taken over', async () => {
    const { service, cycleStore } = makeService();

    const round = await service.createCycle({ req, ...scope, studentIds: ['s3'] });
    await service.createCycle({ req, ...scope, decision: 'move_on', studentIds: ['s3'] });

    const first = cycleStore.docs.find((doc) => doc._id === round.id);
    assert.equal(first.status, 'closed');
});

test('moving on named students rejects students outside the class', async () => {
    const { service } = makeService();
    await assert.rejects(
        () => service.createCycle({ req, ...scope, decision: 'move_on', studentIds: ['outsider'] }),
        (error) => error.statusCode === 400 && error.code === 'RETEACH_CYCLE_UNKNOWN_STUDENT'
    );
});

// Phase 6 — one-tap respond.

test('a one-tap support round never records move on by accident', async () => {
    const { service, cycleStore } = makeService({
        resultsLoader: async () => ({
            ...makeResults({ notYetStudentIds: [] }),
            standardSummaries: [{ standardId: STANDARD, met: 4, notYet: 0, noEvidence: 0, decision: 'move_on', notYetStudentIds: [] }]
        })
    });
    await assert.rejects(
        () => service.createCycle({ req, ...scope, requireSupport: true }),
        (error) => error.code === 'RETEACH_CYCLE_NOT_NEEDED'
    );
    assert.equal(cycleStore.docs.length, 0);
});

test('addStudents joins a running round without closing it for the others', async () => {
    const assignmentUpdates = [];
    const { service, cycleStore } = makeService();
    const models = {
        ReteachCycle: cycleStore,
        LessonPlan: makeRefModels({}),
        StandardAssignment: {
            ...makeRefModels({ [ASSIGNMENT]: { school: SCHOOL, class: CLASS, subject: SUBJECT } }),
            updateMany: async (filter, update) => { assignmentUpdates.push({ filter, update }); return { ok: 1 }; }
        }
    };
    const withModels = createReteachCycleService({
        models,
        loadUnit: async () => ({ map: { academicYear: '2026-2027' }, unit: UNIT }),
        resultsLoader: async () => makeResults(),
        policyLoader: async () => ({ reassessment: { maxPerStandard: 2 } }),
        assertAccess: async () => {},
        now: () => new Date('2026-11-30T10:00:00.000Z')
    });

    const cycle = await service.createCycle({ req, ...scope });
    const doc = cycleStore.docs.find((entry) => entry._id === cycle.id);
    doc.baseline = { students: [] };
    doc.actions = [{ type: 'practice', refModel: 'StandardAssignment', refId: ASSIGNMENT }];
    doc.draftPack = { studentIds: ['s2', 's3'], practice: [], recheck: [] };

    const updated = await withModels.addStudents({ req, id: cycle.id, studentIds: ['s4', 's2'] });

    assert.equal(updated.status, 'open');
    assert.deepEqual(updated.studentIds, ['s2', 's3', 's4']);
    assert.equal(updated.baseline.students.at(-1).studentId, 's4');
    assert.equal(updated.baseline.students.at(-1).level, 'not_yet');
    assert.deepEqual(doc.draftPack.studentIds, ['s2', 's3', 's4']);
    assert.equal(assignmentUpdates.length, 1);
    assert.deepEqual(assignmentUpdates[0].update.$addToSet.students.$each, ['s4']);
    assert.deepEqual(assignmentUpdates[0].filter['students.0'], { $exists: true });
});

test('addStudents refuses a closed round and students outside the class', async () => {
    const { service, cycleStore } = makeService();
    const cycle = await service.createCycle({ req, ...scope });
    await assert.rejects(
        () => service.addStudents({ req, id: cycle.id, studentIds: ['nobody'] }),
        (error) => error.code === 'RETEACH_CYCLE_UNKNOWN_STUDENT'
    );
    cycleStore.docs.find((entry) => entry._id === cycle.id).status = 'closed';
    await assert.rejects(
        () => service.addStudents({ req, id: cycle.id, studentIds: ['s4'] }),
        (error) => error.code === 'RETEACH_CYCLE_CLOSED'
    );
});

// All standards on one page: rounds of every unit.

const allUnits = { req, classId: CLASS, subjectId: SUBJECT, academicYear: '2026-2027' };

test('without a unit, the open rounds of every unit are listed', async () => {
    const { service } = makeService();
    const first = await service.createCycle({ req, ...scope, studentIds: ['s2'] });
    const second = await service.createCycle({ req, ...scope, unitKey: 'u2', studentIds: ['s3'] });

    const { cycles } = await service.listCycles(allUnits);
    assert.deepEqual(cycles.map((cycle) => cycle.id).sort(), [first.id, second.id].sort());
    assert.deepEqual(cycles.map((cycle) => cycle.unitKey).sort(), ['u1', 'u2']);
});

test('an old round that is still open is listed behind 60 newer closed ones, once', async () => {
    const { service, cycleStore } = makeService();
    const base = { school: SCHOOL, class: CLASS, subject: SUBJECT, academicYear: '2026-2027', standard: STANDARD, decision: 'individual' };
    for (let day = 0; day < 60; day += 1) {
        await cycleStore.create({ ...base, unitKey: 'u2', students: ['s2'], status: 'closed', createdAt: new Date(2026, 9, 1 + day) });
    }
    const old = await cycleStore.create({ ...base, unitKey: 'u1', students: ['s3'], status: 'open', createdAt: new Date(2026, 7, 1) });

    const { cycles } = await service.listCycles(allUnits);
    assert.equal(cycles.length, 51);
    assert.equal(cycles.at(-1).id, old._id);
    assert.equal(cycles.filter((cycle) => cycle.id === old._id).length, 1);
});

test('a new round in another unit takes its students from the open round, so nobody is in two', async () => {
    const { service, cycleStore } = makeService();
    const first = await service.createCycle({ req, ...scope });
    const second = await service.createCycle({ req, ...scope, unitKey: 'u2', studentIds: ['s3'], decision: 'individual' });

    const stored = (id) => cycleStore.docs.find((doc) => doc._id === id);
    assert.deepEqual(stored(first.id).students, ['s2']);
    assert.equal(stored(first.id).status, 'open');
    assert.equal(stored(first.id).unitKey, 'u1', 'a saved round keeps its unit');
    assert.deepEqual(stored(second.id).students, ['s3']);
});
