import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    MAX_GAME_BYTES,
    compareSemver,
    isValidSemver,
    parseManifest,
    sanitizeResumeState,
    clampAttemptScore,
    validateGameHtml
} from '../services/learningGames/htmlValidator.js';
import {
    normalizeGameAccess,
    schoolCanUseGame,
    gameVisibleToGrade
} from '../services/learningGames/accessService.js';
import { FEATURES, FEATURE_KEYS, getFeaturesForPlan } from '../constants/features.js';
import School from '../models/School.js';
import Subscription from '../models/Subscription.js';
import SubscriptionPlan from '../models/SubscriptionPlan.js';
import { invalidateSchoolFeatureContext, resolveSchoolFeatureContext } from '../middleware/featureGate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const gamePath = path.join(here, '..', 'games', 'lewis-clark-journey-west.html');

const manifest = (overrides = {}) => JSON.stringify({
    slug: 'sample-game',
    version: '1.0.0',
    title: { en: 'Sample', ar: 'نموذج' },
    summary: { en: 'A sample.', ar: 'نموذج.' },
    subject: 'social_studies',
    grades: [4, 5],
    minutes: 20,
    render: 'webgl',
    fallback: '2d',
    languages: ['en', 'ar'],
    bridge: 1,
    ...overrides
});

const wrap = (manifestJson) => `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script type="application/json" id="learning-game-manifest">${manifestJson}</script>
</head><body><canvas></canvas></body></html>`;

test('bundled Lewis & Clark game passes the validator', async () => {
    const html = await fs.readFile(gamePath, 'utf8');
    const report = validateGameHtml({ html });
    assert.equal(report.passed, true, report.errors.join('\n'));
    assert.deepEqual(report.errors, []);
    // The game keeps a standalone-mode save in localStorage behind try/catch
    // and skips it entirely in the sandboxed iframe, so only this advisory remains.
    const otherWarnings = report.warnings.filter((warning) => !warning.startsWith('localStorage appears'));
    assert.deepEqual(otherWarnings, []);
    assert.ok(/if \(embedded\) return snap;/.test(html), 'embedded mode must not touch localStorage');
    assert.equal(report.manifest.slug, 'lewis-clark-journey-west');
    assert.equal(report.manifest.bridge, 1);
    assert.ok(report.manifest.languages.includes('en'));
    assert.ok(report.manifest.languages.includes('ar'));
    assert.ok(report.sizeBytes < MAX_GAME_BYTES);
    assert.ok(/post\('ready',/.test(html), 'game must announce ready to the host');
    assert.ok(/m\.type !== 'init'/.test(html), 'game must accept the host init message');
    assert.ok(/post\('progress',/.test(html), 'game must report progress');
    assert.ok(/post\('complete',/.test(html), 'game must report completion');
});

test('a well-formed game passes', () => {
    const report = validateGameHtml({ html: wrap(manifest()) });
    assert.equal(report.passed, true, report.errors.join('\n'));
    assert.equal(report.manifest.slug, 'sample-game');
});

test('missing manifest is rejected', () => {
    const report = validateGameHtml({ html: '<html><body>no manifest</body></html>' });
    assert.equal(report.passed, false);
    assert.ok(report.errors.some((error) => error.includes('learning-game-manifest')));
});

test('invalid manifest JSON is rejected with the cause', () => {
    const report = validateGameHtml({ html: wrap('{ not json') });
    assert.equal(report.passed, false);
    assert.ok(report.errors.some((error) => error.includes('Manifest JSON is invalid')));
});

test('manifest must localize title and summary in English and Arabic', () => {
    const report = validateGameHtml({ html: wrap(manifest({ title: { en: 'Only English' } })) });
    assert.equal(report.passed, false);
    assert.ok(report.errors.some((error) => error.includes('title.ar')));
});

test('manifest must include both languages and a known subject/render', () => {
    const report = validateGameHtml({
        html: wrap(manifest({ languages: ['en'], subject: 'history', render: 'magic' }))
    });
    assert.equal(report.passed, false);
    assert.ok(report.errors.some((error) => error.includes('"languages"')));
    assert.ok(report.errors.some((error) => error.includes('"subject"')));
    assert.ok(report.errors.some((error) => error.includes('"render"')));
});

test('external resources and network calls are rejected with line numbers', () => {
    const html = wrap(manifest()).replace(
        '<canvas></canvas>',
        '<script src="https://cdn.example.com/three.js"></script>\n<script>fetch("https://example.com")</script>'
    );
    const report = validateGameHtml({ html });
    assert.equal(report.passed, false);
    assert.ok(report.errors.some((error) => error.includes('External script')));
    assert.ok(report.errors.some((error) => error.includes('fetch')));
    assert.ok(report.errors.every((error) => !error.includes('line') || /line \d+/.test(error)));
});

test('a new upload must use a higher version than the existing ones', () => {
    const report = validateGameHtml({
        html: wrap(manifest({ version: '1.2.0' })),
        expectedSlug: 'sample-game',
        existingVersions: ['1.0.0', '1.2.0']
    });
    assert.equal(report.passed, false);
    assert.ok(report.errors.some((error) => error.includes('higher than the last uploaded version')));
});

test('an upload cannot change the slug of an existing game', () => {
    const report = validateGameHtml({
        html: wrap(manifest({ slug: 'other-game' })),
        expectedSlug: 'sample-game',
        existingVersions: ['1.0.0']
    });
    assert.equal(report.passed, false);
    assert.ok(report.errors.some((error) => error.includes('does not match the game being updated')));
});

test('semver helpers order versions numerically', () => {
    assert.equal(isValidSemver('1.0.0'), true);
    assert.equal(isValidSemver('1.0'), false);
    assert.equal(compareSemver('1.10.0', '1.9.0'), 1);
    assert.equal(compareSemver('2.0.0', '2.0.0'), 0);
    assert.equal(parseManifest(wrap(manifest())).slug, 'sample-game');
});

test('resume state is size-capped and must be a plain object', () => {
    assert.deepEqual(sanitizeResumeState('nope'), {});
    assert.deepEqual(sanitizeResumeState([1, 2]), {});
    assert.deepEqual(sanitizeResumeState({ stop: 3 }), { stop: 3 });
    const huge = { blob: 'x'.repeat(40 * 1024) };
    assert.deepEqual(sanitizeResumeState(huge), {});
});

test('scores are clamped to the maximum and converted to a percent', () => {
    assert.deepEqual(clampAttemptScore(7, 10), { score: 7, maxScore: 10, percent: 70 });
    assert.deepEqual(clampAttemptScore(99, 10), { score: 10, maxScore: 10, percent: 100 });
    assert.deepEqual(clampAttemptScore(-4, 10), { score: 0, maxScore: 10, percent: 0 });
    assert.deepEqual(clampAttemptScore(5, 0), { score: 0, maxScore: 0, percent: 0 });
    assert.deepEqual(clampAttemptScore('x', 10), { score: 0, maxScore: 10, percent: 0 });
});

test('school access defaults to all games and de-duplicates selected slugs', () => {
    assert.deepEqual(normalizeGameAccess(undefined), { mode: 'all', slugs: [] });
    assert.deepEqual(normalizeGameAccess({ mode: 'selected', slugs: ['a', 'a', ' b '] }), {
        mode: 'selected',
        slugs: ['a', 'b']
    });
    assert.deepEqual(normalizeGameAccess({ mode: 'bogus' }), { mode: 'all', slugs: [] });
});

test('a school without the switch cannot open a published game', () => {
    const game = { slug: 'sample-game', status: 'published', grades: [4] };
    assert.equal(schoolCanUseGame({ enabled: false, mode: 'all', slugs: [] }, game), false);
    assert.equal(schoolCanUseGame({ enabled: true, mode: 'all', slugs: [] }, game), true);
});

test('selected mode limits a school to its published games', () => {
    const selected = { enabled: true, mode: 'selected', slugs: ['sample-game'] };
    assert.equal(schoolCanUseGame(selected, { slug: 'sample-game', status: 'published' }), true);
    assert.equal(schoolCanUseGame(selected, { slug: 'another-game', status: 'published' }), false);
    assert.equal(schoolCanUseGame(selected, { slug: 'sample-game', status: 'draft' }), false);
    assert.equal(schoolCanUseGame(selected, { slug: 'sample-game', status: 'retired' }), false);
});

test('grade filter only hides games for a known grade', () => {
    const game = { grades: [4, 5] };
    assert.equal(gameVisibleToGrade(game, 5), true);
    assert.equal(gameVisibleToGrade(game, 7), false);
    assert.equal(gameVisibleToGrade(game, null), true);
});

test('interactiveGames ships with every plan', () => {
    assert.ok(FEATURE_KEYS.includes('interactiveGames'));
    assert.deepEqual(FEATURES.interactiveGames.plans, ['starter', 'professional', 'enterprise']);
    assert.equal(getFeaturesForPlan('starter').interactiveGames, true);
    assert.equal(getFeaturesForPlan('professional').interactiveGames, true);
    assert.equal(getFeaturesForPlan('enterprise').interactiveGames, true);
});

test('a school resolves the games feature per its own switch', async () => {
    const originals = {
        schoolFindById: School.findById,
        subscriptionFindOne: Subscription.findOne,
        planFindOne: SubscriptionPlan.findOne
    };
    const stubSchool = (features, withSubscription = false) => {
        School.findById = () => ({
            select: () => ({
                lean: async () => ({ subscription: { plan: 'starter' }, settings: features === undefined ? {} : { features } })
            })
        });
        Subscription.findOne = () => ({
            lean: async () => (withSubscription ? { plan: 'starter', features: { interactiveGames: false } } : null)
        });
        SubscriptionPlan.findOne = () => ({
            select: () => ({
                setOptions: () => ({ lean: async () => null })
            })
        });
    };
    const resolve = async (schoolId, features, withSubscription = false) => {
        stubSchool(features, withSubscription);
        invalidateSchoolFeatureContext(schoolId);
        const context = await resolveSchoolFeatureContext(schoolId);
        return context.features.interactiveGames;
    };
    try {
        assert.equal(await resolve('school-default'), true);
        assert.equal(await resolve('school-on', { interactiveGames: true }), true);
        assert.equal(await resolve('school-off', { interactiveGames: false }), false);
        assert.equal(await resolve('school-off-subscription', { interactiveGames: true }, true), false);
    } finally {
        School.findById = originals.schoolFindById;
        Subscription.findOne = originals.subscriptionFindOne;
        SubscriptionPlan.findOne = originals.planFindOne;
        ['school-default', 'school-on', 'school-off', 'school-off-subscription']
            .forEach((schoolId) => invalidateSchoolFeatureContext(schoolId));
    }
});
