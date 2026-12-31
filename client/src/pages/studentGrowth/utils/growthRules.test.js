import assert from 'node:assert/strict';
import test from 'node:test';
import {
    canEditGoal, canWriteKind, classLabel, defaultVisibility, dueState, endOfDay, missingPart, newAddress,
    newKey, openTab, sortTraits, tabsFor, taskState, timeline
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
