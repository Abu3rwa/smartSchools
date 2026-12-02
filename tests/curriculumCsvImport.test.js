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
import { createStandardCreationService } from '../services/curriculumLoop/standardCreationService.js';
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

const makeStandardCreation = (standards = []) => {
    const store = standards.map((standard) => ({ isActive: true, ...standard }));
    let nextId = 1;
    const model = {
        find(query) {
            const matches = store.filter((standard) => String(standard.school) === String(query.school)
                && standard.isActive !== false);
            return {
                select() {
                    return this;
                },
                async lean() {
                    return matches.map((standard) => ({ ...standard }));
                }
            };
        },
        async create(payload) {
            const duplicate = store.find((standard) => String(standard.school) === String(payload.school)
                && standard.code === payload.code);
            if (duplicate) {
                const error = new Error('E11000 duplicate key error');
                error.code = 11000;
                throw error;
            }
            const created = { _id: `std-${nextId}`, isActive: true, ...payload };
            nextId += 1;
            store.push(created);
            return created;
        },
        findOne(query) {
            const found = store.find((standard) => String(standard.school) === String(query.school)
                && standard.code === query.code);
            return { async lean() { return found ? { ...found } : null; } };
        }
    };
    return { service: createStandardCreationService({ models: { Standard: model } }), store };
};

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

test('preview reports the standards that will be created without saving', async () => {
    let saveCount = 0;
    const { service: standardCreation } = makeStandardCreation();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => { saveCount += 1; } },
        standardCreation
    });

    const preview = await service.previewCsvImport({
        map: makeMap(),
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 }
    });

    assert.equal(preview.format, 'pacing');
    assert.equal(preview.counts.lessons, 2);
    const entries = preview.standards.entries;
    assert.deepEqual(entries.map((entry) => entry.code).sort(), ['RL.5.1', 'RL.5.2']);
    assert.ok(entries.every((entry) => entry.status === 'new'));
    assert.equal(preview.standards.counts.willCreate, 2);
    assert.deepEqual(preview.unmatchedCodes.map((entry) => entry.code).sort(), ['RL.5.1', 'RL.5.2']);
    assert.equal(saveCount, 0);
});

test('pacing standards cells split on | ; and , and carry "code – description"', () => {
    const csv = [
        'Date,Instructional Group,Teaching Level,Lesson,Standards',
        '2026-01-21,Reading,,"Read Aloud","RL.5.1 – Quote accurately|RL.5.2,W.5.3;SL.5.1"',
        ''
    ].join('\n');
    const { format, rows } = parseCsvText({ csvText: csv });
    const plan = buildCsvImportPlan({
        format,
        rows,
        map: makeMap(),
        options: { targetUnit: { mode: 'new', title: 'Unit 5' }, startWeek: 1 }
    });

    const item = plan.units[0].items[0];
    assert.deepEqual(item.standards, [
        { code: 'RL.5.1', description: 'Quote accurately' },
        { code: 'RL.5.2', description: '' },
        { code: 'W.5.3', description: '' },
        { code: 'SL.5.1', description: '' }
    ]);
    assert.deepEqual(item.lessons[0].standards, item.standards);
});

test('apply appends items to the chosen unit, creates the standards and keeps existing content', async () => {
    const map = makeMap();
    const { service: standardCreation, store } = makeStandardCreation();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        standardCreation
    });

    const result = await service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 }
    });

    assert.equal(map.sections.length, 1);
    assert.equal(map.sections[0].unitKey, 'unit-4');
    assert.equal(map.sections[0].items[0].itemKey, 'item-old');
    assert.ok(map.sections[0].items.length >= 2);
    const imported = map.sections[0].items[1];
    assert.equal(imported.title, 'Week 5');
    assert.ok(imported.itemKey);
    assert.equal(imported.standards[0].sourceType, 'school_defined');
    assert.ok(imported.standards.every((link) => link.standardId));
    assert.ok(imported.plannedLessons.length >= 1);
    assert.equal(store.length, 2);
    assert.equal(result.standards.created, 2);
    assert.equal(map.status, 'draft');
    assert.equal(map.auditTrail.at(-1).action, 'csv_imported');
    assert.equal(map.auditTrail.at(-1).meta.standards.created, 2);
    assert.equal(result.addedLessons, 2);
    assert.equal(result.addedUnits, 0);
});

test('apply reuses an existing standard when the code already matches', async () => {
    const map = makeMap();
    const { service: standardCreation, store } = makeStandardCreation([
        { _id: 'std-existing', school: 'school-1', code: 'RL.5.1', name: 'Quote accurately', description: 'Quote accurately', subject: 'sub-1', gradeLevel: 5 },
        { _id: 'std-existing-2', school: 'school-1', code: 'RL.5.2', name: 'Theme', description: 'Determine theme', subject: 'sub-1', gradeLevel: 5 }
    ]);
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        standardCreation
    });

    const result = await service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 }
    });

    const imported = map.sections[0].items[1];
    assert.deepEqual(imported.standards.map((link) => link.standardId).sort(), ['std-existing', 'std-existing-2']);
    assert.equal(result.standards.matched, 2);
    assert.equal(store.length, 2);
});

test('apply refuses undecided clashes before saving or creating anything', async () => {
    const map = makeMap();
    const { service: standardCreation, store } = makeStandardCreation([
        { _id: 'std-other-scope', school: 'school-1', code: 'RL.5.1', name: 'Other scope', description: 'Other', subject: 'sub-2', gradeLevel: 5 }
    ]);
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        standardCreation
    });
    const before = JSON.stringify(map.sections);

    await assert.rejects(() => service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'existing', unitKey: 'unit-4' }, startWeek: 5 }
    }), (error) => {
        assert.equal(error.statusCode, 400);
        assert.equal(error.code, 'STANDARDS_DECISIONS_REQUIRED');
        assert.deepEqual(error.details.codes, ['RL.5.1']);
        return true;
    });

    assert.equal(store.length, 1, 'no placeholder standard should be created');
    assert.equal(JSON.stringify(map.sections), before);
    assert.equal(map.auditTrail.length, 0);
});

test('apply honours skip, the legacy custom value and use_existing', async () => {
    const map = makeMap();
    const { service: standardCreation, store } = makeStandardCreation([
        { _id: 'std-other-scope', school: 'school-1', code: 'RL.5.1', name: 'Other scope', description: 'Other', subject: 'sub-2', gradeLevel: 5 }
    ]);
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        standardCreation
    });

    const result = await service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'new', title: 'Unit 5' }, startWeek: 1 },
        standardDecisions: {
            'RL.5.1': { action: 'use_existing' },
            'RL.5.2': { action: 'skip' }
        }
    });

    const imported = map.sections.at(-1).items[0];
    assert.deepEqual(imported.standards, [{
        standardId: 'std-other-scope',
        sourceType: 'school_defined',
        code: 'RL.5.1',
        title: 'Other scope',
        description: 'Other',
        framework: ''
    }]);
    assert.equal(result.standards.matched, 1);
    assert.equal(result.standards.skipped, 1);
    assert.equal(store.length, 1);

    const customMap = makeMap();
    const custom = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => customMap },
        standardCreation
    });
    await custom.applyCsvImport({
        req: makeReq(),
        map: customMap,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'new', title: 'Unit 5' }, startWeek: 1 },
        unmatchedCodeDecisions: { 'RL.5.1': 'custom', 'RL.5.2': 'custom' }
    });

    const customItems = customMap.sections.at(-1).items;
    const createdLinks = customItems.flatMap((item) => item.standards);
    assert.ok(createdLinks.length >= 1);
    assert.ok(createdLinks.every((link) => link.sourceType === 'school_defined' && link.standardId));
    assert.ok(store.length >= 3, 'custom creates real standards');
});

test('an edited code is used for the new standard and its link', async () => {
    const map = makeMap();
    const { service: standardCreation, store } = makeStandardCreation();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        standardCreation
    });

    await service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: PACING_CSV,
        options: { targetUnit: { mode: 'new', title: 'Unit 5' }, startWeek: 1 },
        standardDecisions: {
            'RL.5.1': { action: 'create', code: 'ELA.5.RL.1' }
        }
    });

    assert.ok(store.some((standard) => standard.code === 'ELA.5.RL.1'));
    const links = map.sections.at(-1).items.flatMap((item) => item.standards);
    assert.ok(links.some((link) => link.code === 'ELA.5.RL.1'));
});

test('a CSV with no standards still imports', async () => {
    const map = makeMap();
    const { service: standardCreation } = makeStandardCreation();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => map },
        standardCreation
    });
    const csv = [
        'Unit,Week,Lesson,Date',
        'Unit C,3,Independent reading,2026-02-02',
        ''
    ].join('\n');

    const result = await service.applyCsvImport({
        req: makeReq(),
        map,
        csvText: csv,
        options: {}
    });

    const imported = map.sections.find((section) => section.title === 'Unit C').items[0];
    assert.deepEqual(imported.standards, []);
    assert.equal(result.standards.total, 0);
    assert.equal(result.addedLessons, 1);
});

test('apply rejects oversized and over-row CSV payloads', async () => {
    const { service: standardCreation } = makeStandardCreation();
    const service = createCurriculumCsvImportService({
        repository: { saveCurriculumMap: async () => ({}) },
        standardCreation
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
