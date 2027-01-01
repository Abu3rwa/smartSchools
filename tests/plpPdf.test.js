import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import JSZip from 'jszip';
import { exportRecordDocx, printRecordReport } from '../controllers/plpController.js';
import BehaviorSettings from '../models/BehaviorSettings.js';
import PlpAward from '../models/PlpAward.js';
import PlpEvidence from '../models/PlpEvidence.js';
import PlpStudentRecord from '../models/PlpStudentRecord.js';
import { wholeSentences } from '../services/plpPdf/familyModel.js';
import { buildPlpRoundReportDocx } from '../services/plpRoundExportService.js';
import { cssString } from '../services/plpPdf/paper.js';
import { getPdfChoices, makeClassPdf, makeStudentPdf, saveFamilyWords } from '../services/plpPdf/pdfService.js';
import { PLP_REPORT_TEXT } from '../services/plpReportText.js';
import { familyWordsBodySchema, studentPdfBodySchema } from '../validators/studentGrowthValidators.js';
import { createGrowthSchool, refused } from './helpers/growthSchool.js';
import { call, id } from './helpers/memoryDb.js';

const NOW = new Date('2027-02-20T09:00:00Z');
let school;
beforeEach(() => { school?.db.restore(); school = createGrowthSchool(); });
after(() => school.db.restore());

const noResults = async () => new Map();
const noEvents = async () => ({ items: [], total: 0 });
const pdf = (who, { student = 'sami', deps = {}, ...payload } = {}) => makeStudentPdf({
    req: school.as(who), studentId: String(school.ids[student]), now: NOW,
    payload: { kind: 'family', language: 'en', period: 'full_year', ...payload }, deps: { statuses: noResults, loadEvents: noEvents, ...deps }
});
const classPdf = (who, { classId = school.ids.z, deps = {}, ...payload } = {}) => makeClassPdf({
    req: school.as(who), now: NOW, payload: { classId: String(classId), kind: 'family', language: 'en', period: 'full_year', ...payload },
    deps: { statuses: noResults, loadEvents: noEvents, ...deps }
});
const bodyOf = (html) => html.slice(html.indexOf('<body>'));
const recordOf = (name) => school.db.rows(PlpStudentRecord).find((row) => String(row._id) === String(school.ids[name]));

test('the Family PDF never holds anything from the privacy list, even when the data has it', async () => {
    const { ids } = school;
    school.note({ note: 'SHARED kind words.' });
    const hidden = {
        'SECRET-PROBLEM': { type: 'incident', visibility: 'staff' },
        'SECRET-PROBLEM-MARKED-FAMILY': { type: 'incident', visibility: 'family' },
        'SECRET-STAFF': { type: 'observation', visibility: 'staff' },
        'SECRET-UNCHECKED': { reviewStatus: 'needs_review' },
        'SECRET-FROM-PROBLEM': { type: 'observation', behaviorEntry: id() },
        'SECRET-SUPPORT': { type: 'observation', supportCase: id() }
    };
    const secretIds = Object.entries(hidden).map(([note, extra]) => String(school.note({ note: `${note}.`, ...extra })._id));
    school.note({ note: 'SHARED two.', originalNote: 'SECRET-ORIGINAL', aiRationale: 'SECRET-AI' });
    Object.assign(recordOf('record1'), {
        traitScoreEntries: { [ids.kind]: { score: 4.7, overrideReason: 'SECRET-OVERRIDE' } }, scores: { coreTrait: 3.9 }, weightedScore: 4.7,
        awardDecision: 'not_selected', awardDecisionReason: 'SECRET-AWARD-REASON'
    });
    const character = school.goal({
        title: 'Help others', baselineNote: 'I worked alone.', reviewNote: 'SECRET-REVIEW', teacherProgressNote: 'SECRET-PROGRESS', description: 'SECRET-WHY',
        successCriteria: 'SECRET-SUCCESS'
    });
    school.goal({
        title: 'RL.5.2 Find the main idea', goalType: 'academic', linkedTraitCodes: [], linkedSubjectId: ids.english, linkedStandardIds: [ids.skill],
        baselineNote: 'Started with CCSS.ELA-LITERACY.RL.5.1 and W.5.2a.'
    });
    school.task(character, { title: 'Read L.5.1 aloud', teacherFeedback: 'SECRET-FEEDBACK', teacherFollowUpAction: 'SECRET-FOLLOW-UP' });
    school.db.seedRaw(PlpAward, {
        _id: id(), school: ids.school, academicYear: '2026-2027', student: ids.sami, class: ids.z, trait: ids.kind, decision: 'not_selected',
        reason: 'SECRET-NOT-NOW', decidedAt: new Date('2026-10-20'), noteCount: 2
    });
    for (const period of ['round', 'semester_1', 'full_year']) {
        // Ticking a hidden note's id by hand must not show it either.
        for (const noteIds of [undefined, secretIds]) {
            const { html } = await pdf('teacher', { period, noteIds, recordId: String(ids.record1) });
            assert.ok(!html.includes('SECRET'), `${period}: ${html.match(/SECRET[\w-]*/)?.[0]}`);
            assert.ok(!/\b(RL|L|W)\.5\.\d|CCSS/.test(html), `${period}: no standard codes`);
            assert.ok(!/4\.7|3\.9|\/ 5/.test(bodyOf(html)), `${period}: no scores`);
            assert.ok(html.includes('Find the main idea'));
        }
    }
    assert.ok((await pdf('teacher')).html.includes('SHARED kind words.'));
    const { html } = await classPdf('teacher');
    assert.ok(!html.includes('SECRET') && html.includes('SHARED kind words.'));
    const { notes } = await getPdfChoices({ req: school.as('teacher'), studentId: String(ids.sami), period: 'full_year', now: NOW });
    assert.deepEqual(notes.map((row) => row.text).sort(), ['SHARED kind words.', 'SHARED two.']);
});

test('a level comes only from results the family may already see', async () => {
    const { ids } = school;
    school.goal({ title: 'Main idea', goalType: 'academic', linkedSubjectId: ids.english, linkedStandardIds: [ids.skill] });
    const asked = [];
    const statuses = (status) => async (scope) => {
        asked.push(scope);
        return new Map([[String(ids.sami), new Map(status ? [[String(ids.skill), status]] : [])]]);
    };
    const page = async (status) => bodyOf((await pdf('teacher', { period: 'semester_1', deps: { statuses: statuses(status) } })).html);
    assert.match(await page('not_yet'), /is-not_yet[^]*Not yet/);
    assert.match(await page('approaching'), /is-almost[^]*Almost/);
    assert.match(await page('exceeds'), /is-met[^]*Met/);
    assert.doesNotMatch(await page(null), /Not yet|Almost|>Met/);
    assert.equal(asked[0].requested, 'semester_1');
    assert.deepEqual(asked[0].studentIds, [String(ids.sami)]);
    const broken = await pdf('teacher', { deps: { statuses: async () => { throw new Error('offline'); } } });
    assert.ok(broken.html.includes('Main idea'), 'the goal still shows without a level');
});

test('only the homeroom teacher, their supervisor and an admin can make the PDFs', async () => {
    for (const kind of ['family', 'staff']) {
        for (const who of ['teacher', 'supervisor', 'admin']) {
            assert.match((await pdf(who, { kind })).html, /Sami Ali/, `${who} ${kind}`);
            assert.equal((await classPdf(who, { kind })).students, 2, `${who} ${kind} class`);
        }
        for (const who of ['english', 'otherTeacher', 'otherSupervisor']) {
            await assert.rejects(pdf(who, { kind }), refused(403), `${who} ${kind}`);
            await assert.rejects(classPdf(who, { kind }), refused(403), `${who} ${kind} class`);
        }
        await assert.rejects(pdf('foreign', { kind }), refused(404));
        await assert.rejects(classPdf('foreign', { kind }), refused(403));
        await assert.rejects(pdf('admin', { kind, student: 'stranger' }), refused(404));
    }
    for (const who of ['english', 'otherTeacher', 'otherSupervisor']) {
        await assert.rejects(getPdfChoices({ req: school.as(who), studentId: String(school.ids.sami) }), refused(403));
    }
});

test('the teacher\'s two texts save, load and print, and are kept apart from staff notes', async () => {
    const { ids } = school;
    const studentId = String(ids.sami);
    const payload = { recordId: String(ids.record2), message: 'Sami reads with joy.', homeHelp: 'Read together for ten minutes.' };
    await saveFamilyWords({ req: school.as('teacher'), studentId, payload });
    const choices = await getPdfChoices({ req: school.as('teacher'), studentId, now: NOW });
    assert.deepEqual([choices.message, choices.homeHelp, choices.canSave], [payload.message, payload.homeHelp, true]);
    assert.equal(school.db.rows(PlpEvidence).length, 0);
    const { html } = await pdf('teacher');
    assert.ok(html.includes(payload.message) && html.includes(payload.homeHelp));
    const draft = await pdf('teacher', { message: 'A new draft.', homeHelp: '' });
    assert.ok(draft.html.includes('A new draft.') && !draft.html.includes(payload.homeHelp), 'the preview shows what is being written');

    for (const who of ['supervisor', 'english', 'otherTeacher']) await assert.rejects(saveFamilyWords({ req: school.as(who), studentId, payload }), refused(403), who);
    await assert.rejects(saveFamilyWords({ req: school.as('teacher'), studentId, payload: { ...payload, recordId: String(ids.rubaRecord) } }), refused(404));
    recordOf('record2').status = 'locked';
    await assert.rejects(saveFamilyWords({ req: school.as('teacher'), studentId, payload }), refused(409));
    assert.equal((await getPdfChoices({ req: school.as('teacher'), studentId, now: NOW })).canSave, false);
});

test('the texts have their limits, and the record does not carry them unless asked', () => {
    const recordId = String(id());
    assert.equal(familyWordsBodySchema.safeParse({ recordId, message: 'a'.repeat(400), homeHelp: 'b'.repeat(300) }).success, true);
    assert.equal(familyWordsBodySchema.safeParse({ recordId, message: 'a'.repeat(401) }).success, false);
    assert.equal(familyWordsBodySchema.safeParse({ recordId, homeHelp: 'b'.repeat(301) }).success, false);
    assert.equal(studentPdfBodySchema.safeParse({ kind: 'family', period: 'week' }).success, false);
    assert.equal(PlpStudentRecord.schema.path('familyWords').options.select, false);
});

test('the chosen time decides the notes, goals and awards', async () => {
    const { ids } = school;
    school.note({ note: 'Autumn note.', createdAt: new Date('2026-11-01') });
    school.note({ note: 'Spring note.', plpRecord: ids.record2, createdAt: new Date('2027-02-10') });
    school.goal({ title: 'Autumn goal', status: 'completed', updatedAt: new Date('2026-12-01') });
    school.goal({ title: 'Spring goal', plpRecord: ids.record2, createdAt: new Date('2027-02-05'), updatedAt: new Date('2027-02-05') });
    for (const [trait, decidedAt] of [[ids.kind, '2026-11-15'], [ids.brave, '2027-02-15']]) {
        school.db.seedRaw(PlpAward, { _id: id(), school: ids.school, academicYear: '2026-2027', student: ids.sami, class: ids.z, trait, decision: 'selected', decidedAt: new Date(decidedAt) });
    }
    const has = async (period, recordId) => {
        const { html } = await pdf('teacher', { period, recordId });
        return ['Autumn note', 'Spring note', 'Autumn goal', 'Spring goal', '<strong dir="auto">Courage</strong><span>'].map((words) => html.includes(words));
    };
    assert.deepEqual(await has('semester_1'), [true, false, true, false, false]);
    assert.deepEqual(await has('semester_2'), [false, true, false, true, true]);
    assert.deepEqual(await has('round', String(ids.record1)), [true, false, true, false, true]);
    assert.deepEqual(await has('round'), [false, true, false, true, true], 'this round is the newest one');
    assert.deepEqual((await has('full_year')).slice(0, 2), [true, true]);
    const staff = (await pdf('teacher', { kind: 'staff', period: 'semester_1' })).html;
    assert.ok(staff.includes('Autumn note') && !staff.includes('Spring note'));
});

test('the teacher\'s ticks choose the notes, and at most three are shown', async () => {
    const notes = ['One.', 'Two.', 'Three.', 'Four.'].map((note, i) => school.note({ note, createdAt: new Date(2026, 9, 10 + i) }));
    const page = async (noteIds) => bodyOf((await pdf('teacher', { noteIds })).html);
    const shown = (body) => ['One.', 'Two.', 'Three.', 'Four.'].filter((text) => body.includes(`>${text}<`));
    assert.deepEqual(shown(await page()), ['Two.', 'Three.', 'Four.']);
    const one = await page([String(notes[0]._id)]);
    assert.deepEqual(shown(one), ['One.']);
    assert.match(one, /4 shared notes/, 'the strength still counts every shared note');
});

test('a student with nothing yet gets a friendly PDF in both versions', async () => {
    const family = bodyOf((await pdf('teacher', { student: 'hala' })).html);
    assert.match(family, /Hala Ali/);
    assert.match(family, /There is nothing to show here yet/);
    assert.doesNotMatch(family, /My strengths|My awards|My tasks|From my teacher|undefined|null|NaN/);
    const staff = bodyOf((await pdf('teacher', { student: 'hala', kind: 'staff' })).html);
    assert.match(staff, /Nothing has been recorded for this student yet/);
    assert.doesNotMatch(staff, /undefined|null|NaN/);
});

test('very long notes keep whole sentences, and one that cannot fit is reported to the teacher', async () => {
    const sentence = 'Sami shared his book with a friend who had none. ';
    const long = school.note({ note: sentence.repeat(20).trim() });
    const endless = school.note({ note: 'word '.repeat(190).trim() });
    const { html, notShown } = await pdf('teacher', { noteIds: [String(long._id), String(endless._id)] });
    const printed = bodyOf(html).match(/<p dir="auto">(Sami shared[^<]*)<\/p>/)[1];
    assert.ok(printed.length <= 320 && printed.endsWith('none.'));
    assert.ok(!html.includes('word word'));
    assert.equal(notShown, 1);
    const choices = await getPdfChoices({ req: school.as('teacher'), studentId: String(school.ids.sami), period: 'full_year', now: NOW });
    assert.deepEqual(choices.notes.map((row) => row.isTooLong).sort(), [false, true]);
    const staff = (await pdf('teacher', { kind: 'staff' })).html;
    assert.ok(staff.includes('word word') && staff.includes(sentence.repeat(20).trim()), 'the staff version prints every word');
    assert.equal(wholeSentences('هذه جملة أولى. وهذه جملة ثانية طويلة.', 20, 'ar'), 'هذه جملة أولى.');
});

test('a full plan gets smaller letters, so it stays on two pages', async () => {
    const words = 'I can do one small thing each day. '.repeat(11).trim();
    const goal = { title: words.slice(0, 200), baselineNote: words.slice(0, 199), milestones: [{ title: words.slice(0, 200), status: 'pending' }] };
    assert.doesNotMatch(bodyOf((await pdf('teacher')).html), /is-full/);
    school.goal(goal);
    school.goal({ ...goal, goalType: 'academic', linkedSubjectId: school.ids.english });
    assert.match(bodyOf((await pdf('teacher', { message: words.slice(0, 400) })).html), /class="page is-full"/);
});

test('everything typed is escaped, in the page and in its styles', async () => {
    const attack = '<script>alert(1)</script><img src=x onerror="x">';
    school.note({ note: attack });
    const goal = school.goal({ title: attack, baselineNote: attack });
    school.task(goal, { title: attack, studentCompletionNote: attack, status: 'submitted_by_student' });
    for (const kind of ['family', 'staff']) {
        const { html } = await pdf('teacher', { kind, message: attack, homeHelp: attack });
        assert.doesNotMatch(html, /<script|<img/, kind);
        assert.ok(html.includes('&lt;script&gt;'), kind);
        assert.ok(html.includes('AMLY &lt;School&gt;'), kind);
    }
    assert.equal(cssString('a"}</style>'), '"a\\22 \\7d \\3c \\2f style\\3e "');
});

test('the Arabic PDFs read right to left, keep the teacher\'s own words and never say PLP alone', async () => {
    school.note({ note: 'Sami helped a friend.' });
    school.goal();
    for (const kind of ['family', 'staff']) {
        const { html } = await pdf('teacher', { kind, language: 'ar' });
        assert.match(html, /<html lang="ar" dir="rtl">/);
        assert.ok(html.includes('خطة التعلم الشخصية') && html.includes('Sami helped a friend.'), kind);
        assert.doesNotMatch(bodyOf(html), /My strengths|Trait scores|Goals and tasks|\bPLP\b/, kind);
        assert.doesNotMatch(bodyOf((await pdf('teacher', { kind })).html), /\bPLP\b/, kind);
    }
});

test('both languages have the same words to fill in', () => {
    const shape = (value) => (typeof value === 'string'
        ? (value.match(/\{\w+\}/g) || []).sort().join()
        : Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, shape(entry)])));
    assert.deepEqual(shape(PLP_REPORT_TEXT.ar), shape(PLP_REPORT_TEXT.en));
});

test('the Staff PDF says "Staff only" on every page and shows who can read each note', async () => {
    const { ids } = school;
    school.note({ note: 'For all.' });
    school.note({ note: 'For staff.', type: 'observation', visibility: 'staff' });
    school.note({ note: 'A problem.', type: 'incident', visibility: 'staff' });
    const goal = school.goal({ reviewNote: 'Talk again in May.' });
    school.task(goal, { title: 'Late one', dueDate: new Date('2026-10-20'), teacherFeedback: 'Start early.' });
    recordOf('record1').traitScoreEntries = { [ids.kind]: { score: 4.5 } };
    school.db.seedRaw(BehaviorSettings, { _id: id(), school: ids.school, enabled: true });
    const loadEvents = async () => ({ items: [{
        _id: id(), source: 'record', student: { _id: ids.sami, firstName: 'Sami', lastName: 'Ali' }, category: 'disruptive', severity: 'low', description: 'Called out.',
        incidentDate: new Date('2026-10-12'), followUpAction: 'Talk with Sami', followUpCompletedAt: new Date('2026-10-14'), communication: { status: 'recorded', method: 'phone' }
    }] });
    const { html } = await pdf('teacher', { kind: 'staff', deps: { loadEvents } });
    assert.match(html, /<thead><tr><td><div class="staff-only">[^]*?Staff only\. Do not give this to families\./, 'the head of the sheet prints again on every page');
    const body = bodyOf(html);
    assert.match(body, /For all\.[^]*?Who can read it: Staff and family/);
    assert.match(body, /For staff\.<\/p>\s*<p class="small" dir="auto">Who can read it: Staff only/);
    for (const words of ['A problem.', '4.5 / 5', 'Talk again in May.', 'Late one', 'Start early.', 'Late tasks: 1', 'Called out.', 'Talk with Sami', 'Contact recorded, by phone']) {
        assert.ok(body.includes(words), words);
    }
});

test('the class PDF holds every student on new pages and counts who has no comment', async () => {
    const { ids, people } = school;
    school.db.seedRaw(PlpStudentRecord, {
        _id: id(), school: ids.school, academicYear: '2026-2027', month: 2, theme: 'hope', teacher: people.teacher._id, class: ids.z, student: ids.hala, cycle: ids.round2,
        status: 'in_progress', createdAt: new Date('2027-02-01'), familyWords: { message: 'Hala asks good questions.' }
    });
    const family = await classPdf('teacher', { period: 'round' });
    assert.deepEqual([family.students, family.withoutComment], [2, ['Sami Ali']]);
    const body = bodyOf(family.html);
    assert.equal(body.match(/<div class="page">/g).length, 4, 'two pages for each student');
    assert.ok(body.includes('Hala asks good questions.') && !body.includes('Ruba'));
    const staff = bodyOf((await classPdf('teacher', { kind: 'staff' })).html);
    assert.equal(staff.match(/class="sheet"/g).length, 2);
});

test('the class PDF reads the class in groups, not one student at a time', async () => {
    const count = async () => {
        let queries = 0;
        const real = PlpEvidence.find;
        PlpEvidence.find = (...args) => { queries += 1; return real(...args); };
        try { await classPdf('teacher'); } finally { PlpEvidence.find = real; }
        return queries;
    };
    assert.equal(await count(), 1);
});

test('a note that names a classmate is pointed out to the teacher', async () => {
    school.note({ note: 'Sami helped Hala with her bag.' });
    school.note({ note: 'Sami read a poem.' });
    const { notes } = await getPdfChoices({ req: school.as('teacher'), studentId: String(school.ids.sami), period: 'full_year', now: NOW });
    assert.deepEqual(Object.fromEntries(notes.map((row) => [row.text, row.names])), { 'Sami helped Hala with her bag.': ['Hala Ali'], 'Sami read a poem.': [] });
});

test('the Word file, the round files and the old print page say "Staff only" on every page', async () => {
    const { ids } = school;
    const headerOf = async (buffer) => {
        const zip = await JSZip.loadAsync(buffer);
        const names = Object.keys(zip.files).filter((name) => /word\/header\d*\.xml/.test(name));
        return (await Promise.all(names.map((name) => zip.file(name).async('string')))).join('');
    };
    const ask = (handler) => call(handler, { ...school.as('teacher'), params: { id: String(ids.record1) } });
    assert.match(await headerOf((await ask(exportRecordDocx)).body), /Staff only/);
    assert.match(await headerOf(await buildPlpRoundReportDocx({ record: recordOf('record1'), goals: [], tasks: [] })), /Staff only/);
    const printed = String((await ask(printRecordReport)).body);
    assert.match(printed, /<thead>[^]*?Staff only/);
    assert.match(printed, /@page\{size:A4;margin:10mm 12mm 15mm;\}/);
});
