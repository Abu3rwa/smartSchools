import assert from 'node:assert/strict';
import test from 'node:test';
import {
    canEditGoal, canWriteGoal, canWriteKind, classLabel, defaultVisibility, dueState, endOfDay, groupOfGoal,
    missingPart, newAddress, newKey, openTab, recordAddress, recordTheme, sortTraits, startingNotes, tabsFor, taskChanges, taskState, workFromKey, workKey,
    timeline
} from './growthRules.js';

const homeroom = { id: 'z', level: 'full', subjects: [] };
const subject = { id: 'q', level: 'subject', subjects: [{ id: 'eng' }] };
const teacher = { canWritePlp: true, behaviorEnabled: true };

test('old addresses open the right tab', () => {
    assert.equal(newAddress('logger'), '/portal/student-growth?tab=write');
    assert.equal(newAddress('behavior'), '/portal/student-growth?tab=follow-up');
    assert.equal(newAddress('plp', '?tab=awards'), '/portal/student-growth?tab=awards');
    assert.equal(newAddress('plp', '?tab=config'), '/portal/student-growth?tab=settings&part=traits');
    assert.equal(newAddress('plp', '?tab=assignments'), '/portal/student-growth?tab=settings&part=supervisors');
    assert.equal(newAddress('plp', '?tab=supervisor'), '/portal/student-growth?tab=students&view=teachers');
    assert.equal(newAddress('plp', ''), '/portal/student-growth?tab=students');
    assert.equal(newAddress('plp', '?tab=unknown'), '/portal/student-growth?tab=students');
});

test('only admins see Settings and a reader does not see Write', () => {
    assert.ok(!tabsFor(teacher).includes('settings'));
    assert.ok(tabsFor({ ...teacher, isAdmin: true }).includes('settings'));
    assert.equal(openTab(teacher, 'settings'), 'write');
    assert.equal(openTab({ canWritePlp: false }, 'write'), 'follow-up');
});

test('a problem can be written any time, other notes only in the homeroom or the lesson now', () => {
    const can = (extra) => canWriteKind({ scope: teacher, classroom: subject, kind: 'positive', ...extra });
    assert.equal(can({ kind: 'problem' }), true);
    assert.equal(can({}), false);
    assert.equal(can({ openLessons: [{ _id: 'q', canCapture: true }] }), true);
    assert.equal(can({ openLessons: [{ _id: 'q', canCapture: false }] }), false);
    assert.equal(can({ classroom: homeroom }), true);
    assert.equal(can({ kind: 'problem', scope: { ...teacher, behaviorEnabled: false } }), false);
    assert.equal(can({ classroom: homeroom, scope: { canWritePlp: false, behaviorEnabled: true } }), false);
});

test('only a positive note goes to the family by itself', () => {
    assert.deepEqual(['positive', 'observation', 'reflection', 'problem'].map(defaultVisibility), ['family', 'staff', 'staff', 'staff']);
});

test('the page says what is missing before it saves', () => {
    const problem = { category: 'other', severity: 'minor' };
    assert.equal(missingPart({ text: ' ', studentIds: ['a'], kind: 'positive', problem }), 'text');
    assert.equal(missingPart({ text: 'x', studentIds: [], kind: 'positive', problem }), 'student');
    assert.equal(missingPart({ text: '', studentIds: ['a'], kind: 'problem', problem }), null);
    assert.equal(missingPart({ text: '', studentIds: ['a'], kind: 'problem', problem: { ...problem, severity: 'serious' } }), 'text');
    assert.equal(missingPart({ text: 'x', studentIds: ['a'], kind: 'problem', problem: { ...problem, category: '' } }), 'category');
});

test('something due today is not late', () => {
    const now = new Date(2026, 11, 31, 9);
    assert.equal(dueState(endOfDay('2026-12-31'), now), 'today');
    assert.equal(dueState(new Date(2026, 11, 30), now), 'late');
    assert.equal(dueState(new Date(2027, 0, 1), now), 'later');
    assert.equal(dueState(null, now), null);
});

test('a subject teacher edits only academic goals of their own subject', () => {
    const goal = { recordStatus: 'in_progress', kind: 'academic', subject: { id: 'eng' } };
    assert.equal(canEditGoal(teacher, subject, goal), true);
    assert.equal(canEditGoal(teacher, subject, { ...goal, subject: { id: 'math' } }), false);
    assert.equal(canEditGoal(teacher, subject, { ...goal, kind: 'character' }), false);
    assert.equal(canEditGoal(teacher, homeroom, { ...goal, kind: 'character' }), true);
    assert.equal(canEditGoal(teacher, homeroom, { ...goal, recordStatus: 'locked' }), false);
    assert.equal(canEditGoal({ canWritePlp: false }, homeroom, goal), false);
});

test('task words', () => {
    assert.deepEqual(
        [{ done: true }, { status: 'submitted_by_student', late: true }, { status: 'needs_revision' }, { status: 'assigned', late: true }, { status: 'assigned' }].map(taskState),
        ['done', 'sent', 'again', 'late', 'todo']
    );
});

test('the timeline mixes notes and finished tasks, and the family view shows only what the family can read', () => {
    const notes = [
        { id: 'note:1', noteId: '1', kind: 'positive', at: '2026-12-01' },
        { id: 'note:2', noteId: '2', kind: 'problem', at: '2026-12-03' },
        { id: 'behavior:3', noteId: null, kind: 'problem', at: '2026-11-01' }
    ];
    const goals = [{ tasks: [{ id: 't', done: true, updatedAt: '2026-12-02' }, { id: 'u', done: false }] }];
    const ids = (filter) => timeline(notes, goals, filter, ['1']).map((row) => row.id);
    assert.deepEqual(ids('all'), ['note:2', 'task:t', 'note:1', 'behavior:3']);
    assert.deepEqual(ids('problem'), ['note:2', 'behavior:3']);
    assert.deepEqual(ids('family'), ['note:1']);
});

test('this month\'s trait comes first and a trait with any month still shows', () => {
    const traits = [{ name: 'Any', month: null }, { name: 'Sep', month: 9 }, { name: 'Dec', month: 12 }, { name: 'Jan', month: 1 }];
    assert.deepEqual(sortTraits(traits, new Date(2026, 11, 5)).map((row) => row.name), ['Dec', 'Sep', 'Jan', 'Any']);
});

test('class names and save keys', () => {
    assert.equal(classLabel({ name: 'Grade 5', section: 'Z' }), 'Grade 5 Z');
    assert.equal(classLabel({ name: '5-Z', section: 'Z' }), '5-Z');
    assert.match(newKey(), /^[a-zA-Z0-9_-]{16,80}$/);
});

test('an old record address opens the student, the goal and the task', () => {
    const place = { studentId: 's', classId: 'c', recordId: 'r', goalId: 'g', isThisYear: true };
    assert.equal(recordAddress(place), '/portal/student-growth?tab=students&student=s&class=c&view=goals&goal=g');
    assert.equal(recordAddress(place, 't'), '/portal/student-growth?tab=students&student=s&class=c&view=goals&goal=g&task=t');
    assert.equal(recordAddress({ ...place, goalId: '' }, 't'), '/portal/student-growth?tab=students&student=s&class=c&view=goals');
    assert.equal(recordAddress({ ...place, isThisYear: false }), '/portal/student-growth?tab=students&student=s&class=c&view=record&record=r');
});

test('the old record list opens the students, and keeps the teacher a supervisor chose', () => {
    assert.equal(newAddress('records'), '/portal/student-growth?tab=students');
    assert.equal(newAddress('records', '?teacherId=abc&x=1'), '/portal/student-growth?tab=students&teacherId=abc');
});

test('words and tasks of a goal stay open until its round is locked; a review needs an open round', () => {
    const scope = { canWritePlp: true };
    const home = { level: 'full', subjects: [] };
    const can = (rule) => ['in_progress', 'submitted', 'locked'].map((recordStatus) => rule(scope, home, { recordStatus, kind: 'character' }));
    assert.deepEqual(can(canWriteGoal), [true, true, false]);
    assert.deepEqual(can(canEditGoal), [true, false, false]);
    const subject = { level: 'subject', subjects: [{ id: 'eng' }] };
    const academic = (id) => ({ recordStatus: 'in_progress', kind: 'academic', subject: { id } });
    assert.equal(canWriteGoal(scope, subject, academic('eng')), true);
    assert.equal(canWriteGoal(scope, subject, academic('math')), false);
    assert.equal(canWriteGoal(scope, subject, { recordStatus: 'in_progress', kind: 'character' }), false);
    assert.equal(canWriteGoal({ canWritePlp: false }, home, academic('eng')), false);
});

test('every goal status has its own list', () => {
    assert.deepEqual(['active', 'completed', 'carried_forward', 'archived'].map((status) => groupOfGoal({ status })), ['now', 'met', 'later', 'away']);
});

test('a checked task goes through the review, and only what changed is saved', () => {
    const task = { title: 'Read', instructions: '', dueAt: null, feedback: 'Good', followUp: '', status: 'submitted_by_student' };
    const form = { title: 'Read', instructions: '', due: '', feedback: 'Good', followUp: '', status: 'submitted_by_student' };
    assert.deepEqual(taskChanges(task, form), { update: null, review: null });
    assert.deepEqual(taskChanges(task, { ...form, feedback: 'Great', status: 'completed' }), { update: null, review: { status: 'completed', teacherFeedback: 'Great' } });
    assert.deepEqual(taskChanges(task, { ...form, title: 'Read more ', feedback: 'Great' }), { update: { title: 'Read more', teacherFeedback: 'Great' }, review: null });
    assert.deepEqual(taskChanges(task, { ...form, status: 'in_progress' }), { update: { status: 'in_progress' }, review: null });
});

test('a new record takes the theme of its trait, then of its round', () => {
    const traits = [{ _id: 'a', themeCode: 'hope' }, { _id: 'b', themeCode: 'wisdom' }];
    assert.equal(recordTheme({ traitId: 'a', round: { spotlightTraits: ['b'] }, traits }), 'hope');
    assert.equal(recordTheme({ traitId: '', round: { spotlightTraits: [{ _id: 'b' }] }, traits }), 'wisdom');
    assert.equal(recordTheme({ traitId: '', round: null, traits }), 'confidence');
});

test('the PDF starts with the newest notes that fit and name no classmate', () => {
    const note = (id, extra = {}) => ({ id, isTooLong: false, names: [], ...extra });
    const notes = [note('1', { names: ['Hala'] }), note('2'), note('3', { isTooLong: true }), note('4'), note('5'), note('6')];
    assert.deepEqual(startingNotes(notes, 3), ['2', '4', '5']);
});

test('the linked work of a task is saved only when it changes', () => {
    const task = { title: 'Read', instructions: '', dueAt: null, feedback: '', followUp: '', status: 'assigned', work: { kind: 'reading', id: 'r1' } };
    const form = { title: 'Read', instructions: '', due: '', feedback: '', followUp: '', status: 'assigned', work: workKey(task.work) };
    assert.deepEqual(taskChanges(task, form), { update: null, review: null });
    assert.deepEqual(taskChanges(task, { ...form, work: 'spelling:s1' }).update, { linkedWork: { kind: 'spelling', targetId: 's1' } });
    assert.deepEqual(taskChanges(task, { ...form, work: '' }).update, { linkedWork: null });
    assert.equal(workFromKey(''), null);
});
