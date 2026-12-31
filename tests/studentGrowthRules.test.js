import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BEHAVIOR_PLACES } from '../constants/behaviorPlaces.js';
import { normalizePlaces } from '../services/behavior/placesService.js';
import { createPlpAccessService } from '../services/plpAccessService.js';
import { isFamilyNote, noteAddsPoints, noteVisibility } from '../services/plpNoteRules.js';
import { addsPoint } from '../services/plpNoteScoreService.js';
import { cellStatus, goalWork, taskDto } from '../services/studentGrowth/goalService.js';
import { findPatterns, nextStepOf } from '../services/studentGrowth/overviewService.js';
import { canSeeGoal } from '../services/studentGrowth/scopeService.js';
import { noteBodySchema } from '../validators/studentGrowthValidators.js';

test('a problem adds no points; other notes still do', () => {
    assert.equal(noteAddsPoints('incident'), false);
    for (const type of ['positive_example', 'observation', 'reflection']) assert.equal(noteAddsPoints(type), true);
});

test('taking away an old note takes back exactly what it added', () => {
    assert.equal(addsPoint({ traitId: 't', type: 'incident' }), true, 'an old incident did add its point');
    assert.equal(addsPoint({ traitId: 't', type: 'incident', countedInScore: false }), false);
    assert.equal(addsPoint({ type: 'observation' }), false);
});

test('a problem is never for the family, whatever was asked', () => {
    assert.equal(noteVisibility({ type: 'incident', requested: 'family' }), 'staff');
    assert.equal(noteVisibility({ type: 'positive_example' }), 'family');
    assert.equal(noteVisibility({ type: 'positive_example', requested: 'staff' }), 'staff');
    assert.equal(noteVisibility({ type: 'observation' }), 'staff');
    assert.equal(noteVisibility({ type: 'observation', requested: 'family' }), 'family');
    assert.equal(isFamilyNote({ type: 'observation', visibility: 'staff' }), false);
    assert.equal(isFamilyNote({ type: 'observation' }), true, 'old notes keep their old rule');
});

test('places can be added, renamed and hidden, but not doubled or dropped', () => {
    const current = DEFAULT_BEHAVIOR_PLACES.map((row) => ({ ...row, isActive: true }));
    const added = normalizePlaces([...current, { en: ' Prayer  room ', ar: 'المصلى' }], current, () => 'new');
    assert.deepEqual(added.at(-1), { key: 'new', en: 'Prayer room', ar: 'المصلى', isActive: true });
    assert.throws(() => normalizePlaces([...current, { en: 'classroom', ar: 'x' }], current), { code: 'PLACE_DUPLICATE' });
    assert.throws(() => normalizePlaces([...current, { en: 'Lab', ar: '' }], current), { code: 'PLACE_NAME_MISSING' });
    assert.throws(() => normalizePlaces(current.slice(1), current), { code: 'PLACE_REMOVED' });
    assert.throws(() => normalizePlaces(current.map((row) => ({ ...row, isActive: false })), current), { code: 'PLACES_EMPTY' });
});

const access = (homeroom) => {
    const one = (value) => ({ select() { return this; }, lean: async () => value });
    return createPlpAccessService({
        TeacherModel: { findOne: () => one({ _id: 'teacher' }) },
        SubjectModel: { find: () => one([{ _id: 'hr', name: 'Homeroom' }]) },
        ClassModel: { find: () => one(homeroom.map((_id) => ({ _id }))) },
        SupervisorAssignmentModel: { findOne: () => one({ _id: 'assignment' }) },
        StudentModel: { findOne: () => one(null) },
        canTeach: async (_teacher, classId, subjectId) => classId === 'class-2' && subjectId === 'english'
    });
};

test('a subject teacher writes only academic goals of their own subject', async () => {
    const { assertGoalWriteAccess } = access(['class-1']);
    const teacher = { _id: 'u', school: 's', role: 'teacher' };
    const record = (id) => ({ class: id, academicYear: '2026-2027' });
    await assertGoalWriteAccess(teacher, record('class-1'), { goalType: 'character' });
    await assertGoalWriteAccess(teacher, record('class-2'), { goalType: 'academic', linkedSubjectId: 'english' });
    const denied = { statusCode: 403 };
    await assert.rejects(assertGoalWriteAccess(teacher, record('class-2'), { goalType: 'academic', linkedSubjectId: 'math' }), denied);
    await assert.rejects(assertGoalWriteAccess(teacher, record('class-2'), { goalType: 'academic' }), denied);
    await assert.rejects(assertGoalWriteAccess(teacher, record('class-2'), { goalType: 'character', linkedSubjectId: 'english' }), denied);
    await assert.rejects(assertGoalWriteAccess({ ...teacher, role: 'department_principal' }, record('class-2'), { goalType: 'academic', linkedSubjectId: 'english' }), denied);
});

test('a subject teacher sees only the academic goals of their subject', () => {
    const subject = { level: 'subject', subjects: [{ id: 'english' }] };
    assert.equal(canSeeGoal(subject, { goalType: 'academic', linkedSubjectId: 'english' }), true);
    assert.equal(canSeeGoal(subject, { goalType: 'academic', linkedSubjectId: 'math' }), false);
    assert.equal(canSeeGoal(subject, { goalType: 'character' }), false);
    assert.equal(canSeeGoal({ level: 'full', subjects: [] }, { goalType: 'character' }), true);
    assert.equal(canSeeGoal({ level: 'none', subjects: [] }, { goalType: 'character' }), false);
});

test('work shows tasks to read first, then late ones, then goals to check', () => {
    const now = new Date('2026-12-31T10:00:00Z');
    const task = (status, dueDate) => taskDto({ _id: status, title: status, status, dueDate }, now);
    const goal = {
        id: 'g', title: 'Goal', kind: 'academic', studentId: 's', classId: 'c', recordId: 'r', check: { due: true, at: '2026-12-30' },
        tasks: [task('assigned', '2026-12-28'), task('assigned', '2027-01-05'), task('completed', '2026-12-01'), task('submitted_by_student', '2026-12-01')]
    };
    assert.deepEqual(goalWork([goal]).map((row) => row.step), ['read', 'late', 'check']);
});

test('the next step is the most urgent one', () => {
    const full = { level: 'full' };
    assert.equal(nextStepOf({ classroom: full }).key, 'first_note');
    assert.equal(nextStepOf({ classroom: full, noteCount: 2 }).key, 'add_character');
    assert.equal(nextStepOf({ classroom: { level: 'subject' } }).key, 'add_academic');
    assert.equal(nextStepOf({ classroom: full, goals: [{ kind: 'character' }, { kind: 'academic' }] }).key, 'none');
    assert.equal(nextStepOf({ classroom: full, problems: [{}], work: [{ step: 'late' }] }).key, 'problem');
    // The oldest date is the one to act on.
    assert.equal(nextStepOf({ classroom: full, problems: [{ followUpDate: '2027-01-02' }, {}, { followUpDate: '2026-12-30' }] }).at, '2026-12-30');
});

test('a pattern needs three problems and names what they share', () => {
    const row = (student, place) => ({ student: { id: student, name: student }, classId: 'c', category: 'disruptive', place: { key: place, en: place, ar: place } });
    const [pattern, ...rest] = findPatterns([row('a', 'classroom'), row('a', 'classroom'), row('a', 'bus'), row('b', 'bus'), row('b', 'bus')]);
    assert.equal(rest.length, 0);
    assert.deepEqual([pattern.count, pattern.place.key, pattern.place.count], [3, 'classroom', 2]);
});

test('class work words follow the teacher\'s Current status view', () => {
    const policy = { developingPercent: 50 };
    assert.equal(cellStatus({ level: 'not_yet', latest: { percent: 40 } }, policy), 'not_yet');
    assert.equal(cellStatus({ level: 'not_yet', latest: { percent: 60 } }, policy), 'almost');
    assert.equal(cellStatus({ level: 'met' }, policy), 'met');
    assert.equal(cellStatus({ level: 'not_yet', teachingStatus: { status: 'exceeds' } }, policy), 'met');
    assert.equal(cellStatus({ level: 'none' }, policy), null);
});

test('a note needs words, a problem may have none', () => {
    const id = 'a'.repeat(24);
    const body = { classId: id, studentId: id, requestKey: 'k'.repeat(20), kind: 'observation' };
    assert.equal(noteBodySchema.safeParse(body).success, false);
    assert.equal(noteBodySchema.safeParse({ ...body, text: 'Reads well.' }).success, true);
    assert.equal(noteBodySchema.safeParse({ ...body, kind: 'problem' }).success, true);
});
