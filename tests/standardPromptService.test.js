import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildStandardPrompt,
    createStandardPromptService
} from '../services/curriculumLoop/standardPromptService.js';

const STANDARD_ID = '64b000000000000000000001';
const lean = (value) => ({ select: () => ({ lean: async () => value }) });

const results = {
    standards: [{ id: STANDARD_ID, code: 'RL.5.2', name: 'Theme' }],
    standardSummaries: [{
        standardId: STANDARD_ID,
        notYetStudentIds: ['s1', 's2'],
        approachingStudentIds: ['s3'],
        mostMissed: [{ questionKey: 'q1', questionText: 'What is the theme of the story about the fox?', missed: 2, answered: 2 }],
        approachingMostMissed: []
    }],
    cells: [
        { studentId: 's1', standardId: STANDARD_ID, teachingStatus: { rule: { state: 'scored', status: 'not_yet', scale4: 1.2, percent: 30 } } },
        { studentId: 's2', standardId: STANDARD_ID, teachingStatus: { rule: { state: 'scored', status: 'not_yet', scale4: 1.6, percent: 40 } } },
        { studentId: 's3', standardId: STANDARD_ID, teachingStatus: { rule: { state: 'scored', status: 'approaching', scale4: 2.4, percent: 60 } } }
    ]
};

const makeService = (overrides = {}) => createStandardPromptService({
    resultsService: {
        getUnitResults: async () => results,
        getClassResults: async () => results
    },
    models: {
        Standard: { findOne: () => lean({ code: 'RL.5.2', name: 'Theme', description: 'Determine a theme of a story.' }) },
        Class: { findById: () => lean({ grade: '5' }) },
        Subject: { findById: () => lean({ name: 'English Language Arts' }) },
        PracticeAttempt: { find: () => ({ select: () => ({ lean: async () => [] }) }) }
    },
    shuffle: (list) => list,
    now: () => new Date('2026-12-17T10:00:00Z'),
    ...overrides
});

const req = { schoolId: 'school-1' };

test('the Not yet prompt names the standard, uses refs only and lists the most-missed questions', async () => {
    const { prompt, studentCount } = await makeService().getPrompt({
        req, classId: 'c', subjectId: 'sub', unitKey: 'u1', standardId: STANDARD_ID, kind: 'full_pack'
    });
    assert.equal(studentCount, 2);
    assert.match(prompt, /RL\.5\.2/);
    assert.match(prompt, /Determine a theme of a story\./);
    assert.match(prompt, /Student 1: Not yet, 1\.20 of 4 \(30%\)/);
    assert.match(prompt, /What is the theme of the story about the fox\?/);
    assert.match(prompt, /Never copy or reword the questions listed above/);
    assert.match(prompt, /Never mention a test, exam or assessment/);
    assert.match(prompt, /Google Drive/);
    assert.match(prompt, /English Language Arts/);
    assert.doesNotMatch(prompt, /s1|s2/);
});

test('the Approaching prompt takes the Approaching group', async () => {
    const { prompt, studentCount, group } = await makeService().getPrompt({
        req, classId: 'c', subjectId: 'sub', unitKey: 'u1', standardId: STANDARD_ID, group: 'approaching', kind: 'google_form'
    });
    assert.equal(group, 'approaching');
    assert.equal(studentCount, 1);
    assert.match(prompt, /close to meeting this standard/);
    assert.match(prompt, /GOOGLE FORM QUIZ/);
    assert.doesNotMatch(prompt, /LIVE LESSON/);
});

test('class-wide prompts request evidence rows without sharing unverified assessment text', async () => {
    let received;
    const evidence = {
        ...results,
        teachingStatus: { enabled: true },
        evidence: { rows: [{
            studentId: 's1', standardId: STANDARD_ID, sourceType: 'google_form',
            sourceId: 'f1', questions: [{
                questionKey: 'q1', questionText: 'Private student name: Example Person',
                isCorrect: false, chosenOption: 'B', correctAnswer: 'A',
                options: [{ label: 'A', text: 'private@example.test' }, { label: 'B', text: 'Private answer' }]
            }]
        }] }
    };
    const service = makeService({
        resultsService: { getClassResults: async (args) => { received = args; return evidence; } }
    });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', standardId: STANDARD_ID });
    assert.equal(received.includeEvidenceRows, true);
    assert.match(prompt, /Right: 0 of 1 answers/);
    assert.match(prompt, /wording.*withheld for privacy/i);
    assert.match(prompt, /without inventing group-specific mistakes/);
    assert.doesNotMatch(prompt, /Example Person|private@example\.test|Private answer/);
});

test('new-scoring unit prompts include all question counts without free-text fallback', async () => {
    const questions = Array.from({ length: 13 }, (_, index) => ({
        questionKey: `q${index}`, questionText: `Private question ${index}`,
        correctAnswer: 'Private answer', isCorrect: index !== 12, chosenOption: 'typed personal data'
    }));
    const withEvidence = {
        ...results,
        teachingStatus: { enabled: true },
        evidence: { rows: [{ studentId: 's1', standardId: STANDARD_ID,
            sourceType: 'google_form', sourceId: 'f1', sourceTitle: 'Private title', questions }] }
    };
    const service = makeService({ resultsService: { getUnitResults: async () => withEvidence } });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', unitKey: 'u1', standardId: STANDARD_ID });
    assert.equal((prompt.match(/Right: [01] of 1 answers/g) || []).length, 13);
    assert.doesNotMatch(prompt, /Private question|Private answer|Private title|typed personal data/);
});

test('new-scoring prompts never fall back to unverified most-missed wording', async () => {
    const noRows = { ...results, teachingStatus: { enabled: true }, evidence: { rows: [] } };
    const service = makeService({ resultsService: { getClassResults: async () => noRows } });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', standardId: STANDARD_ID });
    assert.doesNotMatch(prompt, /story about the fox/);
    assert.match(prompt, /No question-level results were recorded/);
});

test('class-wide prompts preserve the legacy fallback when new scoring is disabled', async () => {
    const legacy = {
        ...results,
        teachingStatus: { enabled: false },
        evidence: { rows: [{
            studentId: 's1', standardId: STANDARD_ID, sourceType: 'google_form',
            sourceId: 'f1', questions: [{ questionKey: 'q1', questionText: 'New evidence detail', isCorrect: false }]
        }] }
    };
    const service = makeService({
        resultsService: { getClassResults: async () => legacy }
    });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', standardId: STANDARD_ID });
    assert.match(prompt, /What is the theme of the story about the fox\?/);
    assert.doesNotMatch(prompt, /New evidence detail/);
});

test('an empty group is refused', async () => {
    const empty = {
        ...results,
        standardSummaries: [{ ...results.standardSummaries[0], approachingStudentIds: [] }]
    };
    const service = makeService({
        resultsService: { getUnitResults: async () => empty, getClassResults: async () => empty }
    });
    await assert.rejects(
        () => service.getPrompt({ req, classId: 'c', subjectId: 'sub', unitKey: 'u1', standardId: STANDARD_ID, group: 'approaching' }),
        (error) => error.code === 'STANDARD_PROMPT_NO_STUDENTS'
    );
});

test('each kind asks only for its own format', () => {
    const base = { standard: { code: 'RL.5.2' }, studentLines: ['S1: Not yet'] };
    assert.match(buildStandardPrompt({ ...base, kind: 'in_app' }), /question_type,question_text/);
    assert.match(buildStandardPrompt({ ...base, kind: 'study_guide' }), /STUDY GUIDE PDF/);
    assert.match(buildStandardPrompt({ ...base, kind: 'live_lesson' }), /LIVE LESSON/);
    const full = buildStandardPrompt({ ...base, kind: 'full_pack' });
    for (const part of [/LIVE LESSON/, /STUDY GUIDE PDF/, /GOOGLE FORM QUIZ/, /IN-APP ASSESSMENT/]) {
        assert.match(full, part);
    }
});

test('the prompt never holds student names, emails or ids, and lists every answer', async () => {
    const studentIds = ['65f0000000000000000000a1', '65f0000000000000000000a2'];
    const rows = [
        { studentId: studentIds[0], standardId: STANDARD_ID, sourceType: 'google_form', sourceId: 'f1', sourceTitle: 'Theme quiz',
            studentName: 'Yousef Ahmed', studentEmail: 'yousef@school.org',
            questions: [{ questionKey: 'q1', questionText: 'Which sentence states the theme?', isCorrect: false, chosenOption: 'B',
                correctAnswer: 'A', options: [{ label: 'A', text: 'Kindness wins' }, { label: 'B', text: 'The fox ran' }] }] },
        { studentId: studentIds[1], standardId: STANDARD_ID, sourceType: 'google_form', sourceId: 'f1', sourceTitle: 'Theme quiz',
            studentName: 'Mariam Ali', studentEmail: 'mariam@school.org',
            questions: [{ questionKey: 'q1', questionText: 'Which sentence states the theme?', isCorrect: true, chosenOption: 'A',
                correctAnswer: 'A', options: [{ label: 'A', text: 'Kindness wins' }, { label: 'B', text: 'The fox ran' }] }] }
    ];
    const named = {
        ...results,
        standardSummaries: [{ ...results.standardSummaries[0], notYetStudentIds: studentIds }],
        cells: studentIds.map((studentId) => ({ studentId, studentName: 'Yousef Ahmed', standardId: STANDARD_ID,
            teachingStatus: { rule: { state: 'scored', status: 'not_yet', scale4: 1.2, percent: 30 } } })),
        students: [{ id: studentIds[0], name: 'Yousef Ahmed', email: 'yousef@school.org' }],
        evidence: { rows }
    };
    const service = createStandardPromptService({
        resultsService: { getUnitResults: async () => named, getClassResults: async () => named },
        models: {
            Standard: { findOne: () => lean({ code: 'RL.5.2', name: 'Theme', description: 'Determine a theme of a story.' }) },
            Class: { findById: () => lean({ grade: '5' }) },
            Subject: { findById: () => lean({ name: 'English Language Arts' }) },
            PracticeAttempt: { find: () => ({ select: () => ({ lean: async () => [] }) }) }
        },
        shuffle: (list) => list,
        now: () => new Date('2026-12-17T10:00:00Z')
    });
    const { prompt } = await service.getPrompt({ req: {}, classId: 'c', subjectId: 's', unitKey: 'u1',
        standardId: STANDARD_ID, group: 'not_yet', kind: 'full_pack', lang: 'en' });
    for (const secret of ['Yousef', 'Mariam', 'Ahmed', '@school.org', ...studentIds]) {
        assert.equal(prompt.includes(secret), false, `prompt leaked ${secret}`);
    }
    assert.match(prompt, /Student 1/);
    assert.match(prompt, /Student 2/);
    assert.match(prompt, /Correct answer: A\. Kindness wins/);
    assert.match(prompt, /Right: 1 of 2 answers/);
    assert.match(prompt, /"B\. The fox ran" \(1\)/);
});
