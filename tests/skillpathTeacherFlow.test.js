import test from 'node:test';
import assert from 'node:assert/strict';
import Class from '../models/Class.js';
import GameAttempt from '../models/GameAttempt.js';
import GamePack from '../models/GamePack.js';
import SkillpathDraft from '../models/SkillpathDraft.js';
import {
    acceptDraftSuggestions, createDraft, deleteDraft, deletePublishedQuestion, getDraft, publishDraftQuestions,
    publishedQuestions, teachHome, teachingClasses, teachPrompt, updateDraftRow, updatePublishedQuestion
} from '../controllers/skillpathTeacherController.js';
import { listPacks } from '../controllers/languageGameTeacherController.js';
import { missingSkills } from '../services/skillpath/teacherHomeService.js';
import { CSV_COLUMNS } from '../services/skillpath/questionCsv.js';
import { call, id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

const school = createSkillpathSchool();
const { db, ids } = school;
const scope = { classId: String(ids.five), subjectId: String(ids.ela) };
const MIXED = [
    CSV_COLUMNS.join(','),
    'Which word is a noun?,,run,desk,happy,,,,desk,DEMO.5.N.1,,It is a thing.,Desk is a thing.',
    'I ___ home yesterday.,,,,,,,,went,DEMO.5.V.1,,,Went is the past of go.',
    'Which verb is in the past tense?,,walk,walked,,,,,walked,,,,',
    'Which word names a place?,,park,run,,,,,,DEMO.5.N.1,,,',
    'Which word is a noun?,,run,desk,sad,,,,desk,DEMO.5.N.1,,,',
    'Which one is the thing?,,cup,sing,,,,,cup,NOT.A.CODE,,,'
].join('\n');

const drop = async (content = MIXED, as = school.teacher, extra = {}) => (
    call(createDraft, as({ body: { ...scope, content, fileName: 'nouns.csv', ...extra } }))
);
const fix = (draftId, rowId, body) => call(updateDraftRow, school.teacher({ params: { id: draftId, rowId }, body }));
const publish = (draftId, expected = 0) => call(publishDraftQuestions, school.teacher({ params: { id: draftId }, body: { expected } }));

test('a mixed file is checked: ready questions apart, and each problem named', async () => {
    school.reset();
    const res = await drop();
    assert.equal(res.statusCode, 201);
    const { draft } = res.body.data;
    assert.deepEqual(draft.ready.map((row) => row.rowId), ['q1', 'q2']);
    const problems = Object.fromEntries(draft.problems.map((row) => [row.rowId, row.problems.map((entry) => entry.kind)]));
    assert.deepEqual(problems, { q3: ['standard'], q4: ['answer'], q5: ['duplicate'], q6: ['standard'] });
    assert.equal(draft.problems[0].suggestedStandardId, String(ids.verbs));
});

test('a mixed file can be published in one sitting, and every published question has a standard', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    let res = await publish(draft._id);
    assert.equal(res.body.data.published, 2);
    // Questions with a problem wait on the check page.
    assert.equal(res.body.data.draft.problems.length, 4);

    await fix(draft._id, 'q3', { standardId: String(ids.verbs) });
    await fix(draft._id, 'q4', { fields: { answer: 'park' } });
    await fix(draft._id, 'q5', { action: 'remove' });
    res = await fix(draft._id, 'q6', { standardId: String(ids.nouns) });
    assert.equal(res.body.data.draft.problems.length, 0);
    res = await publish(draft._id, 1);
    assert.equal(res.body.data.published, 3);
    assert.equal(res.body.data.draft.ready.length, 0);

    const packs = db.rows(GamePack);
    assert.equal(packs.length, 2);
    const items = packs.flatMap((pack) => pack.publishedRevision.items);
    assert.equal(items.length, 5);
    assert.ok(items.every((item) => item.standardId));
    packs.forEach((pack) => {
        assert.deepEqual(pack.gradeLevels, ['5']);
        assert.deepEqual(pack.classIds.map(String), [scope.classId]);
        assert.equal(String(pack.subject), scope.subjectId);
        assert.equal(pack.origin, 'publish');
    });
});

test('pressing Publish twice, together or after a lost answer, adds the questions once', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    const [first, second] = await Promise.all([publish(draft._id), publish(draft._id)]);
    const retry = await publish(draft._id);
    for (const res of [first, second, retry]) {
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.data.published, 2);
    }
    assert.equal(db.rows(GamePack).length, 1);
    assert.equal(db.rows(GamePack)[0].items.length, 2);
});

test('the check page survives a refresh, and dropping the same file again reopens it', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    await fix(draft._id, 'q3', { standardId: String(ids.verbs) });
    const again = await drop();
    assert.equal(again.body.data.reopened, true);
    assert.equal(again.body.data.draft._id, draft._id);
    const read = await call(getDraft, school.teacher({ params: { id: draft._id } }));
    assert.equal(read.body.data.draft.ready.length, 3);
    assert.equal(db.rows(SkillpathDraft).length, 1);
});

test('a question the class already has is caught in the next file, and can be kept on purpose', async () => {
    school.reset();
    const first = (await drop()).body.data.draft;
    await publish(first._id);
    const res = await drop(`${CSV_COLUMNS.join(',')}\nWhich word is a noun?,,desk,jump,,,,,desk,DEMO.5.N.1,,,`);
    const { draft } = res.body.data;
    assert.deepEqual(draft.problems[0].problems, [{ kind: 'duplicate', code: 'already_have' }]);
    const kept = await fix(draft._id, 'q1', { action: 'keep' });
    assert.equal(kept.body.data.draft.ready.length, 1);
});

test('one tap accepts every suggested standard', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    const res = await call(acceptDraftSuggestions, school.teacher({ params: { id: draft._id } }));
    const waiting = res.body.data.draft.problems.flatMap((row) => row.problems.map((entry) => entry.kind));
    assert.equal(res.body.data.draft.ready.some((row) => row.rowId === 'q3'), true);
    assert.equal(waiting.filter((kind) => kind === 'standard').length <= 1, true);
});

test('a standard from another grade or subject is never used', async () => {
    school.reset();
    const res = await drop(`${CSV_COLUMNS.join(',')}\nWhich word is a noun?,,run,desk,,,,,desk,DEMO.3.N.1,,,\nPlants need light.,,,,,,,,true,DEMO.5.P.1,,,`);
    const { draft } = res.body.data;
    assert.equal(draft.ready.length, 0);
    const refused = await fix(draft._id, 'q1', { standardId: String(ids.gradeThree) });
    assert.equal(refused.statusCode, 400);
});

test('another teacher cannot open, publish or read this class’s questions', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    const other = school.otherTeacher;
    assert.equal((await drop(MIXED, other)).statusCode, 403);
    assert.equal((await call(getDraft, other({ params: { id: draft._id } }))).statusCode, 403);
    assert.equal((await call(publishDraftQuestions, other({ params: { id: draft._id }, body: {} }))).statusCode, 403);
    assert.equal((await call(teachHome, other({ query: scope }))).statusCode, 403);
    assert.equal((await call(getDraft, school.admin({ params: { id: draft._id } }))).statusCode, 200);
});

test('a broken file is refused with a reason and saves nothing', async () => {
    school.reset();
    const res = await drop('name\nx');
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'NO_QUESTION_COLUMN');
    assert.equal(db.rows(SkillpathDraft).length, 0);
});

test('the home shows each standard with its questions, students and first tries this week', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    await publish(draft._id);
    const [one, two] = school.students;
    const attempt = (student, correct, answeredAt = new Date()) => ({
        _id: id(), school: ids.school, session: id(), student: student._id, itemId: 'x', standardId: ids.nouns, correct, firstAttempt: true, answeredAt
    });
    db.seedRaw(GameAttempt, attempt(one, true), attempt(one, true), attempt(one, false), attempt(two, true), attempt(two, true),
        attempt(two, false, new Date(Date.now() - 20 * 86400000)));
    const home = (await call(teachHome, school.teacher({ query: scope }))).body.data;
    assert.equal(home.studentCount, 3);
    const nouns = home.standards.find((row) => row._id === String(ids.nouns));
    assert.deepEqual([nouns.questions, nouns.studentsPractised, nouns.answered, nouns.rightFirstTime], [1, 2, 5, 80]);
    const commas = home.standards.find((row) => row._id === String(ids.commas));
    assert.deepEqual([commas.questions, commas.studentsPractised, commas.rightFirstTime], [0, 0, null]);
    assert.deepEqual(home.waiting.map((row) => [row.problems, row.ready]), [[4, 0]]);
});

test('a published question can be corrected or removed', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    await publish(draft._id);
    const query = { ...scope, standardId: String(ids.nouns) };
    const [question] = (await call(publishedQuestions, school.teacher({ query }))).body.data.questions;
    assert.equal(question.answer, 'desk');
    const params = { packId: question.packId, itemId: question.itemId };
    const wrong = await call(updatePublishedQuestion, school.teacher({ params, body: { fields: { answer: 'tree' } } }));
    assert.equal(wrong.statusCode, 422);
    const right = await call(updatePublishedQuestion, school.teacher({ params, body: { fields: { hint: 'Think of a thing.' } } }));
    assert.equal(right.body.data.question.hint, 'Think of a thing.');
    assert.equal(db.rows(GamePack)[0].publishedRevision.version, 2);
    await call(deletePublishedQuestion, school.teacher({ params }));
    assert.equal((await call(publishedQuestions, school.teacher({ query }))).body.data.questions.length, 0);
});

test('leaving a file out removes what waits and keeps what was published', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    await publish(draft._id);
    await call(deleteDraft, school.teacher({ params: { id: draft._id } }));
    const home = (await call(teachHome, school.teacher({ query: scope }))).body.data;
    assert.equal(home.waiting.length, 0);
    assert.equal(db.rows(GamePack).length, 1);
});

test('teachers see their own classes and subjects, and the prompt lists only that grade’s standards', async () => {
    school.reset();
    const { classes } = (await call(teachingClasses, school.teacher())).body.data;
    assert.deepEqual(classes.map((row) => [row.name, row.subjects.map((subject) => subject.name)]), [['5-Z', ['English']]]);
    const all = (await call(teachingClasses, school.admin())).body.data.classes;
    assert.equal(all.length, 2);
    const { prompt } = (await call(teachPrompt, school.teacher({ query: scope }))).body.data;
    assert.ok(prompt.includes('DEMO.5.N.1: Nouns'));
    assert.equal(prompt.includes('DEMO.3.N.1'), false);
    assert.equal(prompt.includes('DEMO.5.P.1'), false);
});

test('the hidden containers never show in the old pack list', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    await publish(draft._id);
    const res = await call(listPacks, school.teacher());
    assert.equal(res.body.data.packs.length, 0);
});

const secondSection = () => {
    const section = id();
    db.seedRaw(Class, { _id: section, school: ids.school, name: '5-R', grade: 5, academicYear: '2026-2027', isActive: true, subjects: [{ subject: ids.ela, teacher: ids.otherTeacher }] });
    return section;
};

test('both sections of a grade see and count the same published questions', async () => {
    school.reset();
    const section = secondSection();
    const { draft } = (await drop()).body.data;
    await publish(draft._id);
    const other = { classId: String(section), subjectId: String(ids.ela) };
    const counts = async (as, query) => (await call(teachHome, as({ query }))).body.data.standards.map((row) => [row.name, row.questions]);
    assert.deepEqual(await counts(school.otherTeacher, other), await counts(school.teacher, scope));
    const list = (await call(publishedQuestions, school.otherTeacher({ query: { ...other, standardId: String(ids.verbs) } }))).body.data.questions;
    assert.deepEqual(list.map((row) => [row.fromClass, row.canChange]), [['5-Z', false]]);
    // The same file dropped by the other section has nothing new.
    const twice = (await call(createDraft, school.otherTeacher({ body: { ...other, content: MIXED, fileName: 'nouns.csv' } }))).body.data.draft;
    assert.equal(twice.ready.length, 0);
});

test('skills students need without any question are named, most needed first', async () => {
    school.reset();
    const { draft } = (await drop()).body.data;
    await publish(draft._id);
    const cell = (standard, student, status) => ({ standardId: String(standard), studentId: String(student), teachingStatus: { rule: { state: 'scored', status } } });
    const [a, b, c] = school.students.map((student) => student._id);
    const results = { getClassResults: async () => ({ cells: [
        cell(ids.commas, a, 'not_yet'), cell(ids.commas, b, 'approaching'), cell(ids.commas, c, 'met'), cell(ids.commas, id(), 'not_yet'), cell(ids.nouns, a, 'not_yet')
    ] }) };
    const found = await missingSkills(school.teacher(), scope, { results });
    assert.deepEqual(found.map((row) => [row.name, row.students]), [['Commas in a list', 2]]);
    const { prompt } = (await call(teachPrompt, school.teacher({ query: { ...scope, standardId: found[0]._id } }))).body.data;
    assert.deepEqual([prompt.includes('DEMO.5.C.1'), prompt.includes('DEMO.5.N.1')], [true, false]);
    await assert.rejects(missingSkills(school.otherTeacher(), scope, { results }));
});
