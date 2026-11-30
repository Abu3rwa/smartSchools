import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { detectCsvFormat, normalizeHeader } from '../services/curriculumLoop/csvImport/curriculumCsvFormats.js';
import {
    MAX_CSV_BYTES,
    buildCsvImportPlan,
    cleanText,
    parseCsvDate,
    parseCsvText,
    weekStartForDate
} from '../services/curriculumLoop/csvImport/curriculumCsvRows.js';
import { resolveStandardMatches } from '../services/curriculumLoop/csvImport/curriculumCsvStandardMatcher.js';
import { createCurriculumCsvImportService } from '../services/curriculumLoop/csvImport/curriculumCsvImportService.js';
import { createCurriculumMapService } from '../services/curriculum/curriculumMapService.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'curriculumCsv');
const readFixture = (name) => fs.readFileSync(path.join(fixturesDir, name), 'utf8');

const makeMap = (overrides = {}) => ({
    _id: 'map-1',
    school: 'school-1',
    classId: 'class-1',
    subject: 'sub-1',
    grade: 5,
    status: 'draft',
    version: 1,
    structure: { itemLabel: 'Week' },
    planningTemplate: { weekStartDay: 'monday' },
    sections: [{
        unitKey: 'unit-4',
        title: 'Unit 4',
        orderIndex: 0,
        items: [{ itemKey: 'item-old', title: 'Existing lesson block', orderIndex: 0 }]
    }],
    workflow: {},
    auditTrail: [],
    ...overrides
});

const makeReq = (overrides = {}) => ({
    schoolId: 'school-1',
    departmentId: null,
    user: { _id: 'admin-1', role: 'admin', permissions: [] },
    params: { mapId: 'map-1' },
    query: {},
    body: {},
    ...overrides
});

const standardFinder = async ({ codes = [] } = {}) => codes.map((code) => ({
    _id: `std-${code}`,
    code,
    name: `Standard ${code}`,
    description: '',
    subject: 'sub-1',
    gradeLevel: 5
}));

const emptyStandardFinder = async () => [];

const PACING_CSV = [
    'Date,Instructional Group,Teaching Level,Lesson,Standards',
    '"Wednesday, Jan 21, 2026",Reading,,"Read Aloud","RL.5.1;RL.5.2"',
    '"Wednesday, Jan 21, 2026",Differentiated Instruction,Approaching Level,"Small group","RL.5.1"',
    '"Thursday, Jan 22, 2026",Reading,,"Write About It","RL.5.2"',
    '"Thursday, Jan 22, 2026",Reading,,"Write About It","RL.5.2"',
    ''
].join('\n');

const TEMPLATE_CSV = [
    'Unit,Week,Lesson,Date,Standards,Skills,Objectives,Essential Questions,Resources',
    'Unit A,1,Read,2026-01-21,RL.5.1;RL.5.2,Summarize,Identify theme,Why do we read?,Novel',
    'Unit A,1,Write,2026-01-22,RL.5.2,,Compare texts,,Anchor text',
    'Unit B,2,Discuss,,W.5.1,,,,'
].join('\n');

test('normalizeHeader lowercases and collapses whitespace', () => {
    assert.equal(normalizeHeader('  Essential   Questions '), 'essential questions');
    assert.equal(normalizeHeader('\uFEFFLesson'), 'lesson');
});

test('detectCsvFormat recognises pacing and template headers', () => {
    assert.equal(detectCsvFormat(['Date', 'Instructional Group', 'Teaching Level', 'Lesson', 'Standards']), 'pacing');
    assert.equal(detectCsvFormat(['Unit', 'Week', 'Lesson', 'Date', 'Standards']), 'template');
    assert.equal(detectCsvFormat(['Name', 'Score']), null);
});

test('cleanText decodes entities, normalises curly quotes and whitespace', () => {
    assert.equal(cleanText('“Frederick Douglass: Freedom’s Voice”'), '"Frederick Douglass: Freedom\'s Voice"');
    assert.equal(cleanText('Review Author&#96;s Perspective'), "Review Author's Perspective");
    assert.equal(cleanText('  Build   Knowledge  '), 'Build Knowledge');
});

test('parseCsvDate reads sample and ISO formats', () => {
    assert.equal(parseCsvDate('Wednesday, Jan 21, 2026').date.toISOString(), '2026-01-21T00:00:00.000Z');
    assert.equal(parseCsvDate('2026-02-03').date.toISOString(), '2026-02-03T00:00:00.000Z');
    assert.equal(parseCsvDate('2/3/2026').date.toISOString(), '2026-02-03T00:00:00.000Z');
    assert.equal(parseCsvDate('').invalid, false);
    assert.equal(parseCsvDate('someday').invalid, true);
});

test('weekStartForDate honours monday and sunday week starts', () => {
    const wednesday = new Date(Date.UTC(2026, 0, 21));
    assert.equal(weekStartForDate(wednesday, 'monday').toISOString(), '2026-01-19T00:00:00.000Z');
    assert.equal(weekStartForDate(wednesday, 'sunday').toISOString(), '2026-01-18T00:00:00.000Z');
});

test('sample pacing fixture parses, skips differentiation and groups by week', () => {
    const { format, rows } = parseCsvText({ csvText: readFixture('pacing-week1.csv') });
    assert.equal(format, 'pacing');
    assert.equal(rows.length, 115);

    const plan = buildCsvImportPlan({
        format,
        rows,
        map: makeMap(),
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 }
    });

    assert.equal(plan.counts.skippedDifferentiation, 74);
    assert.equal(plan.counts.skippedEmpty, 0);
    assert.equal(plan.counts.lessons, 41);
    assert.equal(plan.units[0].mode, 'existing');
    assert.equal(plan.units[0].title, 'Unit 4');
    assert.ok(plan.units[0].items.length >= 1);
    assert.equal(plan.units[0].items[0].title, 'Week 5');
    assert.equal(plan.units[0].items[0].startWeek, 5);
    assert.ok(plan.units[0].items[0].standardCodes.includes('RL.5.2') || plan.units[0].items[0].standardCodes.includes('SL.5.1'));
});

test('pacing plan requires a resolvable target unit', () => {
    const { format, rows } = parseCsvText({ csvText: PACING_CSV });
    assert.throws(() => buildCsvImportPlan({
        format,
        rows,
        map: makeMap(),
        options: { targetUnit: { mode: 'existing', unitKey: 'missing' } }
    }), (error) => error.code === 'TARGET_UNIT_MISSING');

    assert.throws(() => buildCsvImportPlan({
        format,
        rows,
        map: makeMap(),
        options: {}
    }), (error) => error.code === 'TARGET_UNIT_REQUIRED');
});

test('template plan groups rows by unit and week and unions list columns', () => {
    const { format, rows } = parseCsvText({ csvText: TEMPLATE_CSV });
    assert.equal(format, 'template');
    const plan = buildCsvImportPlan({ format, rows, map: makeMap(), options: {} });

    assert.equal(plan.units.length, 2);
    assert.deepEqual(plan.units.map((unit) => unit.title), ['Unit A', 'Unit B']);
    assert.equal(plan.counts.lessons, 3);
    const unitAWeek1 = plan.units[0].items[0];
    assert.equal(unitAWeek1.startWeek, 1);
    assert.deepEqual(unitAWeek1.skills, ['Summarize']);
    assert.deepEqual(unitAWeek1.learningObjectives, ['Identify theme', 'Compare texts']);
    assert.deepEqual(unitAWeek1.essentialQuestions, ['Why do we read?']);
    assert.deepEqual(unitAWeek1.activitiesResources, ['Novel', 'Anchor text']);
    assert.equal(unitAWeek1.lessons.length, 2);
});

test('duplicate lessons on the same date are dropped and invalid dates are counted', () => {
    const { format, rows } = parseCsvText({ csvText: PACING_CSV });
    const plan = buildCsvImportPlan({
        format,
        rows,
        map: makeMap(),
        options: { targetUnit: { mode: 'new', title: 'Unit 5' }, startWeek: 1 }
    });
    assert.equal(plan.counts.duplicates, 1);
    assert.equal(plan.counts.lessons, 2);
    assert.equal(plan.units[0].mode, 'new');
    assert.equal(plan.units[0].title, 'Unit 5');

    const invalidCsv = [
        'Unit,Week,Lesson,Date,Standards',
        'Unit A,1,Read,not a date,RL.5.1',
        ''
    ].join('\n');
    const invalidParsed = parseCsvText({ csvText: invalidCsv });
    const invalidPlan = buildCsvImportPlan({ format: invalidParsed.format, rows: invalidParsed.rows, map: makeMap() });
    assert.equal(invalidPlan.counts.invalidDates, 1);
    assert.equal(invalidPlan.units[0].items[0].lessons[0].date, null);
});

test('standard matcher prefers subject+grade matches and falls back school-wide', async () => {
    const standards = [
        { _id: 'score-wide', code: 'RL.5.1', name: 'Wrong scope', subject: 'sub-2', gradeLevel: 5 },
        { _id: 'exact', code: 'RL.5.1', name: 'Right scope', subject: 'sub-1', gradeLevel: 5 },
        { _id: 'fallback', code: 'W.5.1', name: 'Other subject', subject: 'sub-2', gradeLevel: 5 }
    ];
    const result = await resolveStandardMatches({
        schoolId: 'school-1',
        subjectId: 'sub-1',
        gradeLevel: 5,
        codes: ['rl.5.1', 'W.5.1', 'MISSING.1'],
        findStandards: async () => standards
    });

    assert.equal(result.matches['RL.5.1'].standardId, 'exact');
    assert.equal(result.matches['W.5.1'].standardId, 'fallback');
    assert.deepEqual(result.unmatchedCodes, ['MISSING.1']);
});

test('preview reports counts and unmatched codes without saving', async () => {
    let saveCount = 0;
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => { saveCount += 1; } },
        findStandards: emptyStandardFinder
    });

    const preview = await service.previewCsvImport({
        map: makeMap(),
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 }
    });

    assert.equal(preview.format, 'pacing');
    assert.equal(preview.counts.lessons, 2);
    assert.deepEqual(preview.unmatchedCodes.map((entry) => entry.code).sort(), ['RL.5.1', 'RL.5.2']);
    assert.equal(saveCount, 0);
});

test('apply appends items to the chosen unit and keeps existing content', async () => {
    const map = makeMap();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        findStandards: standardFinder
    });

    const result = await service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 },
        unmatchedCodeDecisions: {}
    });

    assert.equal(map.sections.length, 1);
    assert.equal(map.sections[0].unitKey, 'unit-4');
    assert.equal(map.sections[0].items[0].itemKey, 'item-old');
    assert.ok(map.sections[0].items.length >= 2);
    const imported = map.sections[0].items[1];
    assert.equal(imported.title, 'Week 5');
    assert.ok(imported.itemKey);
    assert.equal(imported.standards[0].sourceType, 'school_defined');
    assert.ok(imported.plannedLessons.length >= 1);
    assert.equal(map.status, 'draft');
    assert.equal(map.auditTrail.at(-1).action, 'csv_imported');
    assert.equal(result.addedLessons, 2);
    assert.equal(result.addedUnits, 0);
});

test('apply requires a decision for every unmatched standard code', async () => {
    const map = makeMap();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        findStandards: emptyStandardFinder
    });

    await assert.rejects(() => service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 },
        unmatchedCodeDecisions: { 'RL.5.1': 'skip' }
    }), (error) => {
        assert.equal(error.statusCode, 400);
        assert.equal(error.code, 'UNMATCHED_DECISIONS_REQUIRED');
        assert.deepEqual(error.details.codes, ['RL.5.2']);
        return true;
    });
});

test('apply honours skip and custom decisions', async () => {
    const map = makeMap();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        findStandards: emptyStandardFinder
    });

    await service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'new', title: 'Unit 5' }, startWeek: 1 },
        unmatchedCodeDecisions: { 'RL.5.1': 'skip', 'RL.5.2': 'custom' }
    });

    const imported = map.sections.at(-1).items[0];
    assert.deepEqual(imported.standards.map((link) => link.code), ['RL.5.2']);
    assert.equal(imported.standards[0].sourceType, 'custom_entry');
    assert.equal(imported.standards[0].standardId, null);
});

test('apply rejects oversized and over-row CSV payloads', async () => {
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => ({}) },
        findStandards: standardFinder
    });
    const options = { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 1 };

    await assert.rejects(
        () => service.applyCsvImport({ req: makeReq(), map: makeMap(), csvText: 'a'.repeat(MAX_CSV_BYTES + 1), options }),
        (error) => error.code === 'CSV_TOO_LARGE'
    );

    const tooManyRows = [
        'Date,Instructional Group,Teaching Level,Lesson,Standards',
        ...Array.from({ length: 1001 }, () => '2026-01-21,Reading,,Lesson,RL.5.1')
    ].join('\n');
    await assert.rejects(
        () => service.previewCsvImport({ map: makeMap(), csvText: tooManyRows, options }),
        (error) => error.code === 'CSV_TOO_MANY_ROWS'
    );
});

const makeMapService = ({ map = makeMap(), csvImportService } = {}) => createCurriculumMapService({
    repository: {
        findCurriculumMapById: async () => map,
        saveCurriculumMap: async () => map,
        findSchoolById: async () => ({ settings: { curriculum: {} } }),
        getTeacherScope: async () => ({ classSubjectKeys: ['class-1:sub-1'] })
    },
    notificationService: { notifyUsers: async () => ({ sent: 0 }) },
    csvImportService
});

test('map CSV preview delegates to the CSV service without writing', async () => {
    let previewArgs = null;
    const service = makeMapService({
        csvImportService: {
            previewCsvImport: async (args) => {
                previewArgs = args;
                return { format: 'pacing', unitsPreview: [], counts: {}, unmatchedCodes: [] };
            }
        }
    });

    const result = await service.previewCurriculumMapCsvImport({
        req: makeReq({ body: { csvText: 'x', options: { startWeek: 2 } } })
    });

    assert.equal(result.format, 'pacing');
    assert.equal(previewArgs.csvText, 'x');
    assert.equal(previewArgs.options.startWeek, 2);
});

test('map CSV apply rejects non-editable maps and version conflicts', async () => {
    const published = makeMapService({
        map: makeMap({ status: 'published' }),
        csvImportService: { applyCsvImport: async () => ({}) }
    });
    await assert.rejects(
        () => published.applyCurriculumMapCsvImport({ req: makeReq({ body: { csvText: 'x' } }) }),
        (error) => error.statusCode === 409
    );

    const draftMap = makeMap({ updatedAt: new Date('2026-01-01T00:00:00.000Z') });
    const conflicted = makeMapService({
        map: draftMap,
        csvImportService: { applyCsvImport: async () => ({}) }
    });
    await assert.rejects(
        () => conflicted.applyCurriculumMapCsvImport({
            req: makeReq({
                body: { csvText: 'x', expectedUpdatedAt: new Date('2026-02-01T00:00:00.000Z').toISOString() }
            })
        }),
        (error) => {
            assert.equal(error.statusCode, 409);
            assert.equal(error.code, 'VERSION_CONFLICT');
            return true;
        }
    );
});

test('map CSV apply rejects teachers outside the class-subject scope', async () => {
    const map = makeMap();
    const service = createCurriculumMapService({
        repository: {
            findCurriculumMapById: async () => map,
            saveCurriculumMap: async () => map,
            findSchoolById: async () => ({ settings: { curriculum: {} } }),
            getTeacherScope: async () => ({ classSubjectKeys: ['class-2:sub-1'] })
        },
        notificationService: { notifyUsers: async () => ({ sent: 0 }) },
        csvImportService: { applyCsvImport: async () => ({}) }
    });

    await assert.rejects(
        () => service.applyCurriculumMapCsvImport({
            req: makeReq({ user: { _id: 'teacher-1', role: 'teacher', permissions: [] }, body: { csvText: 'x' } })
        }),
        (error) => error.statusCode === 403
    );
});

test('map CSV apply saves and returns the hydrated map', async () => {
    let applied = false;
    const map = makeMap();
    const service = makeMapService({
        map,
        csvImportService: {
            applyCsvImport: async () => {
                applied = true;
                return { addedLessons: 0 };
            }
        }
    });

    const result = await service.applyCurriculumMapCsvImport({ req: makeReq({ body: { csvText: 'x' } }) });
    assert.equal(applied, true);
    assert.equal(result.map._id, 'map-1');
    assert.equal(result.map.sections[0].unitKey, 'unit-4');
    assert.equal(result.result.addedLessons, 0);
});
