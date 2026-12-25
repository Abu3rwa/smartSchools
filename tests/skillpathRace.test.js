import test from 'node:test';
import assert from 'node:assert/strict';
import Class from '../models/Class.js';
import GameAttempt from '../models/GameAttempt.js';
import GameClassSetting from '../models/GameClassSetting.js';
import GamePack from '../models/GamePack.js';
import GameProfile from '../models/GameProfile.js';
import GameRewardEvent from '../models/GameRewardEvent.js';
import GameTeacherReward from '../models/GameTeacherReward.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import PracticeSession from '../models/PracticeSession.js';
import ReteachCycle from '../models/ReteachCycle.js';
import School from '../models/School.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import Student from '../models/Student.js';
import Subscription from '../models/Subscription.js';
import { invalidateSchoolFeatureContext } from '../middleware/featureGate.js';
import { getLeaderboard, getMyRace } from '../controllers/languageGameLeaderboardController.js';
import { getToday } from '../controllers/languageGameStudentController.js';
import { nextStep, POINT_RULES, shortClassName } from '../services/skillpath/raceService.js';
import { dateKeyFor } from '../services/languageGameScoring.js';
import { CLASS_GOAL_PER_STUDENT } from '../services/skillpath/rules.js';
import { DEFAULT_SCHOOL_TIMEZONE } from '../utils/schoolTimezone.js';
import { call, id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

// Class 5-Z here is made up: students are "Kid1 Aname" and so on.
const school = createSkillpathSchool([GameTeacherReward, PracticeAttempt, PracticeSession, ReteachCycle, StandardQuestionPool]);
const { db, ids } = school;
test.after(() => db.restore());

const openGate = (t, plan = 'professional') => {
    const query = (value) => ({ select: () => query(value), sort: () => query(value), lean: async () => value, then: (yes, no) => Promise.resolve(value).then(yes, no) });
    invalidateSchoolFeatureContext(String(ids.school));
    t.mock.method(School, 'findById', () => query({ subscription: { plan }, settings: { features: {} } }));
    t.mock.method(Subscription, 'findOne', () => query(null));
    t.mock.method(Subscription, 'getPlanConfig', async () => ({ features: {}, limits: {} }));
};

let kids = [];
/** One student for each number of points; `me` signs in as one of them. */
const classWith = (t, points, { createdAt = new Date('2026-09-01T00:00:00Z') } = {}) => {
    school.reset();
    openGate(t);
    db.rows(Student).splice(0);
    Object.assign(db.rows(Class)[0], { name: 'Grade 5-Z', section: 'Z', createdAt });
    kids = points.map((amount, index) => ({ _id: id(), user: id(), amount, index }));
    db.seedRaw(Student, ...kids.map((kid) => ({
        _id: kid._id, user: kid.user, school: ids.school, firstName: `Kid${kid.index + 1}`, lastName: `${String.fromCharCode(65 + kid.index)}name`,
        status: 'active', currentClass: ids.five, enrolledClasses: [ids.five]
    })));
    kids.filter((kid) => kid.amount > 0).forEach((kid) => give(kid, kid.amount));
};
const give = (kid, amount, { subject = ids.ela, attempts = 1, correct = 1, classes = [ids.five], createdAt = new Date() } = {}) => db.seedRaw(GameRewardEvent, {
    _id: id(), school: ids.school, student: kid._id, source: 'practice', ruleKey: 'game-answer', amount, subject, classes, attempts, correct,
    uniqueKey: `practice:${id()}`, createdAt
});
const as = (kid, extra = {}) => ({ user: { _id: kid.user, role: 'student', roles: ['student'] }, schoolId: ids.school, school: {}, ...extra });
const race = async (kid, extra) => {
    const res = await call(getMyRace, as(kid, extra));
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    return res.body.data;
};
const shown = (data) => data.rows.map((row) => `${row.skipped ? '… ' : ''}${row.place ?? '-'} ${row.name}${row.me ? ' (you)' : ''} ${row.points}`);
const addQuestions = () => db.seedRaw(GamePack, {
    _id: id(), school: ids.school, owner: ids.teacherUser, key: 'demo-race', subject: ids.ela, classIds: [ids.five], gradeLevels: ['5'],
    origin: 'publish', status: 'published', createdAt: new Date(),
    publishedRevision: { version: 1, items: [{ externalId: 'q1', type: 'true_false', prompt: 'A dog is an animal.', correctAnswer: 'true', standardId: ids.nouns }] }
});

const TWELVE = [230, 190, 160, 140, 120, 110, 100, 90, 80, 70, 50, 40, 30];

test('4th place: the top three, me, and the student just behind', async (t) => {
    classWith(t, TWELVE);
    const data = await race(kids[3]);
    assert.equal(data.className, '5-Z');
    assert.equal(data.place, 4);
    assert.deepEqual(shown(data), ['1 Kid1 A. 230', '2 Kid2 B. 190', '3 Kid3 C. 160', '4 Kid4 D. (you) 140', '5 Kid5 E. 120']);
    assert.deepEqual(data.next, { kind: 'gap', points: 20, place: 3 });
});

test('1st place: how far in front, and no repeated rows', async (t) => {
    classWith(t, TWELVE);
    const data = await race(kids[0]);
    assert.equal(data.place, 1);
    assert.deepEqual(shown(data), ['1 Kid1 A. (you) 230', '2 Kid2 B. 190', '3 Kid3 C. 160']);
    assert.deepEqual(data.next, { kind: 'front', points: 40 });
});

test('12th place: the skipped places are marked once', async (t) => {
    classWith(t, TWELVE);
    const data = await race(kids[11]);
    assert.deepEqual(shown(data), ['1 Kid1 A. 230', '2 Kid2 B. 190', '3 Kid3 C. 160', '… 11 Kid11 K. 50', '12 Kid12 L. (you) 40', '13 Kid13 M. 30']);
    assert.deepEqual(data.next, { kind: 'gap', points: 10, place: 11 });
});

test('5th place touches the top three, so nothing is skipped', async (t) => {
    classWith(t, TWELVE);
    assert.deepEqual((await race(kids[4])).rows.map((row) => row.skipped), [false, false, false, false, false, false]);
});

test('0 points: no place, my boat waits, and classmates without points stay out', async (t) => {
    classWith(t, [40, 0, 0]);
    const data = await race(kids[1]);
    assert.equal(data.place, null);
    assert.deepEqual(shown(data), ['1 Kid1 A. 40', '- Kid2 B. (you) 0']);
    assert.deepEqual(data.next, { kind: 'start' });
    assert.deepEqual(data.points, { total: 0, subjects: [], rightPercent: null, weeksInARow: 0 });
    assert.equal(JSON.stringify(data).includes('Kid3'), false);

    classWith(t, [50, 40, 30, 20, 0]);
    assert.deepEqual(shown(await race(kids[4])).slice(2), ['3 Kid3 C. 30', '… - Kid5 E. (you) 0']);
});

test('only one student in the class', async (t) => {
    classWith(t, [30]);
    const data = await race(kids[0]);
    assert.deepEqual(shown(data), ['1 Kid1 A. (you) 30']);
    assert.deepEqual(data.next, { kind: 'alone' });
    classWith(t, [0]);
    assert.deepEqual(shown(await race(kids[0])), ['- Kid1 A. (you) 0']);
});

test('a tie: one more right answer can move me up, and 1st place is told too', async (t) => {
    classWith(t, [50, 50]);
    const [first, second] = await Promise.all([race(kids[0]), race(kids[1])]);
    assert.deepEqual([first.place, first.next], [1, { kind: 'frontTie' }]);
    assert.deepEqual([second.place, second.next], [2, { kind: 'tie' }]);
});

test('the place is the same as on the teachers’ board, ties included', async (t) => {
    classWith(t, []);
    kids = [0, 1, 2].map((index) => ({ _id: id(), user: id(), index }));
    db.seedRaw(Student, ...kids.map((kid) => ({ _id: kid._id, user: kid.user, school: ids.school, firstName: `Kid${kid.index + 1}`, lastName: 'Same', status: 'active', currentClass: ids.five })));
    give(kids[0], 100, { attempts: 30, correct: 20 });
    give(kids[1], 100, { attempts: 30, correct: 29 });
    give(kids[2], 100, { attempts: 2, correct: 2 });
    const board = await call(getLeaderboard, school.admin({ query: { scope: 'class', classId: String(ids.five) } }));
    assert.deepEqual(board.body.data.rows.map((row) => row.displayName), ['Kid2 Same', 'Kid1 Same', 'Kid3 Same']);
    for (const [index, place] of [[1, 1], [0, 2], [2, 3]]) assert.equal((await race(kids[index])).place, place);
});

test('my points: this week only, by subject, with right answers and weeks in a row', async (t) => {
    classWith(t, [0, 20]);
    give(kids[0], 40, { attempts: 5, correct: 4 });
    give(kids[0], 60, { subject: ids.science, attempts: 5, correct: 5 });
    give(kids[0], 10, { subject: null, attempts: 1, correct: 1 });
    give(kids[0], 500, { createdAt: new Date(Date.now() - 8 * 86400000) });
    db.seedRaw(GameProfile, { _id: id(), school: ids.school, student: kids[0]._id, streakWeeks: 3, weeklyGoalDays: 3, practiceDays: [dateKeyFor(new Date(), DEFAULT_SCHOOL_TIMEZONE)] });
    const data = await race(kids[0]);
    assert.deepEqual(data.points, {
        total: 110,
        subjects: [
            { name: 'Science', nameAr: 'العلوم', points: 60 },
            { name: 'English', nameAr: 'الإنجليزية', points: 40 },
            { name: '', nameAr: '', points: 10 }
        ],
        rightPercent: 91,
        weeksInARow: 3
    });
});

test('practice days and the class goal are the ones on the SkillPath page', async (t) => {
    classWith(t, [20, 0]);
    addQuestions();
    db.seedRaw(GameProfile, { _id: id(), school: ids.school, student: kids[0]._id, streakWeeks: 1, weeklyGoalDays: 3, practiceDays: [dateKeyFor(new Date(), DEFAULT_SCHOOL_TIMEZONE)] });
    db.seedRaw(GameAttempt, { _id: id(), school: ids.school, student: kids[1]._id, session: id(), itemId: 'q1', answeredAt: new Date(), correct: true });
    const data = await race(kids[0]);
    const today = (await call(getToday, as(kids[0]))).body.data;
    assert.deepEqual(data.classGoal, today.classGoal);
    assert.deepEqual(data.classGoal, { answered: 1, goal: 2 * CLASS_GOAL_PER_STUDENT });
    assert.equal(data.week.days, today.week.days);
    assert.equal(data.week.goal, 3);
    assert.equal(data.canPractice, today.subjects.length > 0);
});

test('no questions to practice and no teacher reward', async (t) => {
    classWith(t, [20]);
    const data = await race(kids[0]);
    assert.equal(data.canPractice, false);
    assert.equal(data.reward, null);
    addQuestions();
    assert.equal((await race(kids[0])).canPractice, true);
});

test('the newest reward comes with the day it was given', async (t) => {
    classWith(t, [20, 10]);
    const reward = (kid, note, createdAt) => ({ _id: id(), school: ids.school, class: ids.five, student: kid._id, issuedBy: ids.teacherUser, note, periodType: 'week', createdAt });
    db.seedRaw(GameTeacherReward,
        reward(kids[0], 'Newer note', new Date('2026-11-20T08:00:00Z')),
        reward(kids[0], 'Older note', new Date('2026-10-01T08:00:00Z')),
        reward(kids[1], 'For someone else', new Date('2026-12-01T08:00:00Z')));
    assert.deepEqual((await race(kids[0])).reward, { note: 'Newer note', givenAt: '2026-11-20T08:00:00.000Z' });
});

test('the class comes from the login, whatever the browser sends', async (t) => {
    classWith(t, [20, 10]);
    const other = { _id: id(), user: id() };
    db.seedRaw(Student, { _id: other._id, user: other.user, school: ids.school, firstName: 'Other', lastName: 'Class', status: 'active', currentClass: ids.three });
    give(other, 900, { classes: [ids.three] });
    const data = await race(kids[0], { query: { classId: String(ids.three), scope: 'school' }, body: { classId: String(ids.three) } });
    assert.equal(data.className, '5-Z');
    assert.equal(JSON.stringify(data).includes('Other'), false);
});

test('nothing but the shown rows leaves the server, on the new route and the old one', async (t) => {
    classWith(t, TWELVE);
    const old = (await call(getLeaderboard, as(kids[11], { query: { scope: 'class', classId: String(ids.five), limit: '100' } }))).body;
    const fresh = await race(kids[11]);
    assert.deepEqual(old.data.rows.map((row) => row.rank), [1, 2, 3, 11, 12, 13]);
    for (const text of [JSON.stringify(old), JSON.stringify(fresh)]) {
        for (const kid of kids) {
            assert.equal(text.includes(`${String.fromCharCode(65 + kid.index)}name`), false, 'no full last name');
            if (kid !== kids[11]) assert.equal(text.includes(String(kid._id)), false, 'no classmate id');
        }
        for (const hidden of ['Kid4 ', 'Kid5 ', 'Kid10 ']) assert.equal(text.includes(hidden), false);
    }
    assert.equal(JSON.stringify(fresh).includes(String(kids[11]._id)), false);
    const all = (await call(getLeaderboard, as(kids[11], { query: { scope: 'school' } }))).body.data;
    assert.equal(all.rows.length, 6);
});

test('no class, a board that is off, and a plan without it are answers, not errors', async (t) => {
    classWith(t, [20]);
    Object.assign(db.rows(Student)[0], { currentClass: null, enrolledClasses: [] });
    assert.deepEqual(await race(kids[0]), { available: false, reason: 'no_class' });

    classWith(t, [20]);
    db.seedRaw(GameClassSetting, { _id: id(), school: ids.school, class: ids.five, leaderboardEnabled: false });
    assert.deepEqual(await race(kids[0]), { available: false, reason: 'class_disabled', className: '5-Z' });

    openGate(t, 'starter');
    assert.deepEqual(await race(kids[0]), { available: false, reason: 'feature_locked' });
});

test('last week’s top three are settled once, and a failure there never breaks the page', async (t) => {
    classWith(t, [20]);
    give(kids[0], 50, { createdAt: new Date(Date.now() - 7 * 86400000) });
    // A class no other test has settled this week.
    const fresh = id();
    db.rows(Class)[0]._id = fresh;
    db.rows(Student)[0].currentClass = fresh;
    db.rows(GameRewardEvent).forEach((row) => { row.classes = [fresh]; });
    const create = GameRewardEvent.create;
    GameRewardEvent.create = async () => { throw new Error('database is busy'); };
    assert.equal((await race(kids[0])).place, 1);
    GameRewardEvent.create = create;
    await race(kids[0]);
    await race(kids[0]);
    assert.equal(db.rows(GameRewardEvent).filter((row) => row.source === 'leaderboard').length, 1);
});

test('the rules on the page are the ones that score', () => {
    assert.deepEqual(POINT_RULES, { firstTime: 10, again: 5, notRight: 2, dailyLimit: 200, tieAnswers: 20 });
});

test('a class name never says its section twice', () => {
    assert.equal(shortClassName({ name: 'Grade 5-Z', section: 'Z' }), '5-Z');
    assert.equal(shortClassName({ name: 'Grade 5', section: 'A' }), '5-A');
    assert.equal(shortClassName({ name: '5R', section: 'R' }), '5R');
    assert.equal(shortClassName({ name: 'Grade 5' }), '5');
});

test('someone outside the ranking simply starts', () => {
    assert.deepEqual(nextStep([], 'nobody'), { kind: 'start' });
});
