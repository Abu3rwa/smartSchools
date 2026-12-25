import test from 'node:test';
import assert from 'node:assert/strict';
import Class from '../models/Class.js';
import GameAssignment from '../models/GameAssignment.js';
import GameAttempt from '../models/GameAttempt.js';
import GamePack from '../models/GamePack.js';
import GameProfile from '../models/GameProfile.js';
import GameSchoolSetting from '../models/GameSchoolSetting.js';
import GameSession from '../models/GameSession.js';
import GameSkill from '../models/GameSkill.js';
import GameSkillProgress from '../models/GameSkillProgress.js';
import SchoolCalendarConfig from '../models/SchoolCalendarConfig.js';
import Student from '../models/Student.js';
import { getHome, startSession } from '../controllers/languageGameStudentController.js';
import { gradesFromText, packFitsGrades, packNeedsGrade } from '../services/skillpath/gradeAccess.js';
import { call, createMemoryDb, id } from './helpers/memoryDb.js';

const db = createMemoryDb([
    Class, GameAssignment, GameAttempt, GamePack, GameProfile, GameSchoolSetting, GameSession, GameSkill, GameSkillProgress,
    SchoolCalendarConfig, Student
]);
const school = id();
const user = { _id: id(), role: 'student' };
const gradeFive = id();
const gradeThree = id();
const skill = id();

const pack = (title, gradeLevels, extra = {}) => {
    const items = [{
        externalId: 'q1', type: 'multiple_choice', prompt: `${title} question?`,
        options: [{ id: '1', text: 'yes' }, { id: '2', text: 'no' }], correctOptionId: '1', skillId: skill
    }];
    return {
        school, owner: id(), key: title.toLowerCase().replace(/\W+/g, '-'), title, gradeLevels,
        visibility: 'school', status: 'published', items,
        publishedRevision: { version: 1, publishedAt: new Date(), publishedBy: id(), items, skills: [] },
        ...extra
    };
};
const setUp = async () => {
    db.clear();
    db.seedRaw(Student, { _id: id(), user: user._id, school, firstName: 'Test', lastName: 'Student', currentClass: gradeFive, enrolledClasses: [gradeThree, gradeFive] });
    db.seedRaw(Class, { _id: gradeFive, school, name: 'Five', grade: 5, isActive: true }, { _id: gradeThree, school, name: 'Three', grade: 3, isActive: true });
};
const student = (body = {}) => ({ user, schoolId: school, body });

test('grades are read from the ways teachers have typed them', () => {
    assert.deepEqual(gradesFromText('5'), [5]);
    assert.deepEqual(gradesFromText('Grade 5'), [5]);
    assert.deepEqual(gradesFromText('5-R'), [5]);
    assert.deepEqual(gradesFromText('الصف ٥'), [5]);
    assert.deepEqual(gradesFromText('3-5'), [3, 4, 5]);
    assert.deepEqual(gradesFromText('Grades 3 to 5'), [3, 4, 5]);
    assert.deepEqual(gradesFromText('KG'), []);
    assert.equal(packNeedsGrade({ gradeLevels: ['  '] }), true);
    assert.equal(packFitsGrades({ gradeLevels: [] }, [5]), false);
});

test('a Grade 5 student is offered only Grade 5 packs', async () => {
    await setUp();
    await db.seed(GamePack, pack('Third', ['3']), pack('Fifth', ['Grade 5']), pack('No grade', []));
    const res = await call(getHome, student());
    assert.deepEqual(res.body.data.practicePacks.map((row) => row.title), ['Fifth']);
});

test('many newer packs of other grades do not push the student’s own pack off the list', async () => {
    await setUp();
    await db.seed(GamePack, pack('Fifth', ['5']));
    for (let index = 0; index < 25; index += 1) await db.seed(GamePack, pack(`Third ${index}`, ['3']));
    const res = await call(getHome, student());
    assert.deepEqual(res.body.data.practicePacks.map((row) => row.title), ['Fifth']);
});

test('a Grade 5 student cannot start a Grade 3 pack or a pack with no grade by its id', async () => {
    await setUp();
    const [third, none, fifth] = await db.seed(GamePack, pack('Third', ['3']), pack('No grade', []), pack('Fifth', ['5']));
    assert.equal((await call(startSession, student({ packId: String(third._id) }))).statusCode, 404);
    assert.equal((await call(startSession, student({ packId: String(none._id) }))).statusCode, 404);
    assert.equal((await call(startSession, student({ packId: String(fifth._id) }))).statusCode, 201);
    assert.equal(db.rows(GameSession).length, 1);
});

test('work a teacher assigned still opens, whatever grade its pack has', async () => {
    await setUp();
    const third = await db.seed(GamePack, pack('Third', ['3']));
    const me = db.rows(Student)[0];
    db.seedRaw(GameAssignment, {
        _id: id(), school, pack: third._id, packRevisionVersion: 1, items: third.items, mode: 'practice', status: 'open',
        studentIds: [me._id], classIds: [gradeFive], settings: { attemptsAllowed: 1, showAnswersAfter: true, itemCount: 1 }
    });
    const assignment = db.rows(GameAssignment)[0];
    const home = await call(getHome, student());
    assert.equal(home.body.data.assignments.length, 1);
    assert.equal((await call(startSession, student({ assignmentId: String(assignment._id) }))).statusCode, 201);
});

test('when the school opens other grades, a pack with no grade still stays hidden', async () => {
    await setUp();
    db.seedRaw(GameSchoolSetting, { _id: id(), school, ownGradeOnly: false });
    const [third, none] = await db.seed(GamePack, pack('Third', ['3']), pack('No grade', []));
    const res = await call(getHome, student());
    assert.deepEqual(res.body.data.practicePacks.map((row) => row.title), ['Third']);
    assert.equal((await call(startSession, student({ packId: String(third._id) }))).statusCode, 201);
    assert.equal((await call(startSession, student({ packId: String(none._id) }))).statusCode, 404);
});
