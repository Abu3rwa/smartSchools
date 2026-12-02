import { curriculumRepository } from '../../curriculum/curriculumRepository.js';
import { assertCondition } from '../../curriculum/curriculumErrors.js';
import {
    buildLegacyUnitsFromSections,
    normalizeSections
} from '../../curriculum/curriculumMapServiceHelpers.js';
import { buildAuditEntry } from '../../curriculum/curriculumUtils.js';
import { ensureSectionKeys } from '../unitKeys.js';
import {
    standardCreationService,
    normalizeStandardDecisions,
    standardImportContext
} from '../standardCreationService.js';
import {
    MAX_CSV_BYTES,
    MAX_CSV_ROWS,
    buildCsvImportPlan,
    collectPlanStandards,
    countCodeOccurrences,
    parseCsvText
} from './curriculumCsvRows.js';

const standardContext = ({ map, plan }) => standardImportContext({
    map,
    unitLabel: (plan.units || [])[0]?.title || ''
});

const linkStandards = (entries = [], linker) => {
    const seen = new Set();
    const links = [];
    for (const entry of entries) {
        const link = linker(entry);
        if (!link) continue;
        const key = link.standardId || link.code;
        if (seen.has(key)) continue;
        seen.add(key);
        links.push(link);
    }
    return links;
};

const toItemPayload = (item, linker) => ({
    title: item.title,
    type: item.type,
    startWeek: item.startWeek,
    endWeek: item.endWeek,
    dateRange: item.dateRange,
    standards: linkStandards(item.standards || [], linker),
    skills: item.skills,
    learningObjectives: item.learningObjectives,
    essentialQuestions: item.essentialQuestions,
    activitiesResources: item.activitiesResources,
    plannedLessons: item.lessons.map((lesson) => ({
        title: lesson.title,
        date: lesson.date,
        standards: linkStandards(lesson.standards || [], linker)
    }))
});

const sameTitle = (left, right) => String(left || '').trim().toLowerCase() === String(right || '').trim().toLowerCase();

const nextItemOrder = (items = []) => items.reduce(
    (highest, item) => Math.max(highest, Number(item.orderIndex) || 0),
    -1
) + 1;

const mergeUnitsIntoSections = ({ map, units, format }) => {
    const sections = normalizeSections(map.sections || []);
    const stats = { addedUnits: 0, addedItems: 0, addedLessons: 0 };

    const findTargetSection = (unit) => {
        if (format === 'pacing') {
            return unit.mode === 'existing'
                ? sections.find((section) => section.unitKey === unit.unitKey)
                : null;
        }
        return sections.find((section) => sameTitle(section.title, unit.title));
    };

    for (const unit of units) {
        const target = findTargetSection(unit);
        if (target) {
            const startOrder = nextItemOrder(target.items);
            target.items = [
                ...target.items,
                ...unit.items.map((item, index) => ({ ...item, orderIndex: startOrder + index }))
            ];
        } else {
            sections.push({
                unitKey: '',
                title: unit.title,
                orderIndex: sections.length,
                sectionType: 'period',
                dateRange: { startDate: null, endDate: null },
                items: unit.items.map((item, index) => ({ ...item, orderIndex: index }))
            });
            stats.addedUnits += 1;
        }
        stats.addedItems += unit.items.length;
        stats.addedLessons += unit.items.reduce((sum, item) => sum + item.plannedLessons.length, 0);
    }

    return { sections, stats };
};

export const createCurriculumCsvImportService = ({
    repository = curriculumRepository,
    standardCreation = standardCreationService
} = {}) => {
    const prepareImport = async ({ map, csvText, options }) => {
        assertCondition(typeof csvText === 'string' && csvText.trim().length > 0, 400, 'CSV content is required', {
            code: 'CSV_REQUIRED'
        });
        assertCondition(Buffer.byteLength(csvText, 'utf8') <= MAX_CSV_BYTES, 413, 'The CSV file is larger than 1 MB', {
            code: 'CSV_TOO_LARGE'
        });

        const { format, rows } = parseCsvText({ csvText });
        assertCondition(rows.length <= MAX_CSV_ROWS, 400, `The CSV file has more than ${MAX_CSV_ROWS} rows`, {
            code: 'CSV_TOO_MANY_ROWS'
        });

        const plan = buildCsvImportPlan({ format, rows, map, options });
        const context = standardContext({ map, plan });
        const entries = collectPlanStandards(plan);
        const standards = entries.length > 0
            ? await standardCreation.prepare({ ...context, entries })
            : { entries: [], counts: { total: 0, matched: 0, willCreate: 0, clashes: 0, invalid: 0 } };

        return { format, plan, context, standards };
    };

    return {
        async previewCsvImport({ map, csvText, options }) {
            const prepared = await prepareImport({ map, csvText, options });
            const occurrences = countCodeOccurrences(prepared.plan);

            const standardEntries = prepared.standards.entries.map((entry) => ({
                key: entry.key,
                code: entry.code || entry.suggestedCode,
                title: entry.title,
                description: entry.description,
                status: entry.status,
                reason: entry.reason || '',
                suggestedCode: entry.suggestedCode || '',
                existing: entry.existing || null,
                occurrences: occurrences.get(entry.code) || 0
            }));

            return {
                format: prepared.format,
                unitsPreview: prepared.plan.units.map((unit) => ({
                    mode: unit.mode,
                    unitKey: unit.unitKey,
                    title: unit.title,
                    items: unit.items.map((item) => ({
                        title: item.title,
                        startWeek: item.startWeek,
                        endWeek: item.endWeek,
                        dateRange: item.dateRange,
                        lessonCount: item.lessons.length,
                        standardCodes: item.standardCodes
                    }))
                })),
                counts: prepared.plan.counts,
                warnings: prepared.plan.warnings,
                standards: {
                    entries: standardEntries,
                    counts: prepared.standards.counts
                },
                // Kept for the previous client: the codes that are not simply
                // matched, with how often each appears in the map.
                unmatchedCodes: standardEntries
                    .filter((entry) => entry.status !== 'matched' && entry.status !== 'invalid')
                    .map((entry) => ({ code: entry.code, occurrences: entry.occurrences }))
            };
        },

        async applyCsvImport({ req, map, csvText, options, standardDecisions, unmatchedCodeDecisions }) {
            const prepared = await prepareImport({ map, csvText, options });
            const decisions = normalizeStandardDecisions({ standardDecisions, unmatchedCodeDecisions });

            const entries = prepared.standards.entries.map((entry) => {
                const decision = decisions.get(entry.key);
                return {
                    key: entry.key,
                    code: decision?.code || entry.suggestedCode || entry.code,
                    title: entry.title,
                    description: entry.description,
                    framework: entry.framework
                };
            });
            const actionByKey = {};
            for (const entry of prepared.standards.entries) {
                const decision = decisions.get(entry.key);
                if (decision) actionByKey[entry.key] = decision.action;
            }

            const ensured = entries.length > 0
                ? await standardCreation.ensureMany({
                    ...prepared.context,
                    createdBy: req.user._id,
                    entries,
                    decisions: actionByKey
                })
                : { entries: [], counts: { total: 0, matched: 0, created: 0, skipped: 0 }, undecided: [] };

            assertCondition(ensured.undecided.length === 0, 400, 'Choose how to handle these standards before importing', {
                code: 'STANDARDS_DECISIONS_REQUIRED',
                details: { codes: ensured.undecided }
            });

            const linkByCode = new Map();
            for (const result of ensured.entries) {
                if (result.status !== 'matched' && result.status !== 'created') continue;
                linkByCode.set(result.key, {
                    standardId: result.standardId,
                    sourceType: 'school_defined',
                    code: result.code,
                    title: result.name || '',
                    description: result.description || '',
                    framework: result.framework || ''
                });
            }
            const linker = (entry) => linkByCode.get(entry.code) || null;

            const units = prepared.plan.units.map((unit) => ({
                ...unit,
                items: unit.items.map((item) => toItemPayload(item, linker))
            }));

            const { sections, stats } = mergeUnitsIntoSections({ map, units, format: prepared.format });
            const keyedSections = ensureSectionKeys(normalizeSections(sections));

            map.sections = keyedSections;
            map.units = buildLegacyUnitsFromSections({ sections: keyedSections });
            map.updatedBy = req.user._id;
            map.status = 'draft';
            if (!map.workflow) map.workflow = {};
            map.workflow.currentState = 'draft';
            if (!Array.isArray(map.auditTrail)) map.auditTrail = [];
            map.auditTrail.push(buildAuditEntry({
                action: 'csv_imported',
                actor: req.user._id,
                message: 'Imported lessons from CSV',
                meta: {
                    format: prepared.format,
                    counts: prepared.plan.counts,
                    addedUnits: stats.addedUnits,
                    addedItems: stats.addedItems,
                    addedLessons: stats.addedLessons,
                    standards: ensured.counts
                }
            }));

            await repository.saveCurriculumMap(map);

            return {
                format: prepared.format,
                counts: prepared.plan.counts,
                warnings: prepared.plan.warnings,
                ...stats,
                standards: ensured.counts
            };
        }
    };
};

export const curriculumCsvImportService = createCurriculumCsvImportService();
