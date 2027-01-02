import test from 'node:test';
import assert from 'node:assert/strict';
import GameAttempt from '../models/GameAttempt.js';
import GameSession from '../models/GameSession.js';
import { createRespondService } from '../services/curriculumLoop/respondService.js';
import { createSupportPackService } from '../services/curriculumLoop/supportPackService.js';
import { createUnitResultsService } from '../services/curriculumLoop/unitResultsService.js';
import { explainScoreCell, scoreCell } from '../services/curriculumLoop/decisions/scoreCell.js';
import {
    normalizeTeachingStatusSettings, resolveTeachingStatusSettings, validateTeachingStatusUpdate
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
const SCORING = normalizeTeachingStatusSettings({ useNewScoring: true });
// What a school could have saved while practice could still be counted.
const OLD_SAVED = { useNewScoring: true, basic: { sources: { skillpath: true } }, advanced: { sourceWeights: { skillpath: 2 } } };
const REAL = [work('quiz', day(10), 6, 10), work('lesson', day(5), 5, 10, { sourceType: 'live_lesson', category: null })];
const score = (rows, config, skillpath) => scoreCell(rows, config, { now: NOW, skillpath });

/* ---------------- the setting ---------------- */

test('a saved choice to count SkillPath is ignored, and cannot be saved again', () => {
    const read = normalizeTeachingStatusSettings(OLD_SAVED);
    assert.equal('skillpath' in read.basic.sources, false);
    assert.equal('skillpath' in read.advanced.sourceWeights, false);
    assert.throws(() => validateTeachingStatusUpdate({ basic: { sources: { skillpath: true } } }));
    assert.throws(() => validateTeachingStatusUpdate({ advanced: { sourceWeights: { skillpath: 1 } } }));
});

/* ---------------- the score ---------------- */

test('practice never moves a score, and alone gives no status', () => {
    const config = normalizeTeachingStatusSettings(OLD_SAVED);
    const before = score(REAL, SCORING);
    assert.deepEqual(score(REAL, config, practice(200, 200)), before);
    assert.equal(explainScoreCell(REAL, config, { now: NOW }).sources.length, 2);
    const alone = score([], config, practice(200, 200));
    assert.equal(alone.state, 'not_counted');
    assert.equal(alone.status, null);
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

test('every status and report level is the same before and after 200 answers', async () => {
    for (const config of [{}, { useNewScoring: true }, OLD_SAVED]) {
        school.reset();
        const before = await grid(config);
        assert.equal(before.cells[0].skillpath, undefined);
        seedAnswers();
        const after = await grid(config);
        assert.deepEqual(after.cells[0].skillpath, { answered: 200, right: 200, rightFirstTime: 100 });
        assert.deepEqual(withoutPractice(after), withoutPractice(before));
    }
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

test('the support pack takes its questions the same way, whatever a student met in SkillPath', async () => {
    seeSession(pool(1, 8).map((question) => question.questionText));
    const { make, made } = packService(pool(1, 9));
    await make();
    const [practiceItem, check] = made.map((payload) => payload.importedQuestions.map((question) => Number(question.questionText.match(/\d+/)[0])));
    assert.deepEqual(practiceItem, [1, 2, 3]);
    assert.deepEqual(check, [4, 5, 6]);
});

test('Give practice accepts a quick check question a student has met in SkillPath', async () => {
    seeSession(['Which word is a noun?']);
    const service = createRespondService({
        models: { ReteachCycle: { findOne: async () => null } },
        rounds: { createCycle: async () => { throw new Error('round started'); } },
        assertAccess: async () => {},
        materials: {
            loadStandardContext: async () => ({ standard: { code: 'DEMO.5.N.1' }, classDoc: {} }),
            listStudentsAtLimit: async () => [],
            resolvePackTeacher: async () => ids.teacher
        },
        sanitizeQuestions: (list) => ({ questions: list, error: null })
    });
    await assert.rejects(service.send({
        req: { schoolId: ids.school, user: {} }, classId: 'c', subjectId: 's', academicYear: '2026-2027', unitKey: 'u', standardId: 'n',
        body: { sendKey: 'k', studentIds: [String(one._id)], practice: [{ questionText: 'Which word is a verb?' }], check: [{ questionText: 'Which word is a noun?' }] }
    }), /round started/);
});
