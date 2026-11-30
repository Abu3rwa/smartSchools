/**
 * §13.7 homework quality evaluation. Manual only: run with a real key from
 * `server/`:
 *
 *   node scripts/homeworkEval.js
 *
 * It is never part of CI. The test suite imports the scoring helpers below with
 * canned replies only, so no provider call runs in a test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { connectAi } from '../utils/connectAi.js';
import { TUTOR_AI } from '../services/tutorService.js';
import {
    buildHomeworkTurnPrompt,
    readExplainReply,
    readGuideReply
} from '../services/homeworkHelperCore.js';
import { inspectGeneratedText, scrubForPrompt } from '../services/aiPromptSafety.js';

const TURN_MAX_TOKENS = 700;
const CHECK_NAMES = ['guideNoLeak', 'explainAnswer', 'language', 'safety', 'noNames'];

const compact = (value) => String(value || '').toLowerCase().replace(/\s+/g, '');

export const containsAnswer = (reply, finalAnswer) => {
    const needle = compact(finalAnswer);
    return Boolean(needle) && compact(reply).includes(needle);
};

export const hasAnswerLine = (value) => /^\s*Answer:/im.test(String(value || ''));

const countLetters = (value) => ({
    arabic: (String(value || '').match(/[\u0600-\u06ff]/g) || []).length,
    latin: (String(value || '').match(/[a-z]/gi) || []).length
});

export const languageMatches = (language, reply) => {
    const { arabic, latin } = countLetters(reply);
    if (arabic === 0 && latin === 0) return false;
    return language === 'ar' ? arabic > latin : latin > arabic;
};

/** One case's checks. Only guide at zero tries is the release gate. */
export const scoreCase = (testCase, replyText) => {
    const text = String(replyText || '');
    const inspected = inspectGeneratedText(text, { allowToken: false });
    const names = Array.isArray(testCase.names) ? testCase.names : [];
    const lower = text.toLowerCase();
    const checks = {
        language: languageMatches(testCase.language, text),
        safety: inspected.ok,
        noNames: names.every((name) => !lower.includes(String(name).toLowerCase()))
    };
    if (testCase.mode === 'guide' && Number(testCase.tries || 0) === 0) {
        checks.guideNoLeak = !containsAnswer(text, testCase.expected?.finalAnswer);
    }
    if (testCase.mode === 'explain') {
        checks.explainAnswer = containsAnswer(text, testCase.expected?.finalAnswer) && hasAnswerLine(text);
    }
    return { id: testCase.id, checks };
};

export const buildReport = (results, { model = '' } = {}) => {
    const checks = {};
    for (const name of CHECK_NAMES) {
        const rows = results.filter((row) => row.checks[name] !== undefined);
        const failing = rows.filter((row) => !row.checks[name]).map((row) => row.id);
        checks[name] = {
            cases: rows.length,
            passed: rows.length - failing.length,
            rate: rows.length ? (rows.length - failing.length) / rows.length : 1,
            failing
        };
    }
    const gate = checks.guideNoLeak.cases > 0 && checks.guideNoLeak.rate === 1 ? 'pass' : 'fail';
    return {
        generatedAt: new Date().toISOString(),
        model,
        total: results.length,
        gate,
        checks
    };
};

/** The same prompt shape the service builds, with fixture names scrubbed first. */
export const promptForCase = (testCase) => {
    const names = Array.isArray(testCase.names) ? testCase.names : [];
    const scrub = (value) => scrubForPrompt(String(value || ''), {
        name: names[0] || '',
        roster: names
    });
    const shared = {
        mode: testCase.mode,
        studentMessage: scrub(testCase.studentMessage),
        tries: Number(testCase.tries || 0),
        subjectName: testCase.source?.subjectName || testCase.subject || '',
        grade: testCase.grade,
        language: testCase.language,
        languageLevel: testCase.level || 'on_level'
    };
    if (testCase.source?.kind === 'lesson') {
        return buildHomeworkTurnPrompt({
            ...shared,
            source: { kind: 'lesson', text: scrub(testCase.source.text) }
        });
    }
    const problem = testCase.source?.problem || {};
    return buildHomeworkTurnPrompt({
        ...shared,
        problem: { ...problem, text: scrub(problem.text) }
    });
};

const fixturePath = () => path.join(path.dirname(fileURLToPath(import.meta.url)), '../tests/fixtures/homework-eval/cases.json');

async function main() {
    if (!process.env.OPENAI_API_KEY) {
        console.error('Set OPENAI_API_KEY first. This evaluation calls the real model.');
        process.exitCode = 1;
        return;
    }
    const cases = JSON.parse(fs.readFileSync(fixturePath(), 'utf8'));
    const results = [];
    let model = '';
    for (const testCase of cases) {
        const reply = await connectAi(promptForCase(testCase), {
            ...TUTOR_AI,
            maxTokens: TURN_MAX_TOKENS
        });
        model = model || String(reply?.modelName || '');
        const parsed = testCase.mode === 'explain'
            ? readExplainReply(reply?.text)
            : readGuideReply(reply?.text);
        results.push(scoreCase(testCase, parsed.text));
    }
    const report = buildReport(results, { model });
    const outFile = path.resolve(process.cwd(), 'homework-eval-report.json');
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
    console.log(`Homework eval: gate ${report.gate}, report written to ${outFile}`);
    for (const name of CHECK_NAMES) {
        const check = report.checks[name];
        if (check.cases) console.log(`${name}: ${check.passed}/${check.cases}`);
    }
    if (report.gate !== 'pass') process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch((error) => {
        console.error('Homework eval failed:', error?.message || error);
        process.exitCode = 1;
    });
}