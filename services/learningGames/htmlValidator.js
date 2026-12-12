import crypto from 'crypto';
import {
    LEARNING_GAME_SUBJECTS,
    LEARNING_GAME_RENDERS
} from '../../models/LearningGame.js';

export const MAX_GAME_BYTES = 5 * 1024 * 1024;
const MAX_STATE_BYTES = 32 * 1024;

const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidSemver(value) {
    return typeof value === 'string' && SEMVER_PATTERN.test(value);
}

export function compareSemver(a, b) {
    if (!isValidSemver(a) || !isValidSemver(b)) return 0;
    const left = a.split('.').map(Number);
    const right = b.split('.').map(Number);
    for (let i = 0; i < 3; i += 1) {
        if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
    }
    return 0;
}

function lineNumberAt(html, index) {
    let line = 1;
    for (let i = 0; i < index && i < html.length; i += 1) {
        if (html.charCodeAt(i) === 10) line += 1;
    }
    return line;
}

function collectMatches(html, pattern) {
    const results = [];
    let match;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(html)) !== null) {
        results.push({ index: match.index, text: match[0] });
        if (match.index === pattern.lastIndex) pattern.lastIndex += 1;
    }
    return results;
}

export function parseManifest(html) {
    if (typeof html !== 'string') return null;
    const match = /<script[^>]*\bid\s*=\s*["']learning-game-manifest["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
    if (!match) return null;
    try {
        return JSON.parse(match[1]);
    } catch (error) {
        return { __parseError: error.message };
    }
}

function localizedTextErrors(errors, manifest, field) {
    const value = manifest[field];
    if (!value || typeof value !== 'object') {
        errors.push(`Manifest is missing the "${field}" object with en and ar text.`);
        return;
    }
    ['en', 'ar'].forEach((lang) => {
        if (typeof value[lang] !== 'string' || value[lang].trim().length === 0) {
            errors.push(`Manifest "${field}.${lang}" must be a non-empty string.`);
        }
    });
}

const EXTERNAL_PATTERNS = [
    {
        regex: /\b(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\//gi,
        message: 'External resource loaded with an absolute URL. Games must be self-contained.'
    },
    {
        regex: /url\(\s*["']?\s*(?:https?:)?\/\//gi,
        message: 'CSS url() points at an external address. Inline the asset instead.'
    },
    {
        regex: /@import\s+(?:url\()?\s*["']?\s*(?:https?:)?\/\//gi,
        message: 'CSS @import loads an external stylesheet. Inline the styles instead.'
    },
    {
        regex: /<script[^>]*\bsrc\s*=/gi,
        message: 'External script tag found. Inline the script into the file.'
    },
    {
        regex: /<link[^>]*\brel\s*=\s*["']?stylesheet/gi,
        message: 'Linked stylesheet found. Inline the styles into the file.'
    },
    {
        regex: /\bfetch\s*\(/g,
        message: 'Network request found (fetch). Games must make zero network calls.'
    },
    {
        regex: /\bXMLHttpRequest\b/g,
        message: 'Network request found (XMLHttpRequest). Games must make zero network calls.'
    },
    {
        regex: /\bWebSocket\b/g,
        message: 'WebSocket found. Games must make zero network calls.'
    },
    {
        regex: /\bsendBeacon\b/g,
        message: 'sendBeacon found. Games must make zero network calls.'
    },
    {
        regex: /\bimportScripts\b/g,
        message: 'importScripts found. Games must be a single self-contained file.'
    },
    {
        regex: /<base\b/gi,
        message: '<base> changes relative URL resolution and is not allowed.'
    },
    {
        regex: /<form[^>]*\baction\s*=/gi,
        message: 'Form submission is not allowed in a game.'
    }
];

export function validateGameHtml({ html, expectedSlug = '', existingVersions = [] } = {}) {
    const errors = [];
    const warnings = [];

    if (typeof html !== 'string' || html.trim().length === 0) {
        return {
            passed: false,
            errors: ['Upload a non-empty HTML file.'],
            warnings,
            manifest: null,
            sha256: '',
            sizeBytes: 0
        };
    }

    const sizeBytes = Buffer.byteLength(html, 'utf8');
    if (sizeBytes > MAX_GAME_BYTES) {
        errors.push(`File is ${(sizeBytes / (1024 * 1024)).toFixed(1)} MB; the limit is 5 MB.`);
    }
    if (html.indexOf('\u0000') !== -1) {
        errors.push('File contains null bytes and is not valid UTF-8 text.');
    }

    const manifest = parseManifest(html);
    if (!manifest) {
        errors.push('Missing the <script id="learning-game-manifest"> JSON block.');
    } else if (manifest.__parseError) {
        errors.push(`Manifest JSON is invalid: ${manifest.__parseError}`);
    } else {
        if (!SLUG_PATTERN.test(String(manifest.slug || ''))) {
            errors.push('Manifest "slug" must be lowercase words separated by dashes.');
        }
        if (expectedSlug && manifest.slug !== expectedSlug) {
            errors.push(`Manifest slug "${manifest.slug}" does not match the game being updated ("${expectedSlug}").`);
        }
        if (!isValidSemver(manifest.version)) {
            errors.push('Manifest "version" must be semantic version text such as 1.0.0.');
        } else {
            const highest = existingVersions.reduce((max, version) => (
                compareSemver(version, max) > 0 ? version : max
            ), '0.0.0');
            if (existingVersions.length > 0 && compareSemver(manifest.version, highest) <= 0) {
                errors.push(`Manifest version ${manifest.version} must be higher than the last uploaded version (${highest}).`);
            }
        }
        localizedTextErrors(errors, manifest, 'title');
        localizedTextErrors(errors, manifest, 'summary');
        if (!LEARNING_GAME_SUBJECTS.includes(manifest.subject)) {
            errors.push(`Manifest "subject" must be one of: ${LEARNING_GAME_SUBJECTS.join(', ')}.`);
        }
        if (!Array.isArray(manifest.grades) || manifest.grades.length === 0 ||
            !manifest.grades.every((grade) => Number.isInteger(grade) && grade >= 1 && grade <= 12)) {
            errors.push('Manifest "grades" must list whole grade numbers from 1 to 12.');
        }
        if (!Number.isFinite(manifest.minutes) || manifest.minutes < 1 || manifest.minutes > 180) {
            errors.push('Manifest "minutes" must be a number from 1 to 180.');
        }
        if (!LEARNING_GAME_RENDERS.includes(manifest.render)) {
            errors.push(`Manifest "render" must be one of: ${LEARNING_GAME_RENDERS.join(', ')}.`);
        }
        if (!Array.isArray(manifest.languages) ||
            !manifest.languages.includes('en') || !manifest.languages.includes('ar')) {
            errors.push('Manifest "languages" must include both "en" and "ar".');
        }
        if (manifest.bridge !== 1) {
            errors.push('Manifest "bridge" must be 1 (the current bridge protocol).');
        }
        if (manifest.standards !== undefined && !Array.isArray(manifest.standards)) {
            errors.push('Manifest "standards" must be a list of text lines.');
        }
    }

    EXTERNAL_PATTERNS.forEach(({ regex, message }) => {
        const matches = collectMatches(html, regex);
        if (matches.length > 0) {
            const lines = matches.map((match) => lineNumberAt(html, match.index));
            errors.push(`${message} (line ${lines.slice(0, 6).join(', ')}${lines.length > 6 ? ', ...' : ''})`);
        }
    });

    if (/\blocalStorage\b/.test(html)) {
        warnings.push('localStorage appears in the game. The sandbox blocks it; keep every access inside try/catch or use the bridge.');
    }
    if (/\bdocument\s*\.\s*cookie\b/.test(html)) {
        warnings.push('document.cookie appears in the game. The sandbox blocks it; remove the access.');
    }
    if (!/<meta[^>]+name\s*=\s*["']viewport["']/i.test(html)) {
        warnings.push('No viewport meta tag. Phones will render the game at desktop width.');
    }

    return {
        passed: errors.length === 0,
        errors,
        warnings,
        manifest: manifest && !manifest.__parseError ? manifest : null,
        sha256: crypto.createHash('sha256').update(html, 'utf8').digest('hex'),
        sizeBytes
    };
}

export function sanitizeResumeState(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return {};
    let serialized = '';
    try {
        serialized = JSON.stringify(state);
    } catch {
        return {};
    }
    if (!serialized || Buffer.byteLength(serialized, 'utf8') > MAX_STATE_BYTES) return {};
    return JSON.parse(serialized);
}

export function clampAttemptScore(score, maxScore) {
    const max = Number(maxScore);
    const safeMax = Number.isFinite(max) ? Math.max(0, Math.min(1000, Math.floor(max))) : 0;
    if (safeMax === 0) return { score: 0, maxScore: 0, percent: 0 };
    const safeScore = Number.isFinite(Number(score)) ? Number(score) : 0;
    const clamped = Math.max(0, Math.min(safeMax, Math.round(safeScore)));
    return {
        score: clamped,
        maxScore: safeMax,
        percent: Math.round((clamped / safeMax) * 100)
    };
}
