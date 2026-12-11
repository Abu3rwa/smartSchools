import test from 'node:test';
import assert from 'node:assert/strict';

import aiService from '../services/aiservice.js';
import { TEACHER_TOKEN, fillTeacherTokens } from '../services/aiPromptSafety.js';

const studentData = {
    _id: 'eeeeeeeeeeeeeeeeeeeeeeee',
    firstName: 'Ali',
    lastName: 'Nour',
    gender: 'male',
    currentClass: { grade: '5' },
    academicYear: '2026-2027'
};

const teacher = { firstName: 'Sara', lastName: 'Karam' };

const grade = (overrides = {}) => ({
    marks: 8,
    maxMarks: 10,
    subject: { name: 'Math' },
    gradeType: 'quiz',
    date: new Date('2026-11-05'),
    ...overrides
});

const buildPrompt = (grades) => aiService.constructAdvancedPrompt({
    studentData,
    grades,
    period: 'November 2026',
    teacher,
    language: 'english',
    requestedLanguages: ['en'],
    reportType: 'monthly',
    dateRange: { startDate: new Date('2026-11-01'), endDate: new Date('2026-11-30') }
});

/* ------------------------------------------------------------------ */
/* F1 — a missing grade list must never become a 0% average           */
/* ------------------------------------------------------------------ */

test('the prompt states no overall average when there are no grades', () => {
    const prompt = buildPrompt([]);
    assert.equal(/Overall average/i.test(prompt), false, prompt);
    assert.equal(/Subjects:/i.test(prompt), false, prompt);
});

test('the prompt states the overall average when grades exist', () => {
    const prompt = buildPrompt([grade(), grade({ marks: 6, maxMarks: 10 })]);
    assert.match(prompt, /Overall average: 70%/);
    assert.match(prompt, /Subjects: Math/);
});

/* ------------------------------------------------------------------ */
/* F12 — the prompt carries no teacher name and no free-text remarks    */
/* ------------------------------------------------------------------ */

test('grade notes and remarks never reach the prompt', () => {
    const prompt = buildPrompt([
        grade({ notes: 'Ali argued with Omar during the quiz', remarks: 'Omar copied his answers' })
    ]);
    assert.equal(prompt.includes('argued with Omar'), false, prompt);
    assert.equal(prompt.includes('copied his answers'), false, prompt);
    assert.equal(/\[NOTES:/.test(prompt), false, prompt);
});

test('the teacher is named by a token, never by their real name', () => {
    const prompt = buildPrompt([grade()]);
    assert.equal(prompt.includes('Sara'), false, prompt);
    assert.equal(prompt.includes('Karam'), false, prompt);
    assert.equal(prompt.includes(TEACHER_TOKEN), true, prompt);
});

test('the teacher token is filled after generation', () => {
    assert.equal(fillTeacherTokens(`<p>${TEACHER_TOKEN}</p>`, 'Sara Karam'), '<p>Sara Karam</p>');
    assert.equal(fillTeacherTokens('<p>{{ teacher }}</p>', 'Sara Karam'), '<p>Sara Karam</p>');
    assert.equal(fillTeacherTokens('<p>Signed</p>', ''), '<p>Signed</p>');
});
