import test from 'node:test';
import assert from 'node:assert/strict';

import { buildClassSummary } from '../services/curriculumLoop/narrative/classSummary.js';
import { buildStudentSummary } from '../services/curriculumLoop/narrative/studentSummary.js';
import {
    lockSentences,
    buildPolishPrompt,
    applyPolished
} from '../services/curriculumLoop/narrative/aiPolish.js';
import { buildParentSheetHtml } from '../services/curriculumLoop/narrative/parentSheet.js';
import { createNarrativeService } from '../services/curriculumLoop/narrativeService.js';

const standards = [
    { id: 's1', code: '5.RL.2', name: 'Determine a theme' },
    { id: 's2', code: '5.RL.1', name: 'Quote accurately' },
    { id: 's3', code: '5.RL.9', name: 'Compare stories' }
];

const students = [
    { id: 'st1', name: 'Layla' },
    { id: 'st2', name: 'Omar' },
    { id: 'st3', name: 'Sara' }
];

const standardSummaries = [
    { standardId: 's1', met: 2, notYet: 1, insufficient: 0, noEvidence: 0, notYetStudentIds: ['st3'] },
    { standardId: 's2', met: 3, notYet: 0, insufficient: 0, noEvidence: 0, notYetStudentIds: [] },
    { standardId: 's3', met: 0, notYet: 0, insufficient: 0, noEvidence: 3, notYetStudentIds: [] }
];

const cell = (studentId, standardId, level) => ({
    studentId,
    standardId,
    level,
    latest: level === 'no_evidence' ? null : { percent: level === 'met' ? 90 : 40, date: '2026-12-02T00:00:00.000Z' },
    evidenceCount: level === 'no_evidence' ? 0 : 1
});

const cells = [
    cell('st1', 's1', 'met'),
    cell('st2', 's1', 'met'),
    cell('st3', 's1', 'not_yet'),
    cell('st1', 's2', 'met'),
    cell('st2', 's2', 'met'),
    cell('st3', 's2', 'met'),
    cell('st1', 's3', 'no_evidence'),
    cell('st2', 's3', 'no_evidence'),
    cell('st3', 's3', 'no_evidence')
];

const support = { rounds: 1, supported: 2, metAfter: 1, still: 1, noNew: 0 };

test('the class summary states exactly the engine counts, in fixed sentences', () => {
    const summary = buildClassSummary({
        lang: 'en',
        unitTitle: 'Unit 3',
        students,
        standards,
        standardSummaries,
        support
    });

    assert.deepEqual(summary.sentences.map((sentence) => sentence.text), [
        'In “Unit 3”, 2 of 3 standards have answers so far.',
        '5.RL.2: 2 of 3 students have met it; 1 is still working on it.',
        '5.RL.1: all 3 students with answers have met it.',
        'Support rounds: 1. Students supported: 2. Met after support: 1. Still working on it: 1. No new answers yet: 0.',
        '1 standard has no answers yet.'
    ]);
    assert.deepEqual(summary.totals, {
        students: 3,
        standards: 3,
        standardsWithAnswers: 2,
        noAnswerStandards: 1,
        insufficientStandards: 0
    });
});

test('the class summary is authored in Arabic, not translated at runtime', () => {
    const summary = buildClassSummary({
        lang: 'ar',
        unitTitle: 'الوحدة 3',
        students,
        standards,
        standardSummaries,
        support
    });

    const text = summary.sentences.map((sentence) => sentence.text).join(' ');
    assert.match(text, /«الوحدة 3»/);
    assert.match(text, /ما زال/);
    assert.match(text, /لا توجد إجابات جديدة بعد/);
    assert.doesNotMatch(text, /still working/i);
});

test('"no new answers" is never written as progress', () => {
    const summary = buildClassSummary({
        lang: 'en',
        unitTitle: 'Unit 3',
        students,
        standards,
        standardSummaries,
        support: { rounds: 1, supported: 2, metAfter: 0, still: 1, noNew: 1 }
    });
    const text = summary.sentences.map((sentence) => sentence.text).join(' ');
    assert.match(text, /No new answers yet: 1\./);
    assert.doesNotMatch(text, /improved|improving|made progress|gained/i);
});

test('the support sentence says when no support round ran', () => {
    const summary = buildClassSummary({
        lang: 'en',
        unitTitle: 'Unit 3',
        students,
        standards,
        standardSummaries,
        support: { rounds: 0, supported: 0, metAfter: 0, still: 0, noNew: 0 }
    });
    assert.ok(summary.sentences.some((sentence) => sentence.text === 'No support rounds ran in this unit yet.'));
});

test('the student summary has strong-in, working-on with honest help, and next step', () => {
    const summary = buildStudentSummary({
        lang: 'en',
        studentId: 'st3',
        standards,
        cells,
        standardSummaries,
        helpLines: [{ standardId: 's1', code: '5.RL.2', text: 'Small-group support in 5.RL.2: still working on it.' }],
        saved: null
    });

    assert.equal(summary.strongIn.text, 'Met: 5.RL.1.');
    assert.equal(summary.workingOn.text, 'Still working on: 5.RL.2.');
    assert.deepEqual(summary.workingOn.help.map((entry) => entry.text), [
        'Small-group support in 5.RL.2: still working on it.'
    ]);
    assert.equal(summary.nextStep.source, 'phrase');
    assert.match(summary.nextStep.text, /5\.RL\.2/);
    assert.doesNotMatch(JSON.stringify(summary), /Layla|Omar|Sara/);
});

test('a teacher-saved next step wins over the phrase bank', () => {
    const summary = buildStudentSummary({
        lang: 'en',
        studentId: 'st2',
        standards,
        cells,
        standardSummaries,
        helpLines: [],
        saved: { nextStep: 'Read for ten minutes each night.', phraseKey: '' }
    });
    assert.equal(summary.nextStep.text, 'Read for ten minutes each night.');
    assert.equal(summary.nextStep.source, 'teacher');
});

test('the AI polish locks standard codes and numbers, then fills them back', () => {
    const sentences = buildClassSummary({
        lang: 'en',
        unitTitle: 'Unit 3',
        students,
        standards,
        standardSummaries,
        support
    }).sentences;
    const locked = lockSentences({
        texts: sentences.map((sentence) => sentence.text),
        codes: standards.map((standard) => standard.code)
    });

    assert.doesNotMatch(locked.template, /5\.RL\.2|5\.RL\.1|5\.RL\.9/);
    assert.doesNotMatch(locked.template.replace(/\{\{[cn]\d+\}\}/g, ''), /\d/);

    const polished = locked.template.replace('have answers so far', 'have recorded answers so far');
    const result = applyPolished({ tokens: locked.tokens, polished });
    assert.match(result.text, /have recorded answers so far/);
    assert.match(result.text, /5\.RL\.2/);
    assert.match(result.text, /2 of 3 standards/);
});

test('the polish prompt carries no student names and no digits', () => {
    const locked = lockSentences({
        texts: ['5.RL.2: 2 of 3 students have met it.'],
        codes: ['5.RL.2']
    });
    const prompt = buildPolishPrompt({ lang: 'en', template: locked.template });
    assert.doesNotMatch(prompt, /Layla|Omar|Sara/);
    assert.doesNotMatch(prompt.replace(/\{\{[cn]\d+\}\}/g, ''), /\d/);
});

test('polished wording with a changed or missing number is rejected', () => {
    const locked = lockSentences({
        texts: ['5.RL.2: 2 of 3 students have met it.'],
        codes: ['5.RL.2']
    });

    assert.throws(
        () => applyPolished({ tokens: locked.tokens, polished: locked.template.replace('{{n2}}', '4') }),
        (error) => error.code === 'NARRATIVE_POLISH_REJECTED'
    );
    assert.throws(
        () => applyPolished({ tokens: locked.tokens, polished: locked.template.replace('{{n1}}', '') }),
        (error) => error.code === 'NARRATIVE_POLISH_REJECTED'
    );
    assert.throws(
        () => applyPolished({ tokens: locked.tokens, polished: `${locked.template} 7` }),
        (error) => error.code === 'NARRATIVE_POLISH_REJECTED'
    );
});

test('polished wording that calls students weak or failed is rejected', () => {
    const locked = lockSentences({ texts: ['5.RL.2: 2 of 3 students have met it.'], codes: ['5.RL.2'] });
    const polished = locked.template.replace('have met it', 'are weak and failed');
    assert.throws(
        () => applyPolished({ tokens: locked.tokens, polished }),
        (error) => error.code === 'NARRATIVE_POLISH_REJECTED'
    );
});

const baseResults = {
    unit: { key: 'u3', title: 'Unit 3' },
    standards,
    students,
    cells,
    standardSummaries,
    evidence: {
        rows: [
            { studentId: 'st1', standardId: 's1', sourceType: 'standards_test', sourceId: 'a1', sourceTitle: 'Theme quiz', date: '2026-12-02T00:00:00.000Z', percent: 90, questions: [] },
            { studentId: 'st3', standardId: 's1', sourceType: 'standards_practice', sourceId: 'a2', sourceTitle: 'Theme practice', date: '2026-12-03T00:00:00.000Z', percent: 40, questions: [] }
        ]
    }
};

const rawCycle = {
    _id: 'c1',
    standard: 's1',
    students: ['st1', 'st3'],
    decision: 'small_group',
    decisionNote: 'staff-only note',
    status: 'open',
    baseline: { at: '2026-12-01T00:00:00.000Z' },
    createdAt: '2026-12-01T00:00:00.000Z'
};

const createFakeStore = (initial = []) => {
    const docs = [...initial];
    return {
        docs,
        async loadForUnit() {
            return {
                classDoc: docs.find((doc) => !doc.student) || null,
                studentDocs: docs.filter((doc) => doc.student)
            };
        },
        async saveClassWording({ text, numbers }) {
            const existing = docs.find((doc) => !doc.student);
            if (existing) {
                existing.text = text;
                existing.numbers = numbers;
                return existing;
            }
            const doc = { text, numbers, student: null, approvedAt: new Date('2026-12-12T00:00:00.000Z') };
            docs.push(doc);
            return doc;
        },
        async saveStudentNextStep({ studentId, nextStep, phraseKey }) {
            let doc = docs.find((entry) => String(entry.student) === String(studentId));
            if (!doc) {
                doc = { student: studentId };
                docs.push(doc);
            }
            doc.nextStep = nextStep;
            doc.phraseKey = phraseKey;
            return doc;
        }
    };
};

const req = {
    schoolId: 'school1',
    school: { name: 'Al Noor School', settings: { branding: { primaryColor: '#0f766e', logoUrl: '' } } },
    user: { _id: 'teacher1', firstName: 'Nadia', lastName: 'Hassan', role: 'teacher', uiPreferences: { academicExcellenceNarrativePolish: true } }
};

const createService = ({ store = createFakeStore(), aiCalls = [], aiReply = '' } = {}) =>
    createNarrativeService({
        resultsLoader: async () => baseResults,
        cyclesLoader: async () => [rawCycle],
        narrativeStore: store,
        assertAccess: async () => {},
        ai: async (prompt) => {
            aiCalls.push(prompt);
            return { text: aiReply };
        },
        now: () => new Date('2026-12-12T10:00:00.000Z')
    });

test('the narrative service builds class and student numbers from the engine only', async () => {
    const service = createService();
    const narrative = await service.getNarrative({
        req,
        classId: 'class1',
        subjectId: 'subject1',
        academicYear: '2026-2027',
        unitKey: 'u3',
        lang: 'en'
    });

    assert.equal(narrative.classSummary.sentences[0].text, 'In “Unit 3”, 2 of 3 standards have answers so far.');
    assert.match(narrative.classSummary.text, /Support rounds: 1\./);
    assert.match(narrative.classSummary.text, /Met after support: 1\./);
    assert.match(narrative.classSummary.text, /Still working on it: 1\./);

    const sara = narrative.students.find((student) => student.studentId === 'st3');
    assert.equal(sara.workingOn.text, 'Still working on: 5.RL.2.');
    assert.equal(sara.workingOn.help[0].text, 'Small-group support in 5.RL.2: still working on it.');
    assert.equal(narrative.students.length, 3);
});

test('a saved next step is returned as the teacher-approved summary', async () => {
    const store = createFakeStore([
        { student: 'st2', nextStep: 'Read for ten minutes each night.', phraseKey: '' }
    ]);
    const service = createService({ store });
    const narrative = await service.getNarrative({
        req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en'
    });
    const omar = narrative.students.find((student) => student.studentId === 'st2');
    assert.equal(omar.nextStep.text, 'Read for ten minutes each night.');
    assert.equal(omar.nextStep.source, 'teacher');
});

test('AI polish is refused while the teacher has not switched it on', async () => {
    const aiCalls = [];
    const service = createService({ aiCalls });
    const offReq = { ...req, user: { ...req.user, uiPreferences: {} } };

    await assert.rejects(
        service.polishClass({
            req: offReq, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en'
        }),
        (error) => error.code === 'NARRATIVE_AI_OFF'
    );
    assert.equal(aiCalls.length, 0);
});

test('AI polish sends placeholders only, then refuses changed numbers', async () => {
    const aiCalls = [];
    const service = createService({ aiCalls, aiReply: 'WRONG {{n2}} AND {{n1}}' });
    await assert.rejects(
        service.polishClass({
            req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en'
        }),
        (error) => error.code === 'NARRATIVE_POLISH_REJECTED'
    );
    assert.equal(aiCalls.length, 1);
    assert.doesNotMatch(aiCalls[0], /Layla|Omar|Sara/);
});

test('the accepted wording is stored once and reused while the numbers match', async () => {
    const store = createFakeStore();
    const service = createService({ store });

    const prepared = await service.polishClass({
        req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en'
    });
    const accepted = await service.acceptClassWording({
        req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en',
        template: prepared.template
    });
    assert.equal(accepted.text, prepared.text);

    const narrative = await service.getNarrative({
        req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en'
    });
    assert.equal(narrative.classSummary.approved.text, accepted.text);
    assert.equal(narrative.classSummary.staleApproved, false);

    const changedService = createNarrativeService({
        resultsLoader: async () => ({
            ...baseResults,
            standardSummaries: standardSummaries.map((summary) => (
                summary.standardId === 's1' ? { ...summary, met: 3, notYet: 0 } : summary
            ))
        }),
        cyclesLoader: async () => [rawCycle],
        narrativeStore: store,
        assertAccess: async () => {},
        ai: async () => ({ text: '' }),
        now: () => new Date('2026-12-12T10:00:00.000Z')
    });
    const stale = await changedService.getNarrative({
        req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en'
    });
    assert.equal(stale.classSummary.staleApproved, true);
    assert.match(stale.classSummary.text, /5\.RL\.2: all 3 students with answers have met it/);
});

test('the parent sheet keeps staff notes and weak/failed wording out, in both languages', async () => {
    const service = createService();
    const sheet = await service.getParentSheet({
        req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'en',
        studentId: 'st3'
    });
    assert.match(sheet.html, /Sara/);
    assert.match(sheet.html, /Still working on/);
    assert.match(sheet.html, /5\.RL\.2/);
    assert.doesNotMatch(sheet.html, /staff-only note/);
    assert.doesNotMatch(sheet.html, /weak|failed/i);

    const arabic = await service.getParentSheet({
        req, classId: 'class1', subjectId: 'subject1', academicYear: '2026-2027', unitKey: 'u3', lang: 'ar',
        studentId: 'st3'
    });
    assert.match(arabic.html, /dir="rtl"/);
    assert.match(arabic.html, /ما زال/);
    assert.doesNotMatch(arabic.html, /ضعيف|راسب/);
});

test('the parent sheet builder escapes authored text', () => {
    const html = buildParentSheetHtml({
        lang: 'en',
        school: { name: 'Al Noor School', settings: { branding: { primaryColor: '#0f766e' } } },
        teacherName: 'Nadia Hassan',
        unitTitle: 'Unit <3>',
        student: { id: 'st1', name: 'Layla <script>' },
        standards: [{ code: '5.RL.2', name: 'Theme & <b>message</b>', level: 'not_yet' }],
        summary: {
            strongIn: { text: 'Met: none.' },
            workingOn: { text: 'Still working on: 5.RL.2.', help: [{ text: 'Small-group support in 5.RL.2: still working on it.' }] },
            nextStep: { text: 'Use <b>short</b> practice.' }
        },
        recentAnswers: [{ date: '2026-12-03T00:00:00.000Z', title: 'Quiz <1>', percent: 40 }],
        generatedAt: new Date('2026-12-12T00:00:00.000Z')
    });
    assert.doesNotMatch(html, /<script>/);
    assert.doesNotMatch(html, /<b>message<\/b>/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /&amp;/);
});
