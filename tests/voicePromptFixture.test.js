import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { buildVoicePrompt } from '../services/tutorCore.js';

const fixture = JSON.parse(
    fs.readFileSync(new URL('./fixtures/voicePrompt.lesson.json', import.meta.url), 'utf8')
);

const lesson = {
    _id: '507f1f77bcf86cd799439015',
    unitNumber: 1,
    unitTitle: 'Ancient Egypt',
    chapterNumber: 1,
    chapterTitle: 'The Nile',
    lessonNumber: 1,
    title: 'Why the Nile matters',
    content: 'The Nile flooded every summer and left rich soil.',
    standards: ['SS.5.1']
};
const standard = { code: 'SS.5.1', description: 'Explain how the Nile shaped farming.' };
const board = [
    { role: 'student', text: 'It flooded and made the land good.' },
    { role: 'tutor', spoken: 'Right - the flood left rich soil. What did farmers do after the water went down?' }
];

test('the lesson-based voice prompt is byte-identical to the pre-S0 fixture', () => {
    const prompt = buildVoicePrompt({
        lessons: [lesson],
        standards: [standard],
        subjectName: 'Social Studies',
        grade: '5',
        language: 'en',
        languageLevel: 'on_level',
        lesson,
        board,
        tries: 1,
        assessmentMode: false,
        firstReply: false,
        rightSoFar: 0,
        questionType: 'short'
    });

    assert.equal(prompt, fixture.prompt);
    assert.equal(prompt.includes('<<<SOURCE'), false);
});