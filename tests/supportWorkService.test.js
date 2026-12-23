import assert from 'node:assert/strict';
import test from 'node:test';

import { createSupportWorkService } from '../services/curriculumLoop/supportWorkService.js';

const chain = (value) => {
    const query = { select: () => query, sort: () => query, limit: () => query, lean: async () => value };
    return query;
};

const req = { schoolId: 'school-1', school: {}, user: { _id: 'user-1', role: 'teacher' } };

const round = {
    _id: 'round-1',
    class: 'class-z',
    subject: 'english',
    standard: 'std-1',
    unitKey: 'unit-1',
    status: 'open',
    students: ['a', 'b'],
    actions: [
        { type: 'practice', refId: 'practice-1' },
        { type: 'recheck', refId: 'check-1' },
        { type: 'live_lesson', refId: 'lesson-1' }
    ]
};

const setup = ({ rounds = [round], pairs = [{ classId: 'class-z', subjectId: 'english' }], teacher = { _id: 't1' }, assignments, checks = [] } = {}) => {
    const queries = {};
    const track = (name, value) => ({ find: (query) => { queries[name] = query; return chain(value); } });
    const trackAssignments = (alone, sent) => ({
        find: (query) => {
            queries[query.sendKey ? 'checks' : 'assignments'] = query;
            return chain(query.sendKey ? alone : [...sent, ...alone]);
        }
    });
    const service = createSupportWorkService({
        models: {
            ReteachCycle: track('rounds', rounds),
            StandardAssignment: trackAssignments(checks, assignments || [
                { _id: 'practice-1', title: 'Conjunctions practice', students: ['a', 'b'], assignedDate: '2026-12-23T08:00:00Z', dueDate: '2026-12-30T00:00:00Z' },
                { _id: 'check-1', title: 'Conjunctions quick check', students: ['a', 'b'], assignedDate: '2026-12-23T08:00:01Z' }
            ]),
            PracticeSession: track('sessions', [{ assignment: 'practice-1', student: 'a' }]),
            StandardsGradebookEntry: track('entries', []),
            Class: track('classes', [{ _id: 'class-z', name: 'Grade 5-Z' }]),
            Subject: track('subjects', [{ _id: 'english', name: 'English' }])
        },
        resolveTeacher: async () => teacher,
        loadAssignments: async () => pairs,
        resolveYear: () => '2026-2027'
    });
    return { service, queries };
};

test('sent practice and its quick check are listed with who has finished', async () => {
    const { items } = await setup().service.listForTeacher({ req });

    assert.deepEqual(items.map((item) => [item.id, item.kind, item.doneCount, item.studentCount]), [
        ['check-1', 'check', 0, 2],
        ['practice-1', 'practice', 1, 2]
    ]);
    assert.equal(items[1].className, 'Grade 5-Z');
    assert.equal(items[1].dueDate, '2026-12-30T00:00:00Z');
    assert.equal(items[1].unitKey, 'unit-1');
});

test('only rounds of this school and the class and subject pairs the teacher teaches are read', async () => {
    const { service, queries } = setup();
    await service.listForTeacher({ req });

    assert.equal(queries.rounds.school, 'school-1');
    assert.equal(queries.rounds.academicYear, '2026-2027');
    assert.deepEqual(queries.rounds.status, { $ne: 'undone' });
    assert.deepEqual(queries.rounds.$or, [{ class: 'class-z', subject: 'english' }]);
    assert.equal(queries.assignments.school, 'school-1');
    assert.equal(queries.assignments.isActive, true);
});

test('practice that was taken back is left out, and a teacher without classes reads nothing', async () => {
    assert.deepEqual((await setup({ assignments: [] }).service.listForTeacher({ req })).items, []);

    const none = setup({ pairs: [] });
    assert.deepEqual((await none.service.listForTeacher({ req })).items, []);
    assert.equal(none.queries.rounds, undefined);
});

test('an account without a teacher profile is refused', async () => {
    await assert.rejects(setup({ teacher: null }).service.listForTeacher({ req }), { code: 'TEACHER_PROFILE_NOT_FOUND' });
});

test('a check sent without a support round is listed too, only for classes the teacher teaches', async () => {
    const alone = {
        _id: 'assess-1', title: 'Verb tenses: quick check', class: 'class-z', subject: 'english', standard: 'std-2',
        students: ['b'], assignedDate: '2026-12-24T08:00:00Z'
    };
    const { service, queries } = setup({ checks: [alone] });
    const { items } = await service.listForTeacher({ req });

    assert.deepEqual([items[0].id, items[0].kind, items[0].studentCount, items[0].className], ['assess-1', 'check', 1, 'Grade 5-Z']);
    assert.equal(items.length, 3);
    assert.equal(queries.checks.school, 'school-1');
    assert.equal(queries.checks.academicYear, '2026-2027');
    assert.deepEqual(queries.checks.$or, [{ class: 'class-z', subject: 'english' }]);
});
