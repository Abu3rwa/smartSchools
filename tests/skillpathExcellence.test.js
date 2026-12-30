import test from 'node:test';
import assert from 'node:assert/strict';
import GameAttempt from '../models/GameAttempt.js';
import GameSession from '../models/GameSession.js';
import { createRespondService } from '../services/curriculumLoop/respondService.js';
import { createSupportPackService } from '../services/curriculumLoop/supportPackService.js';
import { createUnitResultsService } from '../services/curriculumLoop/unitResultsService.js';
import { explainScoreCell, scoreCell } from '../services/curriculumLoop/decisions/scoreCell.js';
import { countsForReport, reportedLevelFor } from '../services/curriculumLoop/decisions/standardLevelPolicy.js';
import { loadSkillpathQuestions, wasSeenInSkillpath } from '../services/skillpath/seenQuestions.js';
import {
    mergeTeachingStatusUpdate, normalizeTeachingStatusSettings, resolveTeachingStatusSettings, validateTeachingStatusUpdate
} from '../utils/teachingStatusSettings.js';
import { id } from './helpers/memoryDb.js';
import { createSkillpathSchool } from './helpers/skillpathSchool.js';

const school = createSkillpathSchool();
const { db, ids, students } = school;
const NOW = new Date('2026-12-20T00:00:00Z');
const day = (number) => new Date(`2026-12-${String(number).padStart(2, '0')}T10:00:00Z`);
const questions = (right, total) => Array.from({ length: total }, (_, index) => ({ isCorrect: index < right, questionType: 'fill_in_blank' }));
const work = (sourceId, date, right, total, extra = {}) => ({
    studentId: 's', standardId: 'std', sourceType: 'gradebook_assessment', category: 'quiz', sourceId, sourceTitle: sourceId, date,
    questions: questions(right, total), percent: (right / total) * 100, scoredPoints: total, purpose: 'summative', ...extra
});
const practice = (right, total, date = day(18)) => Array.from({ length: total }, (_, index) => ({ correct: index < right, date, questionType: 'fill_in_blank' }));
const settings = (skillpath, weight) => normalizeTeachingStatusSettings({
    useNewScoring: true, basic: { sources: { skillpath } }, advanced: weight === undefined ? {} : { sourceWeights: { skillpath: weight } }
});
const REAL = [work('quiz', day(10), 6, 10), work('lesson', day(5), 5, 10, { sourceType: 'live_lesson', category: null })];
const score = (rows, config, skillpath) => scoreCell(rows, config, { now: NOW, skillpath });

/* ---------------- the setting ---------------- */

test('new and existing schools read SkillPath as off, at half weight', () => {
    for (const stored of [undefined, {}, { useNewScoring: true, basic: { sources: { quiz: true } }, advanced: { sourceWeights: { quiz: 2 } } }]) {
        const read = normalizeTeachingStatusSettings(stored);
        assert.equal(read.basic.sources.skillpath, false);
        assert.equal(read.advanced.sourceWeights.skillpath, 0.5);
        assert.equal('skillpath' in read.basic.reportSources, false);
    }
});

test('the switch and its weight are saved, 0 to 5, with no report-level switch', () => {
    const update = { basic: { sources: { skillpath: true } }, advanced: { sourceWeights: { skillpath: 2 } } };
    assert.equal(validateTeachingStatusUpdate(update), true);
    const saved = mergeTeachingStatusUpdate({}, update);
    assert.deepEqual([saved.basic.sources.skillpath, saved.advanced.sourceWeights.skillpath, saved.basic.sources.quiz], [true, 2, true]);
    assert.throws(() => validateTeachingStatusUpdate({ advanced: { sourceWeights: { skillpath: 6 } } }));
    assert.throws(() => validateTeachingStatusUpdate({ basic: { reportSources: { skillpath: true } } }));
    // An app that does not know the setting yet leaves it as it is.
    const again = mergeTeachingStatusUpdate(saved, { basic: { sources: { quiz: false } } });
    assert.equal(again.basic.sources.skillpath, true);
    const grade = resolveTeachingStatusSettings({ overrides: [{ gradeLevel: '5', basic: { sources: { skillpath: true } } }] }, { gradeLevel: '5' });
    assert.equal(grade.basic.sources.skillpath, true);
});

/* ---------------- the score ---------------- */

test('with the switch off, practice changes nothing at all', () => {
    const before = score(REAL, settings(false));
    assert.deepEqual(score(REAL, settings(false), practice(200, 200)), before);
    assert.deepEqual(score(REAL, settings(true, 0), practice(200, 200)), before);
});

test('with the switch on, practice moves the score only by its weight', () => {
    const before = score(REAL, settings(false));
    assert.equal(before.percent, 55);
    const after = score(REAL, settings(true), practice(20, 20));
    // 11 of 20 real questions, plus 20 practice answers at half weight.
    assert.equal(after.percent, 70);
    assert.deepEqual(after.skillpath, { answered: 20, right: 20 });
    // Two hundred answers weigh no more than twenty.
    assert.equal(score(REAL, settings(true), practice(200, 200)).percent, 70);
    assert.equal(score(REAL, settings(true, 1), practice(200, 200)).percent, 77.5);
});

test('practice never fills missing questions or pieces of work, and never replaces them', () => {
    const one = [work('quiz', day(10), 4, 5)];
    const before = score(one, settings(false));
    const after = score(one, settings(true), practice(200, 200));
    for (const field of ['state', 'questionsUsed', 'questionsNeeded', 'sourcesUsed', 'sourcesAvailable', 'newestDate', 'ageDays', 'stale']) {
        assert.deepEqual(after[field], before[field], field);
    }
    assert.equal(after.state, 'early_read');
    const both = score(REAL, settings(true), practice(200, 200));
    assert.deepEqual(both.sourceIds, score(REAL, settings(false)).sourceIds);
});

test('practice alone gives no status', () => {
    const cell = score([], settings(true), practice(200, 200));
    assert.equal(cell.state, 'not_counted');
    assert.equal(cell.status, null);
});

test('a practice row among the evidence is ignored by every engine', () => {
    const row = work('sp', day(19), 10, 10, { sourceType: 'skillpath', teachingOnly: true });
    assert.deepEqual(score([...REAL, row], settings(true)), score(REAL, settings(true)));
    assert.equal(explainScoreCell([...REAL, row], settings(true), { now: NOW }).sources.length, 2);
    assert.equal(countsForReport(row), false);
    const standard = { id: 'std', masteryThreshold: 80 };
    assert.deepEqual(reportedLevelFor({ evidenceRows: [...REAL, row], standard }), reportedLevelFor({ evidenceRows: REAL, standard }));
});

/* ---------------- the whole grid ---------------- */

const [one, two] = students;
const rowsFor = [
    { ...REAL[0], studentId: String(one._id), standardId: String(ids.nouns) },
    { ...REAL[1], studentId: String(one._id), standardId: String(ids.nouns) }
];
const grid = (teachingStatus) => createUnitResultsService({
    models: { Standard: { find: () => ({ select: () => ({ lean: async () => [] }) }) } },
    loadUnit: async () => ({ map: { academicYear: '2026-2027' }, unit: { unitKey: 'u', items: [{ standards: [{ standardId: String(ids.nouns), code: 'DEMO.5.N.1', title: 'Nouns' }] }] } }),
    evidenceLoader: async () => ({ students: [{ id: String(one._id), name: 'One' }, { id: String(two._id), name: 'Two' }], rows: rowsFor, sources: [] }),
    settingsLoader: async () => ({ wholeClassPercent: 50, individualMaxStudents: 3 }),
    policyLoader: async () => ({ levelCount: 4, meetsPercent: 80, developingPercent: 50, aggregation: 'latest' }),
    overrideLoader: async () => new Map(),
    periodLoader: async () => ({ key: 'full_year', includes: null }),
    teachingStatusLoader: async () => resolveTeachingStatusSettings(teachingStatus),
    flagsLoader: async () => new Map(),
    assertAccess: async () => {}
}).getUnitResults({ req: { schoolId: ids.school, user: { _id: 'a', role: 'admin' } }, classId: 'c', subjectId: 's', academicYear: '2026-2027', unitKey: 'u' });

const seedAnswers = () => {
    school.reset();
    db.seedRaw(GameAttempt, ...[one, two].flatMap((student) => Array.from({ length: 200 }, (_, index) => ({
        _id: id(), school: ids.school, student: student._id, standardId: ids.nouns, correct: true, questionType: 'fill_in_blank', answeredAt: day(1 + (index % 18))
    }))));
};
const withoutPractice = (result) => {
    const copy = structuredClone(JSON.parse(JSON.stringify(result)));
    copy.cells.forEach((cell) => { delete cell.skillpath; });
    return copy;
};

test('switch off: every status and report level is the same before and after 200 answers', async () => {
    for (const config of [{}, { useNewScoring: true }, { useNewScoring: false, basic: { sources: { skillpath: true } } }]) {
        school.reset();
        const before = await grid(config);
        assert.equal(before.cells[0].skillpath, undefined);
        seedAnswers();
        const after = await grid(config);
        assert.deepEqual(after.cells[0].skillpath, { answered: 200, right: 200, rightFirstTime: 100 });
        assert.deepEqual(withoutPractice(after), withoutPractice(before));
    }
});

test('switch on: only the teaching status moves, and the report level is identical', async () => {
    const config = { useNewScoring: true, basic: { sources: { skillpath: true } } };
    school.reset();
    const before = await grid(config);
    seedAnswers();
    const after = await grid(config);
    const [cell, alone] = after.cells;
    assert.equal(before.cells[0].teachingStatus.rule.percent, 55);
    assert.equal(cell.teachingStatus.rule.percent, 70);
    assert.equal(after.teachingStatus.countsSkillpath, true);
    // The student with practice and no real work still has no status.
    assert.equal(alone.teachingStatus.rule.state, 'not_counted');
    after.cells.forEach((entry, index) => {
        assert.deepEqual(entry.reported, before.cells[index].reported);
        assert.equal(entry.level, before.cells[index].level);
    });
});

test('few answers show no percent', async () => {
    school.reset();
    db.seedRaw(GameAttempt, { _id: id(), school: ids.school, student: one._id, standardId: ids.nouns, correct: true, answeredAt: day(3) });
    const { cells } = await grid({});
    assert.deepEqual(cells[0].skillpath, { answered: 1, right: 1, rightFirstTime: null });
});

/* ---------------- quick checks ---------------- */

const seeSession = (prompts) => {
    school.reset();
    db.seedRaw(GameSession, { _id: id(), school: ids.school, student: one._id, items: prompts.map((prompt) => ({ prompt })) });
};
const pool = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => ({ questionText: `Which of these is number ${from + index}?`, questionType: 'multiple_choice', options: [] }));

test('a question counts as seen by its words, not its id, spacing or blank', async () => {
    seeSession(['Go in the past is ___.', 'A long text.\n\nWhat happened first?']);
    const seen = await loadSkillpathQuestions({ schoolId: ids.school, studentIds: [one._id] });
    assert.equal(wasSeenInSkillpath(seen, 'go in the past is  {{b1}}'), true);
    assert.equal(wasSeenInSkillpath(seen, 'What happened first?'), true);
    assert.equal(wasSeenInSkillpath(seen, 'What happened last?'), false);
    assert.equal((await loadSkillpathQuestions({ schoolId: ids.school, studentIds: [two._id] })).size, 0);
});

const packService = (questionList) => {
    const lean = (value) => { const query = { select: () => query, lean: async () => value }; return query; };
    const made = [];
    const cycle = { _id: id(), school: ids.school, class: ids.five, subject: ids.ela, standard: ids.nouns, academicYear: '2026-2027', status: 'open', students: [one._id], actions: [] };
    const service = createSupportPackService({
        models: {
            ReteachCycle: { findOne: () => lean(cycle), find: () => lean([]), updateOne: async () => ({}) },
            StandardAssignment: { updateOne: async () => ({}) },
            StandardQuestionPool: { find: () => lean([{ questions: questionList }]) },
            PracticeAttempt: { find: () => lean([]) },
            Student: { find: () => lean([{ _id: one._id, firstName: 'One' }]) },
            Standard: { findOne: () => lean({ _id: ids.nouns, code: 'DEMO.5.N.1', name: 'Nouns' }) },
            Class: { findById: () => lean({ _id: ids.five, name: '5-Z', subjects: [] }) },
            Subject: { findById: () => lean({ name: 'English' }) },
            Teacher: { findOne: () => lean(null) }
        },
        createAssignment: async (payload) => { made.push(payload); return { assignment: { _id: id(), save: async () => {} } }; },
        buildTitle: () => 'Title',
        sanitizeQuestions: (list) => ({ questions: list.map((question) => ({ ...question })), error: null }),
        assertAccess: async () => {},
        resolveTeacher: async () => ({ _id: ids.teacher }),
        policyLoader: async () => ({})
    });
    const make = (body) => service.createPack({ req: { schoolId: ids.school, user: {} }, id: cycle._id, body: { practiceCount: 3, recheckCount: 3, ...body } });
    return { service, made, make };
};

test('a re-check never repeats what a student met in SkillPath; the practice may', async () => {
    seeSession(pool(1, 5).map((question) => question.questionText));
    const { make, made } = packService(pool(1, 9));
    await make();
    const [practiceItem, check] = made.map((payload) => payload.importedQuestions.map((question) => Number(question.questionText.match(/\d+/)[0])));
    assert.deepEqual(practiceItem, [1, 2, 3]);
    assert.deepEqual(check, [6, 7, 8]);
});

test('when too few new questions are left, the teacher is told and nothing is sent', async () => {
    seeSession(pool(1, 8).map((question) => question.questionText));
    const { make, made } = packService(pool(1, 9));
    await assert.rejects(make(), (error) => error.code === 'SUPPORT_PACK_NOT_ENOUGH_QUESTIONS'
        && error.details.available === 1 && error.details.seenInSkillpath === 8);
    assert.equal(made.length, 0);
});

test('Give practice refuses a quick check question a student has met in SkillPath', async () => {
    seeSession(['Which word is a noun?']);
    let started = 0;
    const service = createRespondService({
        models: { ReteachCycle: { findOne: async () => null } },
        rounds: { createCycle: async () => { started += 1; throw new Error('must not start'); } },
        assertAccess: async () => {},
        materials: {
            loadStandardContext: async () => ({ standard: { code: 'DEMO.5.N.1' }, classDoc: {} }),
            listStudentsAtLimit: async () => [],
            resolvePackTeacher: async () => ids.teacher,
            loadSeenInSkillpath: ({ req, studentIds }) => loadSkillpathQuestions({ schoolId: req.schoolId, studentIds })
        },
        sanitizeQuestions: (list) => ({ questions: list, error: null })
    });
    const send = (questionText, studentId = one._id) => service.send({
        req: { schoolId: ids.school, user: {} }, classId: 'c', subjectId: 's', academicYear: '2026-2027', unitKey: 'u', standardId: 'n',
        body: { sendKey: 'k', studentIds: [String(studentId)], practice: [{ questionText: 'Which word is a verb?' }], check: [{ questionText }] }
    });
    await assert.rejects(send('which word is a NOUN ?'), (error) => error.code === 'RESPOND_SEEN_IN_SKILLPATH' && error.details.questions.length === 1);
    assert.equal(started, 0);
    await assert.rejects(send('Which word names a place?'), /must not start/);
    await assert.rejects(send('Which word is a noun?', two._id), /must not start/);
});
