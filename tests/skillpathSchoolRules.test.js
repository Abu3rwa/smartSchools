import test from 'node:test';
import assert from 'node:assert/strict';
import Class from '../models/Class.js';
import GameAttempt from '../models/GameAttempt.js';
import GameClassSetting from '../models/GameClassSetting.js';
import GamePack from '../models/GamePack.js';
import School from '../models/School.js';
import { getSchoolOverview, patchSchoolRules } from '../controllers/skillpathSchoolController.js';
import { getSchoolAcademicExcellenceSettings, updateSchoolAcademicExcellenceSettings } from '../services/academicExcellenceSettingsService.js';
import { leaderboardIsOn } from '../services/skillpath/schoolRules.js';
import { call, id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

const school = createSkillpathSchool([School]);
const { db, ids, students } = school;
const setUp = (teachingStatus = {}) => {
    school.reset();
    db.seedRaw(School, {
        _id: ids.school, name: 'Demo School', code: 'DEMO', slug: 'demo', address: { street: 'x', city: 'x', country: 'x' }, contact: { phone: '000', email: 'demo@example.test', adminName: 'Demo', adminEmail: 'demo@example.test' },
        settings: { academicExcellence: { teachingStatus } }
    });
};
const overview = async () => (await call(getSchoolOverview, school.admin())).body.data;
const patch = (body) => call(patchSchoolRules, school.admin({ body }));
const items = (count, standardId) => Array.from({ length: count }, (_, index) => ({ externalId: `q${index}`, type: 'true_false', prompt: `Q${index}`, correctAnswer: 'true', standardId }));

test('each class shows who practised, how many standards have enough questions, and what to do next', async () => {
    setUp();
    let classes = (await overview()).classes;
    assert.deepEqual(classes.map((row) => [row.name, row.next]), [['3-Z', 'not_started'], ['5-Z', 'not_started']]);

    const list = [...items(10, ids.nouns), ...items(9, ids.verbs)];
    db.seedRaw(GamePack, { _id: id(), school: ids.school, origin: 'publish', status: 'published', classIds: [ids.five], subject: ids.ela, publishedRevision: { items: list } });
    db.seedRaw(GameAttempt,
        { _id: id(), school: ids.school, student: students[0]._id, standardId: ids.nouns, correct: true, answeredAt: new Date() },
        { _id: id(), school: ids.school, student: students[0]._id, standardId: ids.nouns, correct: true, answeredAt: new Date() },
        { _id: id(), school: ids.school, student: students[1]._id, standardId: ids.nouns, correct: true, answeredAt: new Date(Date.now() - 30 * 86400000) });
    classes = (await overview()).classes;
    const five = classes.find((row) => row.name === '5-Z');
    assert.deepEqual([five.students, five.practised, five.enough, five.standards, five.next], [3, 1, 1, 3, 'add_questions']);
});

test('the defaults: own grade on, class goal on, practice not counted', async () => {
    setUp();
    const { rules } = await overview();
    assert.deepEqual([rules.ownGradeOnly, rules.classGoal, rules.countInStatus.on, rules.countInStatus.weight, rules.countInStatus.available], [true, true, false, 0.5, false]);
});

test('the leaderboard stays where it was, starts off for new classes, and the school can decide', async () => {
    const before = { createdAt: new Date('2026-09-01') };
    const after = { createdAt: new Date('2027-01-10') };
    const auto = { leaderboard: null };
    assert.equal(leaderboardIsOn({ rules: auto, classDoc: before }), true);
    assert.equal(leaderboardIsOn({ rules: auto, classDoc: after }), false);
    assert.equal(leaderboardIsOn({ rules: auto, classDoc: before, classSetting: { leaderboardEnabled: false } }), false);
    assert.equal(leaderboardIsOn({ rules: auto, classDoc: after, classSetting: { leaderboardEnabled: true } }), true);
    assert.equal(leaderboardIsOn({ rules: { leaderboard: false }, classDoc: before, classSetting: { leaderboardEnabled: true } }), false);
    assert.equal(leaderboardIsOn({ rules: { leaderboard: true }, classDoc: after }), true);

    setUp();
    db.rows(Class).forEach((row, index) => { row.createdAt = index === 0 ? before.createdAt : after.createdAt; });
    let { rules } = await overview();
    assert.deepEqual([rules.leaderboardClasses, rules.leaderboardChosen], [['5-Z'], false]);
    ({ rules } = (await patch({ leaderboard: false })).body.data);
    assert.deepEqual([rules.leaderboard, rules.leaderboardChosen], [false, true]);
    db.seedRaw(GameClassSetting, { _id: id(), school: ids.school, class: ids.three, leaderboardEnabled: false });
    ({ rules } = (await patch({ leaderboard: true })).body.data);
    assert.deepEqual(rules.leaderboardClasses, ['5-Z']);
});

test('the weight is one saved value, shared with Academic Excellence', async () => {
    setUp({ useNewScoring: true });
    const res = await patch({ countInStatus: { on: true } });
    assert.deepEqual(res.body.data.rules.countInStatus, { available: true, on: true, weight: 0.5 });
    await patch({ countInStatus: { weight: 1.5 } });
    let settings = await getSchoolAcademicExcellenceSettings(ids.school);
    assert.equal(settings.teachingStatus.advanced.sourceWeights.skillpath, 1.5);
    await updateSchoolAcademicExcellenceSettings(ids.school, { teachingStatus: { advanced: { sourceWeights: { skillpath: 2 } } } }, { updatedBy: ids.adminUser });
    assert.equal((await overview()).rules.countInStatus.weight, 2);
    assert.equal((await patch({ countInStatus: { weight: 9 } })).statusCode, 400);
    await patch({ countInStatus: { on: false } });
    settings = await getSchoolAcademicExcellenceSettings(ids.school);
    assert.equal(settings.teachingStatus.basic.sources.skillpath, false);
    assert.equal(settings.teachingStatus.basic.sources.quiz, true);
});

test('without the new scoring, counting practice cannot be switched on', async () => {
    setUp();
    const res = await patch({ countInStatus: { on: true } });
    assert.deepEqual([res.statusCode, res.body.code], [409, 'NEW_SCORING_OFF']);
    assert.equal((await patch({ classGoal: 'yes' })).statusCode, 400);
});
