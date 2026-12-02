import { parse } from 'csv-parse/sync';
import { createHttpError } from '../../curriculum/curriculumErrors.js';
import { csvHeaderToField, detectCsvFormat } from './curriculumCsvFormats.js';

export const MAX_CSV_ROWS = 1000;
export const MAX_CSV_BYTES = 1024 * 1024;

const MONTH_INDEX = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

const decodingEntities = (text) => text
    .replace(/&#96;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');

export const cleanText = (value = '') => decodingEntities(String(value ?? ''))
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

export const splitList = (value = '') => String(value || '')
    .split(';')
    .map((item) => cleanText(item))
    .filter(Boolean);

const isValidUtcDate = ({ year, month, day }) => {
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCFullYear() === year
        && date.getUTCMonth() === month
        && date.getUTCDate() === day
        ? date
        : null;
};

export const parseCsvDate = (value = '') => {
    const text = cleanText(value);
    if (!text) return { date: null, invalid: false };

    let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (match) {
        const date = isValidUtcDate({ year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) });
        return { date, invalid: !date };
    }

    match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (match) {
        const date = isValidUtcDate({ year: Number(match[3]), month: Number(match[1]) - 1, day: Number(match[2]) });
        return { date, invalid: !date };
    }

    match = text.match(/^(?:[A-Za-z]+,\s*)?([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
    if (match) {
        const month = MONTH_INDEX[match[1].slice(0, 3).toLowerCase()];
        if (month === undefined) return { date: null, invalid: true };
        const date = isValidUtcDate({ year: Number(match[3]), month, day: Number(match[2]) });
        return { date, invalid: !date };
    }

    return { date: null, invalid: true };
};

const WEEK_START_OFFSETS = { sunday: 0, monday: 1, saturday: 6 };
const DAY_MS = 24 * 60 * 60 * 1000;

export const weekStartForDate = (date, weekStartDay = 'monday') => {
    const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const offset = WEEK_START_OFFSETS[weekStartDay] ?? 1;
    const distance = ((day.getUTCDay() - offset) % 7 + 7) % 7;
    return new Date(day.getTime() - distance * DAY_MS);
};

const toWeekNumber = (value) => {
    const match = String(value ?? '').match(/(\d+)/);
    if (!match) return null;
    const number = Number(match[1]);
    return Number.isInteger(number) && number >= 1 && number <= 53 ? number : null;
};

const normalizeRow = (record = {}) => {
    const row = {};
    for (const [header, value] of Object.entries(record)) {
        const field = csvHeaderToField(header);
        if (field) row[field] = value;
    }

    const date = parseCsvDate(row.date);
    return {
        dateRaw: cleanText(row.date),
        date: date.date,
        dateInvalid: date.invalid,
        instructionalGroup: cleanText(row.instructionalGroup),
        teachingLevel: cleanText(row.teachingLevel),
        lesson: cleanText(row.lesson),
        standardsText: cleanText(row.standards),
        unit: cleanText(row.unit),
        weekRaw: cleanText(row.week),
        week: toWeekNumber(row.week),
        skills: cleanText(row.skills),
        objectives: cleanText(row.objectives),
        essentialQuestions: cleanText(row.essentialQuestions),
        resources: cleanText(row.resources)
    };
};

export const parseCsvText = ({ csvText = '' } = {}) => {
    let records;
    try {
        records = parse(csvText, {
            bom: true,
            columns: true,
            skip_empty_lines: true,
            relax_column_count: true,
            trim: true
        });
    } catch (error) {
        throw createHttpError(400, 'The CSV file could not be read. Check the file and try again.', {
            code: 'CSV_INVALID',
            details: { reason: error?.message || '' }
        });
    }

    const headers = records.length > 0 ? Object.keys(records[0]) : [];
    const format = detectCsvFormat(headers);
    if (!format) {
        throw createHttpError(400, 'The CSV headers do not match a supported pacing or template format.', {
            code: 'CSV_FORMAT_UNSUPPORTED'
        });
    }

    return {
        format,
        headers,
        rows: records.map(normalizeRow)
    };
};

const uniqueCodes = (codes = []) => {
    const seen = new Set();
    const result = [];
    for (const code of codes) {
        const normalized = cleanText(code).toUpperCase();
        if (!normalized || seen.has(normalized)) continue;
        seen.add(normalized);
        result.push(normalized);
    }
    return result;
};

const mergeStandardEntries = (entries = []) => {
    const byCode = new Map();
    for (const entry of entries) {
        const existing = byCode.get(entry.code);
        if (existing) {
            if (!existing.description && entry.description) existing.description = entry.description;
            continue;
        }
        byCode.set(entry.code, { ...entry });
    }
    return [...byCode.values()];
};

// Standards cells split on | ; or , and may pair a code with a description as
// "RL.5.1 – Quote accurately from a text".
export const parseStandardsCell = (value = '') => parseStandardParts(String(value || '').split(/[|;,]/));

const parseStandardParts = (parts = []) => {
    const entries = [];
    for (const part of parts) {
        const text = cleanText(part);
        if (!text) continue;
        const match = text.match(/^(.*?)\s+[–—-]\s+(.*)$/);
        const code = cleanText(match ? match[1] : text).toUpperCase();
        if (!code) continue;
        entries.push({ code, description: match ? cleanText(match[2]) : '' });
    }
    return mergeStandardEntries(entries);
};

const collectItemCodes = (item) => uniqueCodes([
    ...(item.standardCodes || []),
    ...(item.lessons || []).flatMap((lesson) => (lesson.standards || []).map((entry) => entry.code))
]);

const makeEmptyCounts = (rowCount) => ({
    rows: rowCount,
    lessons: 0,
    skippedDifferentiation: 0,
    skippedEmpty: 0,
    invalidDates: 0,
    duplicates: 0,
    invalidWeeks: 0,
    missingUnits: 0
});

const sortBuckets = (buckets) => [...buckets.values()].sort((left, right) => {
    const leftKey = left.key === 'undated' ? Number.POSITIVE_INFINITY : Date.parse(left.key);
    const rightKey = right.key === 'undated' ? Number.POSITIVE_INFINITY : Date.parse(right.key);
    return leftKey - rightKey;
});

const buildPacingBuckets = ({ rows, weekStartDay, counts }) => {
    const buckets = new Map();
    let lastBucketKey = null;

    for (const row of rows) {
        if (row.teachingLevel) {
            counts.skippedDifferentiation += 1;
            continue;
        }
        if (!row.lesson) {
            counts.skippedEmpty += 1;
            continue;
        }
        if (row.dateInvalid) counts.invalidDates += 1;

        const key = row.date
            ? weekStartForDate(row.date, weekStartDay).toISOString().slice(0, 10)
            : (lastBucketKey || 'undated');

        if (!buckets.has(key)) {
            buckets.set(key, { key, startDate: null, endDate: null, lessons: new Map() });
        }
        const bucket = buckets.get(key);
        if (row.date) {
            if (!bucket.startDate || row.date < bucket.startDate) bucket.startDate = row.date;
            if (!bucket.endDate || row.date > bucket.endDate) bucket.endDate = row.date;
            lastBucketKey = key;
        }

        const dedupeKey = `${row.lesson.toLowerCase()}|${row.date ? row.date.toISOString().slice(0, 10) : ''}`;
        if (bucket.lessons.has(dedupeKey)) {
            counts.duplicates += 1;
            continue;
        }
        bucket.lessons.set(dedupeKey, {
            title: row.lesson,
            date: row.date || null,
            standards: parseStandardsCell(row.standardsText)
        });
    }

    return sortBuckets(buckets);
};

const buildPacingUnit = ({ map, buckets, options, counts, warnings }) => {
    const itemLabel = map?.structure?.itemLabel || 'Week';
    const startWeek = Number(options?.startWeek) || 1;
    const items = [];

    buckets.forEach((bucket, index) => {
        const weekNumber = startWeek + index;
        if (weekNumber > 53) {
            warnings.push({ code: 'week_out_of_range', count: bucket.lessons.size });
            return;
        }
        const lessons = [...bucket.lessons.values()];
        counts.lessons += lessons.length;
        const standards = mergeStandardEntries(lessons.flatMap((lesson) => lesson.standards));
        items.push({
            title: `${itemLabel} ${weekNumber}`,
            type: 'instructional_block',
            startWeek: weekNumber,
            endWeek: weekNumber,
            dateRange: { startDate: bucket.startDate, endDate: bucket.endDate },
            standardCodes: standards.map((entry) => entry.code),
            standards,
            lessons,
            skills: [],
            learningObjectives: [],
            essentialQuestions: [],
            activitiesResources: []
        });
    });

    const target = options?.targetUnit;
    if (target?.mode === 'existing') {
        const section = (map?.sections || []).find((entry) => String(entry.unitKey) === String(target.unitKey));
        if (!section) {
            throw createHttpError(400, 'The selected unit is no longer in this map. Reload and choose again.', {
                code: 'TARGET_UNIT_MISSING'
            });
        }
        return { mode: 'existing', unitKey: String(section.unitKey), title: cleanText(section.title), items };
    }

    const title = cleanText(target?.title);
    if (!title) {
        throw createHttpError(400, 'Choose a target unit or enter a title for a new unit.', {
            code: 'TARGET_UNIT_REQUIRED'
        });
    }
    return { mode: 'new', unitKey: '', title, items };
};

const buildTemplateUnits = ({ rows, counts, itemLabel }) => {
    const units = new Map();

    for (const row of rows) {
        if (row.teachingLevel) {
            counts.skippedDifferentiation += 1;
            continue;
        }
        if (!row.lesson) {
            counts.skippedEmpty += 1;
            continue;
        }
        if (row.dateInvalid) counts.invalidDates += 1;
        const unitTitle = row.unit;
        if (!unitTitle) {
            counts.missingUnits += 1;
            continue;
        }
        if (!row.week) {
            counts.invalidWeeks += 1;
            continue;
        }

        if (!units.has(unitTitle)) {
            units.set(unitTitle, { mode: 'template', unitKey: '', title: unitTitle, itemsByWeek: new Map() });
        }
        const unit = units.get(unitTitle);
        if (!unit.itemsByWeek.has(row.week)) {
            unit.itemsByWeek.set(row.week, {
                week: row.week,
                startDate: null,
                endDate: null,
                lessons: new Map(),
                skills: [],
                learningObjectives: [],
                essentialQuestions: [],
                activitiesResources: []
            });
        }
        const item = unit.itemsByWeek.get(row.week);
        if (row.date) {
            if (!item.startDate || row.date < item.startDate) item.startDate = row.date;
            if (!item.endDate || row.date > item.endDate) item.endDate = row.date;
        }
        const dedupeKey = `${row.lesson.toLowerCase()}|${row.date ? row.date.toISOString().slice(0, 10) : ''}`;
        if (item.lessons.has(dedupeKey)) {
            counts.duplicates += 1;
            continue;
        }
        item.lessons.set(dedupeKey, {
            title: row.lesson,
            date: row.date || null,
            standards: parseStandardsCell(row.standardsText)
        });
        item.skills.push(...splitList(row.skills));
        item.learningObjectives.push(...splitList(row.objectives));
        item.essentialQuestions.push(...splitList(row.essentialQuestions));
        item.activitiesResources.push(...splitList(row.resources));
    }

    return [...units.values()].map((unit) => {
        const items = [...unit.itemsByWeek.values()]
            .sort((left, right) => left.week - right.week)
            .map((item) => {
                const lessons = [...item.lessons.values()];
                counts.lessons += lessons.length;
                const standards = mergeStandardEntries(lessons.flatMap((lesson) => lesson.standards));
                return {
                    title: `${itemLabel} ${item.week}`,
                    type: 'instructional_block',
                    startWeek: item.week,
                    endWeek: item.week,
                    dateRange: { startDate: item.startDate, endDate: item.endDate },
                    standardCodes: standards.map((entry) => entry.code),
                    standards,
                    lessons,
                    skills: [...new Set(item.skills)],
                    learningObjectives: [...new Set(item.learningObjectives)],
                    essentialQuestions: [...new Set(item.essentialQuestions)],
                    activitiesResources: [...new Set(item.activitiesResources)]
                };
            });
        return { mode: 'template', unitKey: '', title: unit.title, items };
    });
};

export const buildCsvImportPlan = ({ format, rows = [], map, options }) => {
    const counts = makeEmptyCounts(rows.length);
    const warnings = [];

    if (format === 'pacing') {
        const weekStartDay = map?.planningTemplate?.weekStartDay || 'monday';
        const buckets = buildPacingBuckets({ rows, weekStartDay, counts });
        const unit = buildPacingUnit({ map, buckets, options, counts, warnings });
        return { warnings, counts, units: [unit] };
    }

    if (format === 'template') {
        const itemLabel = map?.structure?.itemLabel || 'Week';
        const units = buildTemplateUnits({ rows, counts, itemLabel });
        return { warnings, counts, units };
    }

    throw createHttpError(400, 'The CSV headers do not match a supported pacing or template format.', {
        code: 'CSV_FORMAT_UNSUPPORTED'
    });
};

export const collectPlanStandards = (plan) => {
    const entries = [];
    for (const unit of plan.units || []) {
        for (const item of unit.items || []) {
            for (const lesson of item.lessons || []) {
                entries.push(...(lesson.standards || []));
            }
            entries.push(...(item.standards || []));
        }
    }
    return mergeStandardEntries(entries);
};

export const collectPlanCodes = (plan) => collectPlanStandards(plan).map((entry) => entry.code);

export const countCodeOccurrences = (plan) => {
    const counts = new Map();
    for (const unit of plan.units || []) {
        for (const item of unit.items || []) {
            for (const code of collectItemCodes(item)) {
                counts.set(code, (counts.get(code) || 0) + 1);
            }
        }
    }
    return counts;
};
