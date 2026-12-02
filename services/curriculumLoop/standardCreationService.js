import { normalizeStandardCode } from './csvImport/curriculumCsvStandardMatcher.js';
import { IMPORT_STANDARD_DECISION_ACTIONS } from '../../constants/curriculumLoop.js';
import Standard from '../../models/Standard.js';

const MAX_NAME_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;

export const normalizeDescription = (value = '') => String(value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const IMPORT_STANDARD_ACTIONS = new Set(IMPORT_STANDARD_DECISION_ACTIONS);

// `standardDecisions` uses { code: { action, code? } }. The legacy
// `unmatchedCodeDecisions` record of plain strings is still accepted, and its
// old `custom` value means "create the standard".
export const normalizeStandardDecisions = ({ standardDecisions = {}, unmatchedCodeDecisions = {} } = {}) => {
    const decisions = new Map();
    for (const [code, decision] of Object.entries(unmatchedCodeDecisions || {})) {
        const key = normalizeStandardCode(code);
        if (!key || !IMPORT_STANDARD_ACTIONS.has(decision)) continue;
        decisions.set(key, { action: decision === 'custom' ? 'create' : decision });
    }
    for (const [code, decision] of Object.entries(standardDecisions || {})) {
        const key = normalizeStandardCode(code);
        if (!key || !decision || !IMPORT_STANDARD_ACTIONS.has(decision.action)) continue;
        decisions.set(key, {
            action: decision.action === 'custom' ? 'create' : decision.action,
            code: normalizeStandardCode(decision.code) || ''
        });
    }
    return decisions;
};

// Shared import context: the school, subject, grade and unit label that every
// map import (CSV, AI, backfill) must scope its standards to.
export const standardImportContext = ({ map, unitLabel = '' }) => ({
    schoolId: map?.school?._id || map?.school,
    subjectId: map?.subject?._id || map?.subject,
    subjectCode: map?.subject?.code || '',
    subjectName: map?.subject?.name || '',
    gradeLevel: map?.grade ?? map?.classId?.grade,
    unitLabel
});

const subjectIdOf = (standard = {}) => String(standard?.subject?._id || standard?.subject || '');

const deriveSubjectCode = ({ subjectCode, subjectName } = {}) => {
    const given = String(subjectCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (given) return given.slice(0, 12);

    const words = String(subjectName || '').trim().split(/\s+/).filter(Boolean);
    if (words.length > 1) {
        const initials = words.map((word) => word[0]).join('').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (initials.length >= 2) return initials.slice(0, 6);
    }
    const first = (words[0] || 'STD').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return first.slice(0, 3) || 'STD';
};

// Q9: description-only standards get a readable, editable code such as
// ELA-G5-U4-3.
const unitNumberFrom = (unitLabel) => {
    const match = String(unitLabel || '').match(/\d+/);
    return match ? match[0] : '1';
};

const nextSuffixedCode = (code, takenCodes) => {
    const letters = 'BCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const letter of letters) {
        const candidate = `${code}-${letter}`;
        if (!takenCodes.has(candidate)) return candidate;
    }
    let index = 2;
    while (takenCodes.has(`${code}-${index}`)) index += 1;
    return `${code}-${index}`;
};

const shortNameFrom = ({ title, description, code }) => {
    const cleanTitle = String(title || '').trim();
    if (cleanTitle) return cleanTitle.slice(0, MAX_NAME_LENGTH);
    const firstSentence = String(description || '').split(/[.!?\n]/)[0].trim();
    if (firstSentence) return firstSentence.slice(0, MAX_NAME_LENGTH);
    return String(code || 'Standard').slice(0, MAX_NAME_LENGTH);
};

const buildIndex = ({ standards = [], subjectId, gradeLevel }) => {
    const byCode = new Map();
    const byDescription = new Map();
    const takenCodes = new Set();

    for (const standard of standards) {
        const code = normalizeStandardCode(standard?.code);
        if (!code) continue;
        takenCodes.add(code);
        if (standard?.isActive === false) continue;
        if (!byCode.has(code)) byCode.set(code, standard);

        const sameScope = subjectIdOf(standard) === String(subjectId || '')
            && Number(standard?.gradeLevel) === Number(gradeLevel);
        if (sameScope) {
            const key = normalizeDescription(standard?.description);
            if (key && !byDescription.has(key)) byDescription.set(key, standard);
        }
    }

    return { byCode, byDescription, takenCodes };
};

const summarizeExisting = (standard) => ({
    standardId: String(standard._id),
    code: normalizeStandardCode(standard.code),
    name: String(standard.name || ''),
    description: String(standard.description || ''),
    subjectId: subjectIdOf(standard),
    gradeLevel: Number(standard?.gradeLevel)
});

/**
 * Matches imported standards against the school library and prepares the
 * ones that do not exist yet. It never guesses a clash: the caller decides
 * "use the existing one" or "keep both" (Q8), and can skip any entry.
 */
export const createStandardCreationService = ({
    models = { Standard }
} = {}) => {
    const loadStandards = async ({ schoolId }) => models.Standard.find({
        school: schoolId,
        isActive: true
    })
        .select('code name description framework subject gradeLevel isActive')
        .lean();

    const resolveAll = ({
        standards,
        subjectId,
        subjectCode,
        subjectName,
        gradeLevel,
        unitLabel,
        entries = []
    }) => {
        const index = buildIndex({ standards, subjectId, gradeLevel });
        const context = {
            subjectId,
            gradeLevel: Number(gradeLevel),
            subjectCode: deriveSubjectCode({ subjectCode, subjectName }),
            byCode: index.byCode,
            byDescription: index.byDescription,
            takenCodes: index.takenCodes,
            autoCounters: new Map()
        };

        const nextAutoCode = () => {
            const unit = unitNumberFrom(unitLabel);
            let counter = context.autoCounters.get(unit) || 0;
            let candidate = '';
            do {
                counter += 1;
                candidate = `${context.subjectCode}-G${context.gradeLevel}-U${unit}-${counter}`;
            } while (context.takenCodes.has(candidate));
            context.autoCounters.set(unit, counter);
            context.takenCodes.add(candidate);
            return candidate;
        };

        const resolved = entries.map((entry, position) => {
            const key = String(entry?.key || entry?.code || `#${position}`);
            const code = normalizeStandardCode(entry?.code);
            const title = String(entry?.title || '').trim().slice(0, MAX_NAME_LENGTH);
            const description = String(entry?.description || '').trim().slice(0, MAX_DESCRIPTION_LENGTH);
            const framework = String(entry?.framework || '').trim().slice(0, 120);
            const base = { key, code, title, description, framework };

            if (!code && !description && !title) {
                return { ...base, status: 'invalid', error: 'A standard needs a code or a description' };
            }

            if (code) {
                const existing = context.byCode.get(code);
                if (!existing) {
                    return {
                        ...base,
                        status: 'new',
                        suggestedCode: code,
                        willCreate: {
                            code,
                            name: shortNameFrom({ title, description, code }),
                            description: description || title
                        }
                    };
                }

                const sameScope = subjectIdOf(existing) === String(subjectId || '')
                    && Number(existing?.gradeLevel) === Number(gradeLevel);
                const existingSummary = summarizeExisting(existing);

                if (!sameScope) {
                    return { ...base, status: 'clash', reason: 'different_scope', existing: existingSummary };
                }
                if (!description || normalizeDescription(existing.description) === normalizeDescription(description)) {
                    return { ...base, status: 'matched', standardId: existingSummary.standardId, existing: existingSummary };
                }
                return { ...base, status: 'clash', reason: 'description_differs', existing: existingSummary };
            }

            const descriptionKey = normalizeDescription(description || title);
            const existing = context.byDescription.get(descriptionKey);
            if (existing) {
                return {
                    ...base,
                    status: 'matched',
                    standardId: String(existing._id),
                    existing: summarizeExisting(existing)
                };
            }

            const autoCode = nextAutoCode();
            return {
                ...base,
                status: 'new',
                suggestedCode: autoCode,
                willCreate: {
                    code: autoCode,
                    name: shortNameFrom({ title, description, code: autoCode }),
                    description: description || title
                }
            };
        });

        return {
            entries: resolved,
            counts: {
                total: resolved.length,
                matched: resolved.filter((entry) => entry.status === 'matched').length,
                willCreate: resolved.filter((entry) => entry.status === 'new').length,
                clashes: resolved.filter((entry) => entry.status === 'clash').length,
                invalid: resolved.filter((entry) => entry.status === 'invalid').length
            },
            takenCodes: context.takenCodes
        };
    };

    const createOne = async ({ entry, code, context }) => {
        const payload = {
            school: context.schoolId,
            code,
            name: entry.title || shortNameFrom({ title: entry.title, description: entry.description, code }),
            description: entry.description || entry.title || code,
            subject: context.subjectId,
            gradeLevel: context.gradeLevel,
            createdBy: context.createdBy || null
        };
        if (!payload.description) payload.description = payload.name;

        try {
            const created = await models.Standard.create(payload);
            context.takenCodes.add(code);
            return {
                status: 'created',
                standardId: String(created._id),
                code: normalizeStandardCode(created.code),
                name: String(created.name || payload.name),
                description: String(created.description || payload.description),
                framework: entry.framework || ''
            };
        } catch (error) {
            // The unique (school, code) index can also be hit by a concurrent
            // import; the existing standard is then the correct match.
            if (error?.code === 11000) {
                const existing = await models.Standard.findOne({ school: context.schoolId, code }).lean();
                if (existing) {
                    return {
                        status: 'matched',
                        standardId: String(existing._id),
                        code: normalizeStandardCode(existing.code),
                        name: String(existing.name || ''),
                        description: String(existing.description || ''),
                        framework: String(existing.framework || '')
                    };
                }
            }
            throw error;
        }
    };

    /** Preview: what would be matched, created or needs a clash decision. */
    const prepare = async (payload) => {
        const standards = await loadStandards({ schoolId: payload.schoolId });
        const { entries, counts } = resolveAll({ ...payload, standards });
        return { entries, counts };
    };

    /**
     * Creates the missing standards as needed and returns one result per
     * input entry. `decisions` is keyed by entry key (falling back to the
     * normalised code): 'skip' | 'create' | 'use_existing' | 'keep_both'
     * ('custom' is accepted as the legacy spelling of 'create').
     */
    const ensureMany = async (payload) => {
        const standards = await loadStandards({ schoolId: payload.schoolId });
        const { entries: resolvedEntries, takenCodes } = resolveAll({ ...payload, standards });
        const context = {
            schoolId: payload.schoolId,
            subjectId: payload.subjectId,
            gradeLevel: Number(payload.gradeLevel),
            createdBy: payload.createdBy || null,
            takenCodes: new Set(takenCodes)
        };
        const decisions = payload.decisions || {};
        const decisionFor = (entry) => {
            const rawDecision = decisions[entry.key] ?? decisions[entry.code] ?? '';
            return rawDecision === 'custom' ? 'create' : rawDecision;
        };

        // Refuse before creating anything when a clash still needs a decision,
        // so a rejected import leaves no half-created standards behind.
        const undecidedClashes = resolvedEntries.filter(
            (entry) => entry.status === 'clash' && !decisionFor(entry)
        );
        if (undecidedClashes.length > 0) {
            return {
                entries: resolvedEntries.map((entry) => ({
                    key: entry.key,
                    status: undecidedClashes.includes(entry)
                        ? 'undecided'
                        : entry.status === 'invalid' ? 'invalid' : 'not_processed'
                })),
                counts: { total: resolvedEntries.length, matched: 0, created: 0, skipped: 0 },
                undecided: undecidedClashes.map((entry) => entry.code || entry.key),
                invalid: resolvedEntries
                    .filter((entry) => entry.status === 'invalid')
                    .map((entry) => entry.key)
            };
        }

        const entries = [];
        const undecided = [];
        const invalid = [];

        for (const entry of resolvedEntries) {
            const decision = decisionFor(entry);

            if (entry.status === 'invalid') {
                invalid.push(entry.key);
                entries.push({ key: entry.key, status: 'invalid', error: entry.error });
                continue;
            }

            if (entry.status === 'matched') {
                if (decision === 'skip') {
                    entries.push({ key: entry.key, status: 'skipped' });
                    continue;
                }
                entries.push({
                    key: entry.key,
                    status: 'matched',
                    standardId: entry.standardId,
                    code: entry.existing?.code || entry.code,
                    name: entry.existing?.name || entry.title,
                    description: entry.existing?.description || entry.description,
                    framework: entry.framework || '',
                    sourceType: 'school_defined'
                });
                continue;
            }

            if (entry.status === 'new') {
                if (decision === 'skip') {
                    entries.push({ key: entry.key, status: 'skipped' });
                    continue;
                }
                const created = await createOne({ entry, code: entry.suggestedCode, context });
                entries.push({ key: entry.key, ...created, sourceType: 'school_defined' });
                continue;
            }

            if (!decision) {
                undecided.push(entry.code || entry.key);
                entries.push({ key: entry.key, status: 'undecided', reason: entry.reason });
                continue;
            }
            if (decision === 'skip') {
                entries.push({ key: entry.key, status: 'skipped' });
                continue;
            }
            if (decision === 'use_existing') {
                entries.push({
                    key: entry.key,
                    status: 'matched',
                    standardId: entry.existing.standardId,
                    code: entry.existing.code,
                    name: entry.existing.name,
                    description: entry.existing.description,
                    framework: entry.framework || '',
                    sourceType: 'school_defined'
                });
                continue;
            }
            // "create" (and the legacy CSV spelling "custom") on a clash means
            // "keep both": the same code is already taken, so it gets a suffix.
            if (decision === 'keep_both' || decision === 'create') {
                const code = nextSuffixedCode(entry.code, context.takenCodes);
                const created = await createOne({ entry, code, context });
                entries.push({ key: entry.key, ...created, sourceType: 'school_defined' });
                continue;
            }

            undecided.push(entry.code || entry.key);
            entries.push({ key: entry.key, status: 'undecided', reason: entry.reason });
        }

        return {
            entries,
            counts: {
                total: entries.length,
                matched: entries.filter((entry) => entry.status === 'matched').length,
                created: entries.filter((entry) => entry.status === 'created').length,
                skipped: entries.filter((entry) => entry.status === 'skipped').length
            },
            undecided,
            invalid
        };
    };

    return { prepare, ensureMany };
};

export const standardCreationService = createStandardCreationService();

export default standardCreationService;
