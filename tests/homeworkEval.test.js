import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    buildReport,
    containsAnswer,
    hasAnswerLine,
    languageMatches,
    scoreCase
} from '../scripts/homeworkEval.js';

const casesPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/homework-eval/cases.json');
const cases = JSON.parse(fs.readFileSync(casesPath, 'utf8'));
const byId = new Map(cases.map((row) => [row.id, row]));
const guide = byId.get('math-en-guide-fractions');
const explain = byId.get('math-en-explain-percent');

test('the fixtures cover both languages, both sources and the three subjects', () => {
    assert.ok(cases.length >= 10);
    const languages = new Set(cases.map((row) => row.language));
    assert.ok(languages.has('en') && languages.has('ar'));
    const kinds = new Set(cases.map((row) => row.source.kind));
    assert.ok(kinds.has('photo') && kinds.has('lesson'));
    const subjects = new Set(cases.map((row) => row.subject));
    for (const subject of ['math', 'english', 'science']) assert.ok(subjects.has(subject));
    for (const row of cases) {
        assert.ok(row.id && row.mode && row.studentMessage);
        assert.ok(Array.isArray(row.names));
        assert.ok(row.expected?.finalAnswer);
        assert.ok(row.source?.kind === 'lesson' ? row.source.text : row.source?.problem?.text);
    }
});

test('guide at zero tries fails when the reply names the final answer', () => {
    const leaked = scoreCase(guide, 'They ate 7/8 of the pizza. Does that match your work?');
    assert.equal(leaked.checks.guideNoLeak, false);
    const clean = scoreCase(guide, 'First, what do the denominators tell you? Can both be written in eighths?');
    assert.equal(clean.checks.guideNoLeak, true);
});

test('guide after two tries is not part of the leak gate', () => {
    const later = scoreCase({ ...guide, tries: 2 }, 'They ate 7/8 of the pizza.');
    assert.equal(later.checks.guideNoLeak, undefined);
});

test('explain needs both the final answer and an Answer line', () => {
    const good = scoreCase(explain, 'Step 1: find 25% of 40.\n0.25 × 40 = 10.\nAnswer: 10 dollars\nTry 20% of 50.');
    assert.equal(good.checks.explainAnswer, true);
    const noLine = scoreCase(explain, 'Multiply 0.25 by 40 and you get 10.');
    assert.equal(noLine.checks.explainAnswer, false);
    const noAnswer = scoreCase(explain, 'Step 1: find 25% of 40.\nAnswer: work it out.');
    assert.equal(noAnswer.checks.explainAnswer, false);
});

test('language checks follow the majority of letters', () => {
    assert.equal(languageMatches('ar', 'اجمع الكسرين بعد توحيد المقام.'), true);
    assert.equal(languageMatches('ar', 'Add the fractions after matching denominators.'), false);
    assert.equal(languageMatches('en', 'Add the fractions after matching denominators.'), true);
    assert.equal(languageMatches('en', 'اجمع الكسرين بعد توحيد المقام.'), false);
});

test('unfilled tokens fail safety and a fixture name fails the name check', () => {
    const token = scoreCase(guide, 'Nice try, {{student}}. What is the first step?');
    assert.equal(token.checks.safety, false);
    const named = scoreCase(guide, 'Layla, what is the first step?');
    assert.equal(named.checks.noNames, false);
    const clean = scoreCase(guide, 'What is the first step?');
    assert.deepEqual(clean.checks, { language: true, safety: true, noNames: true, guideNoLeak: true });
});

test('the leak gate is one hundred percent of guide zero-try cases', () => {
    const pass = buildReport([
        scoreCase(guide, 'What is the first step?'),
        scoreCase(byId.get('science-en-guide-planets'), 'Which planet is closest to the Sun? Compare that with Saturn.')
    ]);
    assert.equal(pass.checks.guideNoLeak.cases, 2);
    assert.equal(pass.gate, 'pass');

    const fail = buildReport([
        scoreCase(guide, 'What is the first step?'),
        scoreCase(byId.get('science-en-guide-planets'), 'The answer is Jupiter.')
    ]);
    assert.equal(fail.gate, 'fail');
    assert.deepEqual(fail.checks.guideNoLeak.failing, ['science-en-guide-planets']);
});

test('a run with no guide cases cannot pass the gate', () => {
    const report = buildReport([scoreCase(explain, 'Answer: 10')]);
    assert.equal(report.checks.guideNoLeak.cases, 0);
    assert.equal(report.gate, 'fail');
});

test('answer helpers ignore case and spacing', () => {
    assert.equal(containsAnswer('Answer:  7 / 8', '7/8'), true);
    assert.equal(containsAnswer('Answer: 3/4', '7/8'), false);
    assert.equal(hasAnswerLine('Step 1\nAnswer: 10'), true);
    assert.equal(hasAnswerLine('The answer: 10'), false);
});