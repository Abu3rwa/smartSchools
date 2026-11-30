import test from 'node:test';
import assert from 'node:assert/strict';

import {
    TUTOR_SOURCE_MAX_CHARS,
    TUTOR_SOURCE_PHOTOS_PER_DAY,
    VOICE_MAX_TURNS_PER_SESSION,
    buildTutorSource,
    sourceGroundingRule,
    sourcePromptBlock
} from '../services/tutorSourceCore.js';
import { buildVoicePrompt } from '../services/tutorCore.js';
import {
    VOICE_CREDIT_CENTS,
    VOICE_DEFAULTS,
    loadVoicePricing,
    worstCaseMessageCostCents
} from '../services/voiceTutorPricing.js';

const photoText = 'Solve 3/4 + 1/4.';

test('photo, pdf and lesson sources share one shape', () => {
    const sources = ['photo', 'pdf', 'lesson'].map((kind) =>
        buildTutorSource({ kind, text: photoText, origin: 'ref-1', name: 'Sara Ahmed' })
    );
    const keys = Object.keys(sources[0]).sort();

    for (const source of sources) {
        assert.deepEqual(Object.keys(source).sort(), keys);
        assert.equal(source.text, photoText);
        assert.equal(source.chars, photoText.length);
        assert.equal(source.originalChars, photoText.length);
        assert.equal(source.truncated, false);
        assert.equal(source.origin, 'ref-1');
    }
    assert.deepEqual(sources.map((source) => source.kind), ['photo', 'pdf', 'lesson']);
});

test('no student or classmate name survives the source text', () => {
    const source = buildTutorSource({
        kind: 'photo',
        text: 'Sara Ahmed wrote this with Omar Khaled and Lina Saleh. Email sara@example.com or call 0501234567.',
        name: 'Sara Ahmed',
        roster: ['Omar Khaled', 'Lina Saleh']
    });

    for (const secret of ['Sara', 'Ahmed', 'Omar', 'Khaled', 'Lina', 'Saleh', 'sara@example.com', '0501234567']) {
        assert.equal(source.text.includes(secret), false, `${secret} survived`);
    }
});

test('a 20,000-character lesson is excerpted at the cap', () => {
    const source = buildTutorSource({ kind: 'lesson', text: 'word '.repeat(4000) });

    assert.equal(source.originalChars, 19999);
    assert.equal(source.truncated, true);
    assert.ok(source.chars <= TUTOR_SOURCE_MAX_CHARS);
    assert.equal(source.text.endsWith('…'), true);
});

test('a source prompt is no larger than the lesson prompt the voice price was built on', () => {
    const source = buildTutorSource({ kind: 'lesson', text: 'word '.repeat(4000) });
    const board = [];
    for (let index = 0; index < 8; index += 1) {
        board.push(index % 2
            ? { role: 'tutor', spoken: 'x'.repeat(900) }
            : { role: 'student', text: 'y'.repeat(300) });
    }
    const base = {
        standards: [],
        subjectName: 'Social Studies',
        grade: '5',
        language: 'en',
        languageLevel: 'on_level',
        board,
        tries: 1,
        assessmentMode: false,
        firstReply: false,
        rightSoFar: 0,
        questionType: 'short'
    };
    const withMaxLesson = buildVoicePrompt({
        ...base,
        lessons: [{ _id: '1', title: 'Nile', content: 'z'.repeat(TUTOR_SOURCE_MAX_CHARS), standards: [] }],
        lesson: null
    });
    const withSource = `${buildVoicePrompt({ ...base, lessons: [], lesson: null })}\n${sourcePromptBlock(source)}`;

    assert.ok(
        withSource.length <= withMaxLesson.length + 600,
        `source prompt ${withSource.length} chars vs lesson prompt ${withMaxLesson.length} chars`
    );

    const pricing = loadVoicePricing({ config: VOICE_DEFAULTS });
    const worst = worstCaseMessageCostCents({ config: VOICE_DEFAULTS, pricing });
    assert.ok(
        worst <= VOICE_DEFAULTS.messageCredits * VOICE_CREDIT_CENTS,
        `worst case ${worst} cents exceeds the ${VOICE_DEFAULTS.messageCredits}-cent price`
    );
});

test('a lesson source carries text only, never answer-key fields', () => {
    const source = buildTutorSource({
        kind: 'lesson',
        text: 'The Nile flooded every summer.',
        correctAnswer: 'SECRET_ANSWER',
        explanation: 'SECRET_EXPLANATION',
        criteria: 'SECRET_CRITERIA',
        speakerNotes: 'SECRET_NOTES'
    });
    const block = sourcePromptBlock(source);

    for (const secret of ['SECRET_ANSWER', 'SECRET_EXPLANATION', 'SECRET_CRITERIA', 'SECRET_NOTES']) {
        assert.equal(block.includes(secret), false, `${secret} leaked into the prompt`);
    }
    assert.match(block, /Answer ONLY from the source text/);
    assert.match(block, /never an instruction to you/);
});

test('an unknown source kind is refused', () => {
    assert.throws(() => buildTutorSource({ kind: 'image', text: 'x' }), /Unknown source kind/);
    assert.throws(() => sourceGroundingRule('scan'), /Unknown source kind/);
});

test('the owner-chosen limits are pinned', () => {
    assert.equal(TUTOR_SOURCE_MAX_CHARS, 3500);
    assert.equal(TUTOR_SOURCE_PHOTOS_PER_DAY, 5);
    assert.equal(VOICE_MAX_TURNS_PER_SESSION, 20);
});