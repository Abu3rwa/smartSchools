import test from 'node:test';
import assert from 'node:assert/strict';
import GameAttempt from '../models/GameAttempt.js';
import GamePack from '../models/GamePack.js';
import GameProfile from '../models/GameProfile.js';
import GameRewardEvent from '../models/GameRewardEvent.js';
import GameSchoolSetting from '../models/GameSchoolSetting.js';
import GameSession from '../models/GameSession.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import PracticeSession from '../models/PracticeSession.js';
import ReteachCycle from '../models/ReteachCycle.js';
import Standard from '../models/Standard.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardQuestionPool from '../models/StandardQuestionPool.js';
import StandardTeacherCheck from '../models/StandardTeacherCheck.js';
import { answerSession, completeSession, getHome, getQuestions, getSession, getToday, startToday } from '../controllers/languageGameStudentController.js';
import { chooseDailyQuestions, describeChoice } from '../services/skillpath/dailySelection.js';
import { questionKeyOf } from '../services/skillpath/questionFields.js';
import Class from '../models/Class.js';
import { skillStatusFor, skillWordFor } from '../services/skillpath/rules.js';
import { call, id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

const school = createSkillpathSchool([PracticeAttempt, PracticeSession, ReteachCycle, StandardQuestionPool]);
const { db, ids, students } = school;
const DAY = 86400000;
const ELA = String(ids.ela);

const item = (number, standardId, extra = {}) => ({
    externalId: `q${number}`, type: 'multiple_choice', prompt: `Question ${number}?`, options: [{ id: '1', text: `right ${number}` }, { id: '2', text: `wrong ${number}` }],
    correctOptionId: '1', standardId, hint: `Hint ${number}`, explanation: `Because ${number}.`, ...extra
});
const pack = (items, extra = {}) => ({
    school: ids.school, owner: ids.teacherUser, key: `skillpath-${id()}-1`, title: 'Hidden', gradeLevels: ['5'], subject: ids.ela, classIds: [ids.five],
    origin: 'publish', visibility: 'private', status: 'published', items,
    publishedRevision: { version: 1, publishedAt: new Date(), publishedBy: ids.teacherUser, items, skills: [] }, ...extra
});
const range = (from, to, standardId) => Array.from({ length: to - from + 1 }, (_, index) => item(from + index, standardId));
const setUp = async (...packs) => {
    school.reset();
    for (const entry of packs) await db.seed(GamePack, entry);
};
const as = school.student(0);
const start = async (body = { subjectId: ELA }) => call(startToday, as({ body }));
const answerItem = (session, entry, right, extra = {}) => call(answerSession, as({
    params: { id: session._id }, body: { itemId: entry.externalId, response: right ? '1' : '2', submissionId: `${entry.externalId}-1`, tryNumber: 1, ...extra }
}));
const SECRETS = ['correctOptionId', 'acceptedAnswers', 'correctAnswer', 'Because', 'Hint ', 'expected'];
const leaks = (body) => SECRETS.filter((secret) => JSON.stringify(body).includes(secret));

/* ---------------- the choice of questions ---------------- */

const q = (number, standardId = 'hard', extra = {}) => ({ key: `k${number}`, standardId, ...extra });
const many = (from, to, standardId) => Array.from({ length: to - from + 1 }, (_, index) => q(from + index, standardId));
const now = new Date('2026-12-25T10:00:00Z');
const tried = (rows) => new Map(rows.map(([number, correct, days]) => [`k${number}`, { correct, at: new Date(now - days * DAY) }]));
const rng = () => 0.42;
const reasons = (chosen) => chosen.reduce((counts, row) => ({ ...counts, [row.reason]: (counts[row.reason] || 0) + 1 }), {});

test('ten questions: 4 missed, 4 on what the student needs and 2 older ones', () => {
    const questions = [...many(1, 8, 'old'), ...many(9, 20, 'hard'), ...many(21, 26, 'old')];
    const lastTry = tried([...[1, 2, 3, 4, 5, 6].map((number) => [number, false, 1]), ...[21, 22, 23, 24].map((number) => [number, true, 9])]);
    const chosen = chooseDailyQuestions({ questions, lastTry, notYet: ['hard'], now, rng });
    assert.deepEqual(reasons(chosen), { missed: 4, focus: 4, review: 2 });
    assert.deepEqual(describeChoice(chosen, lastTry), { total: 10, again: 4, fresh: 4, before: 2 });
});

test('a short group is filled from the others, without repeats', () => {
    const questions = [...many(1, 1, 'old'), ...many(9, 20, 'hard')];
    const chosen = chooseDailyQuestions({ questions, lastTry: tried([[1, false, 1]]), notYet: ['hard'], now, rng });
    assert.equal(chosen.length, 10);
    assert.equal(new Set(chosen.map((row) => row.key)).size, 10);
    assert.deepEqual(reasons(chosen), { missed: 1, focus: 9 });
});

test('"Not yet" comes before "Almost", and only four questions are about what is hard', () => {
    const questions = [...many(1, 3, 'hard'), ...many(11, 30, 'almost'), ...many(31, 50, 'fine')];
    const chosen = chooseDailyQuestions({ questions, notYet: ['hard'], almost: ['almost'], now, rng });
    const count = (standard) => chosen.filter((row) => row.standardId === standard).length;
    assert.deepEqual([count('hard'), count('almost'), count('fine')], [3, 1, 6]);
});

test('a new student gets a mix of every standard', () => {
    const questions = ['a', 'b', 'c'].flatMap((standard, index) => many(index * 20 + 1, index * 20 + 15, standard));
    let seed = 7;
    const chosen = chooseDailyQuestions({ questions, now, rng: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } });
    assert.equal(chosen.length, 10);
    assert.equal(new Set(chosen.map((row) => row.standardId)).size, 3);
    // Older questions still come back, although nothing is hard.
    const seen = tried([1, 2, 3].map((number) => [number, true, 9]));
    assert.equal(reasons(chooseDailyQuestions({ questions, lastTry: seen, now, rng })).review, 2);
});

test('a question answered right in the last 3 days waits, unless there is nothing else', () => {
    const questions = many(1, 14, 'hard');
    const recent = tried([1, 2, 3, 4].map((number) => [number, true, 1]));
    const chosen = chooseDailyQuestions({ questions, lastTry: recent, notYet: ['hard'], now, rng });
    assert.equal(chosen.some((row) => recent.has(row.key)), false);
    const all = tried(questions.map((_, index) => [index + 1, true, 1]));
    assert.equal(chooseDailyQuestions({ questions, lastTry: all, notYet: ['hard'], now, rng }).length, 10);
    // Rested for more than three days, it may come back.
    const rested = tried([[1, true, 4]]);
    assert.deepEqual(reasons(chooseDailyQuestions({ questions: many(1, 1), lastTry: rested, notYet: ['other'], now, rng })), { review: 1 });
});

test('questions about the same text come one after the other', () => {
    const questions = [q(1, 'hard', { passage: 'A' }), q(2), q(3, 'hard', { passage: 'A' }), q(4), q(5, 'hard', { passage: 'A' })];
    const places = chooseDailyQuestions({ questions, now }).map((row, index) => (row.passage ? index : -1)).filter((index) => index >= 0);
    assert.equal(places[2] - places[0], 2);
});

test('skill words follow the newest first tries', () => {
    const answers = (pattern, different = true) => [...pattern].map((mark, index) => ({ questionKey: different ? `k${index}` : 'k', correct: mark === '+' }));
    assert.equal(skillWordFor([]), 'not_started');
    assert.equal(skillWordFor(answers('++++')), 'just_started');
    assert.equal(skillWordFor(answers('+--+--')), 'just_started');
    assert.equal(skillWordFor(answers('+-+-+')), 'getting_stronger');
    assert.equal(skillWordFor(answers('++++++++')), 'strong');
    assert.equal(skillWordFor(answers('++++++-+')), 'strong');
    assert.equal(skillWordFor(answers('+++++++')), 'getting_stronger');
    assert.equal(skillWordFor(answers('++++++++++', false)), 'getting_stronger');
    // Only the newest ten count, so early mistakes are forgiven.
    assert.equal(skillWordFor(answers('----------++++++++++')), 'strong');
});

/* ---------------- a whole practice ---------------- */

test('a student goes from Start to finish, and no answer is ever sent early', async () => {
    await setUp(pack(range(1, 12, ids.nouns)));
    const home = await call(getToday, as());
    assert.deepEqual(home.body.data.subjects.map((row) => [row.name, row.practice.total]), [['English', 10]]);
    assert.deepEqual(leaks(home.body), []);

    const started = await start();
    assert.equal(started.statusCode, 201);
    assert.deepEqual(leaks(started.body), []);
    const { session } = started.body.data;
    assert.equal(session.items.length, 10);
    assert.equal(session.items[0].skillName, 'Nouns');

    for (const [index, entry] of session.items.entries()) {
        const right = index < 8;
        const res = await answerItem(session, entry, right);
        if (right) {
            assert.equal(res.body.data.result, 'right');
            assert.match(res.body.data.explanation, /^Because/);
        } else {
            // A wrong first try: the hint, and nothing that gives it away.
            assert.equal(res.body.data.result, 'again');
            assert.match(res.body.data.hint, /^Hint/);
            assert.deepEqual(leaks({ ...res.body.data, hint: '' }), []);
            const second = await answerItem(session, entry, index === 8, { submissionId: `${entry.externalId}-2`, tryNumber: 2 });
            assert.equal(second.body.data.result, index === 8 ? 'right' : 'wrong');
            assert.equal(second.body.data.firstTry, false);
            assert.equal(second.body.data.expected, '1');
        }
    }
    const done = await call(completeSession, as({ params: { id: session._id } }));
    const { data } = done.body;
    // Only first tries count as right first time.
    assert.deepEqual([data.total, data.rightFirstTime], [10, 8]);
    assert.deepEqual(data.skills.map((row) => [row.name, row.from, row.to, row.grew]), [['Nouns', 'not_started', 'strong', true]]);
    assert.equal(data.week.days, 1);
    assert.equal(data.classGoal.answered, 10);
    assert.ok(db.rows(GameAttempt).every((row) => String(row.standardId) === String(ids.nouns)));
    // The points shown are the ones that were saved for this practice.
    assert.ok(data.points > 0);
    assert.equal(data.points, db.rows(GameRewardEvent).reduce((sum, row) => sum + row.amount, 0));
    assert.equal(db.rows(GameRewardEvent).length, 10);
    assert.ok(db.rows(GameProfile)[0].xp > 0);
    assert.equal(JSON.stringify(data).includes('xp'), false);
});

test('a student who comes back continues where they stopped, hint and all', async () => {
    await setUp(pack(range(1, 12, ids.nouns)));
    const { session } = (await start()).body.data;
    await answerItem(session, session.items[0], true);
    await answerItem(session, session.items[1], false);
    const again = await start();
    assert.equal(again.body.data.resumed, true);
    assert.equal(again.body.data.session._id, session._id);
    const read = (await call(getSession, as({ params: { id: session._id } }))).body.data.session;
    assert.deepEqual(read.items.map((entry) => entry.externalId), session.items.map((entry) => entry.externalId));
    assert.deepEqual(read.answered.map((entry) => entry.result), ['right', 'again']);
    assert.equal(read.answered[1].expected, undefined);
    assert.equal(db.rows(GameSession).length, 1);
    const home = (await call(getToday, as())).body.data;
    assert.deepEqual([home.subjects[0].openSession.answered, home.subjects[0].openSession.total], [1, 10]);
});

test('two presses on Start open one practice', async () => {
    await setUp(pack(range(1, 12, ids.nouns)));
    const [one, two] = await Promise.all([start(), start()]);
    assert.equal(one.body.data.session._id, two.body.data.session._id);
    assert.equal(db.rows(GameSession).length, 1);
});

test('a lost answer sent again, or pressed twice, counts once', async () => {
    await setUp(pack(range(1, 12, ids.nouns)));
    const { session } = (await start()).body.data;
    const [entry] = session.items;
    const first = await answerItem(session, entry, false);
    const retry = await answerItem(session, entry, false);
    assert.deepEqual(retry.body.data.result, first.body.data.result);
    // A second press with a new id on the first try is not the second try.
    const press = await answerItem(session, entry, true, { submissionId: 'other' });
    assert.equal(press.body.data.result, 'again');
    await answerItem(session, entry, true, { submissionId: 'second', tryNumber: 2 });
    const secondRetry = await answerItem(session, entry, true, { submissionId: 'second', tryNumber: 2 });
    assert.equal(secondRetry.body.data.result, 'right');
    const third = await answerItem(session, entry, true, { submissionId: 'third', tryNumber: 2 });
    assert.equal(third.statusCode, 409);
    assert.equal(db.rows(GameAttempt).length, 1);
    assert.equal(db.rows(GameAttempt)[0].correct, false);
    assert.equal(db.rows(GameRewardEvent).length, 1);
});

test('a practice cannot be finished with questions left', async () => {
    await setUp(pack(range(1, 12, ids.nouns)));
    const { session } = (await start()).body.data;
    await answerItem(session, session.items[0], false);
    const res = await call(completeSession, as({ params: { id: session._id } }));
    assert.equal(res.statusCode, 409);
});

test('students only get questions of their own class, and cannot reach others by id', async () => {
    await setUp(
        pack(range(1, 10, ids.nouns)),
        pack(range(50, 60, ids.gradeThree), { classIds: [ids.three], gradeLevels: ['3'] }),
        pack(range(70, 80, ids.plants), { subject: ids.science, classIds: [ids.three], gradeLevels: ['3'] })
    );
    const { session } = (await start()).body.data;
    assert.ok(session.items.every((entry) => Number(entry.prompt.match(/\d+/)[0]) <= 10));
    assert.equal((await start({ subjectId: String(ids.science) })).statusCode, 404);
    assert.equal((await start({ subjectId: ELA, standardId: String(ids.gradeThree) })).statusCode, 404);
});

test('when the school allows it, other grades only fill a practice that is too short', async () => {
    await setUp(pack(range(1, 6, ids.nouns)), pack(range(50, 60, ids.gradeThree), { classIds: [ids.three], gradeLevels: ['3'] }));
    db.seedRaw(GameSchoolSetting, { _id: id(), school: ids.school, ownGradeOnly: false });
    const { session } = (await start()).body.data;
    const own = session.items.filter((entry) => Number(entry.prompt.match(/\d+/)[0]) <= 6);
    assert.deepEqual([own.length, session.items.length], [6, 10]);
});

test('one skill can be practised on its own', async () => {
    await setUp(pack([...range(1, 6, ids.nouns), ...range(7, 12, ids.verbs)]));
    const { session } = (await start({ subjectId: ELA, standardId: String(ids.verbs) })).body.data;
    assert.equal(session.items.length, 6);
    assert.ok(session.items.every((entry) => entry.skillName === 'Past tense verbs'));
});

const check = (standard, percent, student = students[0]) => ({
    _id: id(), school: ids.school, class: ids.five, subject: ids.ela, academicYear: '2026-2027', standard, student: student._id,
    score: percent / 25, date: new Date(), createdAt: new Date(), updatedAt: new Date()
});

test('what the student needs leads, without units, and the subject practised least recently comes first', async () => {
    await setUp(
        pack([...range(1, 20, ids.nouns), ...range(21, 40, ids.verbs), ...range(41, 60, ids.commas)]),
        pack(range(70, 80, ids.plants), { subject: ids.science })
    );
    db.seedRaw(StandardTeacherCheck, check(ids.verbs, 25), check(ids.nouns, 100), check(ids.commas, 50), check(ids.nouns, 0, students[1]));
    let home = (await call(getToday, as())).body.data;
    const english = home.subjects.find((row) => row._id === ELA);
    assert.deepEqual(english.skills.map((row) => [row.name, row.practiseMore]), [['Past tense verbs', true], ['Commas in a list', true], ['Nouns', false]]);
    // Students now see the four status words, but still no percent and no level.
    assert.deepEqual(english.skills.map((row) => row.status), ['not_yet', 'almost', 'strong']);
    assert.equal(/percent|approaching|level/i.test(JSON.stringify(english)), false);
    assert.equal(english.practice.focus, '');
    const { session } = (await start()).body.data;
    assert.equal(session.items.filter((entry) => entry.skillName === 'Past tense verbs').length, 4);
    await answerItem(session, session.items[0], true);
    home = (await call(getToday, as())).body.data;
    assert.deepEqual(home.subjects.map((row) => row.name), ['Science', 'English']);
    // Another student has their own needs.
    const other = (await call(getToday, school.student(1)())).body.data.subjects.find((row) => row._id === ELA);
    assert.deepEqual(other.skills.filter((row) => row.practiseMore).map((row) => row.name), ['Nouns']);
});

test('practice still opens when the results cannot be read', async (t) => {
    await setUp(pack(range(1, 12, ids.nouns)));
    t.mock.method(StandardTeacherCheck, 'find', () => { throw new Error('down'); });
    const home = (await call(getToday, as())).body.data;
    assert.deepEqual(home.subjects[0].skills.map((row) => row.practiseMore), [false]);
    assert.equal((await start()).body.data.session.items.length, 10);
});

test('a question kept for a quick check stays out of SkillPath', async () => {
    await setUp(pack(range(1, 10, ids.nouns)));
    const check = id();
    db.seedRaw(StandardAssignment, { _id: check, school: ids.school, students: [students[0]._id], isActive: true, practiceConfig: { sessionType: 'assessment' }, gradebookCategory: null, createdAt: new Date() });
    db.seedRaw(StandardQuestionPool, { _id: id(), school: ids.school, assignment: check, questions: [{ questionText: 'question 3 ?' }, { questionText: 'Question 4?' }] });
    const { session } = (await start()).body.data;
    assert.deepEqual(session.items.map((entry) => entry.prompt).filter((prompt) => ['Question 3?', 'Question 4?'].includes(prompt)), []);
    assert.equal(session.items.length, 8);
});

test('practice the teacher sent shows on the page until it is done', async () => {
    await setUp(pack(range(1, 10, ids.nouns)));
    const practice = id();
    db.seedRaw(ReteachCycle, { _id: id(), school: ids.school, class: ids.five, status: 'open', actions: [{ type: 'practice', refId: practice }], createdAt: new Date() });
    db.seedRaw(StandardAssignment, { _id: practice, school: ids.school, standard: ids.commas, students: [students[0]._id], isActive: true, title: 'DEMO.5.C.1 practice', questionWorkflow: { status: 'published' }, practiceConfig: { sessionType: 'classwork', questionLimit: 5 } });
    const page = async (index = 0) => (await call(getToday, school.student(index)())).body.data.fromTeacher;
    const [row] = await page();
    assert.deepEqual([row._id, row.title, row.questions], [String(practice), 'Commas in a list', 5]);
    assert.deepEqual(await page(1), []);
    db.seedRaw(PracticeSession, { _id: id(), school: ids.school, student: students[0]._id, assignment: practice, status: 'completed', questionsAnswered: 5 });
    assert.deepEqual(await page(), []);
});

test('students never see a standard code', async () => {
    await setUp(pack([...range(1, 6, ids.nouns), ...range(7, 12, ids.verbs)]));
    const nouns = db.rows(Standard).find((row) => String(row._id) === String(ids.nouns));
    nouns.name = 'DEMO.5.N.1: Nouns';
    const verbs = db.rows(Standard).find((row) => String(row._id) === String(ids.verbs));
    verbs.name = 'DEMO.5.V.1';
    const home = (await call(getToday, as())).body.data;
    const { session } = (await start()).body.data;
    assert.equal(JSON.stringify([home, session]).includes('DEMO'), false);
    assert.deepEqual(home.subjects[0].skills.map((row) => row.name).sort(), ['Nouns', 'Use regular and irregular past tense verbs']);
});

test('the class goal can be switched off, and the old home never lists a daily practice', async () => {
    await setUp(pack(range(1, 12, ids.nouns)));
    db.seedRaw(GameSchoolSetting, { _id: id(), school: ids.school, classGoal: false });
    await start();
    assert.equal((await call(getToday, as())).body.data.classGoal, null);
    const old = (await call(getHome, as())).body.data;
    assert.deepEqual([old.inProgress.length, old.practicePacks.length], [0, 0]);
});

test('the same question in two files is asked once', async () => {
    await setUp(pack(range(1, 8, ids.nouns)), pack(range(1, 8, ids.nouns)));
    const { session } = (await start()).body.data;
    assert.equal(session.items.length, 8);
    assert.equal(new Set(session.items.map((entry) => entry.externalId)).size, 8);
    assert.equal(session.items.some((entry) => entry.externalId === questionKeyOf(item(1, ids.nouns))), true);
});

/* ---------------- statuses, all questions, sharing ---------------- */

test('class work decides the status; practice only counts without it', () => {
    const status = (classWork, word) => skillStatusFor({ classWork, word });
    for (const word of ['not_started', 'just_started', 'getting_stronger', 'strong']) {
        assert.deepEqual([status('not_yet', word), status('almost', word), status('met', word)], ['not_yet', 'almost', 'strong'], word);
    }
    assert.deepEqual(['not_started', 'just_started', 'getting_stronger', 'strong'].map((word) => status(null, word)), ['new', 'almost', 'almost', 'strong']);
});

test('a skill shows only with a question to practise, with its real numbers', async () => {
    await setUp(pack([...range(1, 4, ids.nouns), ...range(5, 6, ids.verbs)]));
    db.seedRaw(StandardTeacherCheck, check(ids.commas, 25));
    const { session } = (await start({ subjectId: ELA, standardId: String(ids.nouns) })).body.data;
    await answerItem(session, session.items[0], true);
    await answerItem(session, session.items[1], false);
    const [english] = (await call(getToday, as())).body.data.subjects;
    // Commas is "Not yet" in class work, but has nothing to practise.
    const rows = english.skills.map(({ name, status, questions, right, again, fresh }) => [name, status, questions, right, again, fresh]);
    assert.deepEqual(rows, [['Nouns', 'almost', 4, 1, 1, 2], ['Past tense verbs', 'new', 2, 0, 0, 2]]);
});

test('all questions are listed with their state and no answer, hint or explanation', async () => {
    await setUp(pack([...range(1, 4, ids.nouns), ...range(5, 6, ids.verbs)]));
    const quick = id();
    db.seedRaw(StandardAssignment, { _id: quick, school: ids.school, students: [students[0]._id], isActive: true, practiceConfig: { sessionType: 'assessment' }, gradebookCategory: null, createdAt: new Date() });
    db.seedRaw(StandardQuestionPool, { _id: id(), school: ids.school, assignment: quick, questions: [{ questionText: 'Question 6?' }] });
    const { session } = (await start({ subjectId: ELA, standardId: String(ids.nouns) })).body.data;
    await answerItem(session, session.items[0], true);
    await answerItem(session, session.items[1], false);
    const { data } = (await call(getQuestions, as({ query: { subjectId: ELA } }))).body;
    assert.deepEqual(leaks(data), []);
    assert.equal(JSON.stringify(data).includes('DEMO'), false);
    assert.deepEqual(Object.keys(data.questions[0]).sort(), ['key', 'prompt', 'skillId', 'state']);
    assert.equal(data.questions.length, 5);
    const stateOf = (prompt) => data.questions.find((row) => row.prompt === prompt)?.state;
    assert.deepEqual([stateOf(session.items[0].prompt), stateOf(session.items[1].prompt), stateOf('Question 5?'), stateOf('Question 6?')], ['right', 'again', 'new', undefined]);
});

test('one question from the list opens alone, and only when the student has it', async () => {
    await setUp(pack(range(1, 4, ids.nouns)), pack(range(50, 51, ids.gradeThree), { classIds: [ids.three], gradeLevels: ['3'] }));
    const wanted = questionKeyOf(item(3, ids.nouns));
    const { session } = (await start({ subjectId: ELA, questionKey: wanted })).body.data;
    assert.deepEqual(session.items.map((entry) => entry.prompt), ['Question 3?']);
    assert.equal((await start({ subjectId: ELA, questionKey: questionKeyOf(item(50, ids.gradeThree)) })).statusCode, 404);
    assert.equal((await start({ subjectId: ELA, questionKey: 'x' })).statusCode, 404);
});

test('sections of one grade share their questions, and a question in both is shown once', async () => {
    const other = id();
    await setUp(pack(range(1, 3, ids.nouns)), pack(range(3, 6, ids.nouns), { classIds: [other] }), pack(range(70, 75, ids.gradeThree), { classIds: [ids.three], gradeLevels: ['3'] }));
    db.seedRaw(Class, { _id: other, school: ids.school, name: '5-R', grade: 5, academicYear: '2026-2027', isActive: true, subjects: [{ subject: ids.ela, teacher: ids.otherTeacher }] });
    const prompts = async () => (await call(getQuestions, as({ query: {} }))).body.data.questions.map((row) => row.prompt).sort();
    const shared = [1, 2, 3, 4, 5, 6].map((number) => `Question ${number}?`);
    assert.deepEqual(await prompts(), shared);
    db.rows(GamePack).forEach((row) => { if (String(row.classIds[0]) === String(ids.five)) row.classIds = [other]; });
    assert.deepEqual(await prompts(), shared);
});
