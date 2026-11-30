import { curriculumRepository } from '../../curriculum/curriculumRepository.js';
import { assertCondition } from '../../curriculum/curriculumErrors.js';
import {
    buildLegacyUnitsFromSections,
    normalizeSections
} from '../../curriculum/curriculumMapServiceHelpers.js';
import { buildAuditEntry } from '../../curriculum/curriculumUtils.js';
import { ensureSectionKeys } from '../unitKeys.js';
import {
    MAX_CSV_BYTES,
    MAX_CSV_ROWS,
    buildCsvImportPlan,
    collectPlanCodes,
    countCodeOccurrences,
    parseCsvText
} from './curriculumCsvRows.js';
import {
    findSchoolStandards,
    normalizeStandardCode,
    resolveStandardMatches
} from './curriculumCsvStandardMatcher.js';

const normalizeDecisions = (decisions = {}) => Object.entries(decisions || {}).reduce((result, [code, decision]) => {
    const normalized = normalizeStandardCode(code);
    if (normalized && (decision === 'skip' || decision === 'custom')) result[normalized] = decision;
    return result;
}, {});

const buildCodeLinker = ({ matches, decisions }) => (code) => {
    const normalized = normalizeStandardCode(code);
    if (matches[normalized]) return { ...matches[normalized] };
    if (decisions[normalized] === 'custom') {
        return {
            standardId: null,
            sourceType: 'custom_entry',
            code: normalized,
            title: '',
            description: '',
            framework: ''
        };
    }
    return null;
};

const linkCodes = (codes = [], linker) => {
    const seen = new Set();
    const links = [];
    for (const code of codes) {
        const link = linker(code);
        if (!link || seen.has(link.code)) continue;
        seen.add(link.code);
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
    standards: linkCodes(item.standardCodes, linker),
    skills: item.skills,
    learningObjectives: item.learningObjectives,
    essentialQuestions: item.essentialQuestions,
    activitiesResources: item.activitiesResources,
    plannedLessons: item.lessons.map((lesson) => ({
        title: lesson.title,
        date: lesson.date,
        standards: linkCodes(lesson.standardCodes, linker)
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
    findStandards = findSchoolStandards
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
        const matchResult = await resolveStandardMatches({
            schoolId: map.school?._id || map.school,
            subjectId: map.subject?._id || map.subject,
            gradeLevel: map.grade,
            codes: collectPlanCodes(plan),
            findStandards
        });

        return { format, plan, ...matchResult };
    };

    return {
        async previewCsvImport({ map, csvText, options }) {
            const prepared = await prepareImport({ map, csvText, options });
            const occurrences = countCodeOccurrences(prepared.plan);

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
                unmatchedCodes: prepared.unmatchedCodes.map((code) => ({
                    code,
                    occurrences: occurrences.get(code) || 0
                }))
            };
        },

        async applyCsvImport({ req, map, csvText, options, unmatchedCodeDecisions }) {
            const prepared = await prepareImport({ map, csvText, options });
            const decisions = normalizeDecisions(unmatchedCodeDecisions);
            const undecided = prepared.unmatchedCodes.filter((code) => !decisions[code]);
            assertCondition(undecided.length === 0, 400, 'Choose skip or keep for every unmatched standard code', {
                code: 'UNMATCHED_DECISIONS_REQUIRED',
                details: { codes: undecided }
            });

            const linker = buildCodeLinker({ matches: prepared.matches, decisions });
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
                    unmatchedCodes: prepared.unmatchedCodes
                }
            }));

            await repository.saveCurriculumMap(map);

            return {
                format: prepared.format,
                counts: prepared.plan.counts,
                warnings: prepared.plan.warnings,
                ...stats,
                unmatchedCodes: prepared.unmatchedCodes
            };
        }
    };
};

export const curriculumCsvImportService = createCurriculumCsvImportService();
