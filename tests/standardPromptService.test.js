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

test('class-wide prompts use evidence rows and keep question wording and answers, minus personal details', async () => {
    let received;
    const evidence = {
        ...results,
        teachingStatus: { enabled: true },
        students: [{ id: 's1', name: 'Example Person' }],
        evidence: { rows: [{
            studentId: 's1', standardId: STANDARD_ID, sourceType: 'google_form',
            sourceId: 'f1', sourceTitle: 'Theme check', questions: [{
                questionKey: 'q1', questionText: 'Why does Example Person share the bread?',
                isCorrect: false, chosenOption: 'B', correctAnswer: 'A',
                options: [{ label: 'A', text: 'To show kindness, write to private@example.test' }, { label: 'B', text: 'Because he is hungry' }]
            }]
        }] }
    };
    const service = makeService({
        resultsService: { getClassResults: async (args) => { received = args; return evidence; } }
    });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', standardId: STANDARD_ID });
    assert.equal(received.includeEvidenceRows, true);
    assert.match(prompt, /Why does \[name\] share the bread\?/);
    assert.match(prompt, /Correct answer: A\. To show kindness, write to \[email removed\]/);
    assert.match(prompt, /"B\. Because he is hungry" \(1\)/);
    assert.match(prompt, /Right: 0 of 1 answers/);
    assert.match(prompt, /aimed at what these students missed most/);
    assert.doesNotMatch(prompt, /Example Person|private@example\.test/);
});

test('unit prompts list only missed questions, ten at most, and never quote typed answers', async () => {
    const questions = Array.from({ length: 14 }, (_, index) => ({
        questionKey: `q${index}`, questionText: `Question about theme ${index}`,
        correctAnswer: 'Kindness', isCorrect: index >= 12, chosenOption: 'typed personal data'
    }));
    const withEvidence = {
        ...results,
        teachingStatus: { enabled: true },
        evidence: { rows: [{ studentId: 's1', standardId: STANDARD_ID,
            sourceType: 'google_form', sourceId: 'f1', sourceTitle: 'Theme quiz', questions }] }
    };
    const service = makeService({ resultsService: { getUnitResults: async () => withEvidence } });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', unitKey: 'u1', standardId: STANDARD_ID });
    assert.equal((prompt.match(/Right: 0 of 1 answers/g) || []).length, 10);
    assert.match(prompt, /\(2 more missed questions are left out/);
    assert.doesNotMatch(prompt, /Question about theme 1[23]\b/);
    assert.match(prompt, /Other wrong answers \(typed by students, wording not shared\): 1/);
    assert.doesNotMatch(prompt, /typed personal data/);
});

test('prompts fall back to the most-missed list when no question rows exist', async () => {
    const noRows = { ...results, teachingStatus: { enabled: true }, evidence: { rows: [] } };
    const service = makeService({ resultsService: { getClassResults: async () => noRows } });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', standardId: STANDARD_ID });
    assert.match(prompt, /story about the fox/);
});

test('class-wide prompts use the evidence rows with new scoring off too', async () => {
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
    assert.match(prompt, /New evidence detail/);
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

test('each kind asks the teacher first, with tap-to-choose options, before making anything', () => {
    const base = { standard: { code: 'RL.5.2' }, studentLines: ['Student 1: Not yet'] };
    const lesson = buildStandardPrompt({ ...base, kind: 'live_lesson' });
    assert.match(lesson, /BEFORE YOU MAKE ANYTHING, ASK ME FIRST/);
    assert.match(lesson, /How many teaching slides for the live lesson\? Choices: 6, 8, 10, 12, Other/);
    assert.match(lesson, /Do you also want a study guide PDF\? Choices: Yes, No/);
    assert.match(lesson, /clickable choices I can tap/);
    assert.match(lesson, /Don't create any file until I have answered/);
    assert.doesNotMatch(lesson, /How many questions for the Google Form/);
    assert.doesNotMatch(lesson, /\b10 new questions\b|8 to 12 slides/);
    const form = buildStandardPrompt({ ...base, kind: 'google_form' });
    assert.match(form, /How many questions for the Google Form quiz\? Choices: 5, 8, 10, 15, Other/);
    assert.match(form, /never Short answer or Paragraph/);
    const inApp = buildStandardPrompt({ ...base, kind: 'in_app' });
    assert.match(inApp, /How many questions for the in-app quiz\?/);
    const guide = buildStandardPrompt({ ...base, kind: 'study_guide' });
    assert.match(guide, /How many practice items in the study guide\?/);
    assert.doesNotMatch(guide, /Do you also want a study guide PDF/);
    const full = buildStandardPrompt({ ...base, kind: 'full_pack' });
    for (const ask of [/teaching slides/, /Google Form quiz\? Choices/, /in-app quiz\? Choices/, /study guide PDF\? Choices: Yes, No/]) {
        assert.match(full, ask);
    }
});

const KINDS = ['full_pack', 'live_lesson', 'google_form', 'in_app', 'study_guide'];

test('no kind puts the standard code in student files', () => {
    for (const kind of KINDS) {
        const prompt = buildStandardPrompt({ standard: { code: 'RL.5.2', name: 'RL.5.2: Theme' }, kind });
        assert.match(prompt, /Skill: Theme\n/);
        assert.match(prompt, /Never show a standard code in anything students will see/);
        assert.match(prompt, /Name each file "<short title> - /);
        assert.doesNotMatch(prompt, /Tag everything with the standard|RL\.5\.2 in the form title|\{\{\s*student/);
    }
});

test('live lesson notes keep the code on the line the app reads', () => {
    const prompt = buildStandardPrompt({ standard: { code: 'RL.5.2', name: 'Theme' }, kind: 'live_lesson' });
    assert.match(prompt, /speaker notes of every question slide.*"Standard: RL\.5\.2"/);
});

test('the skill falls back to the standard text when the name is only a code', () => {
    const standard = { code: 'RL.5.2', name: 'RL.5.2' };
    assert.match(buildStandardPrompt({ standard: { ...standard, description: 'Find the theme.' } }), /Skill: Find the theme\./);
    assert.match(buildStandardPrompt({ standard }), /Skill: this skill\n/);
});

test('the study guide asks for a name line, colour code, class level and separate key', () => {
    const prompt = buildStandardPrompt({ standard: { code: 'RL.5.2', name: 'Theme' }, kind: 'study_guide' });
    for (const part of [/"Name: _+" and "Date: _+"/, /Colour code:/, /Never use colour alone/, /Fonts and printing:/,
        /Reading skill:/, /Writing skill:/, /Write for the grade above/, /A SEPARATE ANSWER KEY PDF/]) {
        assert.match(prompt, part);
    }
    assert.doesNotMatch(prompt, /conjunction/i);
});

test('stored filler questions are left out and real missed questions stay', async () => {
    const wrong = (questionKey, questionText) => ({ questionKey, questionText, isCorrect: false });
    const withFiller = {
        ...results,
        evidence: { rows: [{ studentId: 's1', standardId: STANDARD_ID, sourceType: 'google_form', sourceId: 'f1',
            sourceTitle: 'RL.5.2 : Theme quiz', questions: [
                wrong('q1', 'Which option best matches the key idea in RL.5.2: Theme?'),
                wrong('q2', 'What does the fox learn?'),
                { questionKey: 'q3', questionNumber: 3, isCorrect: false }
            ] }] }
    };
    const service = makeService({ resultsService: { getClassResults: async () => withFiller } });
    const { prompt } = await service.getPrompt({ req, classId: 'c', subjectId: 'sub', standardId: STANDARD_ID });
    assert.match(prompt, /What does the fox learn\?/);
    assert.match(prompt, /Question 3 of "Theme quiz" \(wording not recorded\)/);
    assert.match(prompt, /From: Theme quiz\n/);
    assert.doesNotMatch(prompt, /best matches the key idea/);
});

test('filler is also left out of both fallback lists', async () => {
    const stock = 'Choose the best evidence-based interpretation of RL.5.2: Theme.';
    const onlyFallback = { ...results, standardSummaries: [{ ...results.standardSummaries[0], mostMissed: [
        { questionKey: 'q1', questionText: stock, missed: 2, answered: 2 },
        ...results.standardSummaries[0].mostMissed
    ] }] };
    const base = makeService({ resultsService: { getClassResults: async () => onlyFallback }, models: {
        Standard: { findOne: () => lean({ code: 'RL.5.2', name: 'Theme' }) },
        Class: { findById: () => lean({ grade: '5' }) },
        Subject: { findById: () => lean({ name: 'English Language Arts' }) },
        PracticeAttempt: { find: () => lean([stock, 'What changes the fox?'].map((questionText) => ({
            student: 's1', questionText, correctAnswer: 'A', isCorrect: false
        }))) }
    } });
    const { prompt } = await base.getPrompt({ req, classId: 'c', subjectId: 'sub', standardId: STANDARD_ID });
    assert.match(prompt, /story about the fox/);
    assert.match(prompt, /What changes the fox\?/);
    assert.doesNotMatch(prompt, /evidence-based interpretation/);
});
