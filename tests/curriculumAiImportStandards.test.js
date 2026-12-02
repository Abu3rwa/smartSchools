import test from 'node:test';
import assert from 'node:assert/strict';

import { createCurriculumAiImportService } from '../services/curriculum/curriculumAiImportService.js';
import { createStandardCreationService } from '../services/curriculumLoop/standardCreationService.js';

const SCHOOL = '65f000000000000000000001';
const SUBJECT = '65f000000000000000000003';
const OTHER_SUBJECT = '65f000000000000000000004';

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

const makeMap = (overrides = {}) => ({
    _id: 'map-1',
    school: SCHOOL,
    grade: 5,
    subject: { _id: SUBJECT, name: 'English Language Arts', code: 'ELA' },
    status: 'draft',
    version: 1,
    sections: [],
    workflow: {},
    auditTrail: [],
    ...overrides
});

const makeJob = (items = []) => ({
    _id: 'job-1',
    school: SCHOOL,
    mapId: 'map-1',
    status: 'completed',
    suggestedSections: [{ suggestionId: 'sec-1', title: 'Unit 1', items }]
});

const makeService = ({ job, map = makeMap(), standardCreation }) => {
    const state = { savedMap: null, savedJob: null };
    const service = createCurriculumAiImportService({
        repository: {
            saveCurriculumMap: async (saved) => { state.savedMap = saved; },
            saveCurriculumImportJob: async (saved) => { state.savedJob = saved; }
        },
        notificationService: {},
        standardCreation
    });
    return { service, state, map, job };
};

const req = { schoolId: SCHOOL, user: { _id: 'teacher-1' } };

const itemWith = (standards) => ({
    title: 'Week 1',
    standards,
    skills: [],
    learningObjectives: []
});

test('previewJobStandards reports matched and new standards without writing', async () => {
    const { service: standardCreation } = makeStandardCreation([
        { _id: 'std-existing', school: SCHOOL, code: 'RL.5.1', name: 'Quote accurately', description: 'Quote accurately from a text', subject: SUBJECT, gradeLevel: 5 }
    ]);
    const job = makeJob([itemWith([
        { code: 'RL.5.1', description: 'Quote accurately from a text' },
        { code: 'RL.5.2', description: 'Determine a theme' }
    ])]);
    const { service } = makeService({ job, standardCreation });

    const preview = await service.previewJobStandards({ map: makeMap(), job });

    assert.equal(preview.entries.length, 2);
    assert.equal(preview.entries.find((entry) => entry.code === 'RL.5.1').status, 'matched');
    assert.equal(preview.entries.find((entry) => entry.code === 'RL.5.2').status, 'new');
    assert.equal(preview.counts.matched, 1);
    assert.equal(preview.counts.willCreate, 1);
});

test('applying an AI job creates the standards and links every suggestion', async () => {
    const { service: standardCreation, store } = makeStandardCreation([
        { _id: 'std-existing', school: SCHOOL, code: 'RL.5.1', name: 'Quote', description: 'Quote', subject: SUBJECT, gradeLevel: 5 }
    ]);
    const job = makeJob([itemWith([
        { code: 'RL.5.1', description: 'Quote', isPriority: true },
        { code: 'RL.5.2', description: 'Theme' }
    ])]);
    const { service, state, map } = makeService({ job, standardCreation });
    job.suggestedSections[0].items[0].title = 'Week 1';

    await service.applyJobSuggestions({ req, map, job, body: { applyMode: 'all' } });

    const applied = state.savedMap.sections[0].items[0];
    assert.equal(applied.standards.length, 2);
    assert.ok(applied.standards.every((link) => link.sourceType === 'school_defined' && link.standardId));
    assert.equal(applied.standards.find((link) => link.code === 'RL.5.1').standardId, 'std-existing');
    assert.equal(applied.standards.find((link) => link.code === 'RL.5.1').isPriority, true);
    assert.equal(store.length, 2, 'only the missing standard is created');
    assert.equal(state.savedMap.auditTrail.at(-1).meta.standards.created, 1);
});

test('an undecided clash stops the apply before anything is saved or created', async () => {
    const { service: standardCreation, store } = makeStandardCreation([
        { _id: 'std-other', school: SCHOOL, code: 'RL.5.1', name: 'Other scope', description: 'Other', subject: OTHER_SUBJECT, gradeLevel: 5 }
    ]);
    const job = makeJob([itemWith([{ code: 'RL.5.1', description: 'Quote accurately' }])]);
    const { service, state, map } = makeService({ job, standardCreation });

    await assert.rejects(
        () => service.applyJobSuggestions({ req, map, job, body: { applyMode: 'all' } }),
        (error) => error.statusCode === 400
            && error.code === 'STANDARDS_DECISIONS_REQUIRED'
            && error.details.codes[0] === 'RL.5.1'
    );
    assert.equal(state.savedMap, null);
    assert.equal(store.length, 1);
});

test('use_existing links the clash to the existing standard', async () => {
    const { service: standardCreation } = makeStandardCreation([
        { _id: 'std-other', school: SCHOOL, code: 'RL.5.1', name: 'Other scope', description: 'Other', subject: OTHER_SUBJECT, gradeLevel: 5 }
    ]);
    const job = makeJob([itemWith([{ code: 'RL.5.1', description: 'Quote accurately' }])]);
    const { service, state, map } = makeService({ job, standardCreation });

    await service.applyJobSuggestions({
        req,
        map,
        job,
        body: { applyMode: 'all', standardDecisions: { 'RL.5.1': { action: 'use_existing' } } }
    });

    const link = state.savedMap.sections[0].items[0].standards[0];
    assert.equal(link.standardId, 'std-other');
});

test('skip drops the standard from the applied section', async () => {
    const { service: standardCreation } = makeStandardCreation();
    const job = makeJob([itemWith([
        { code: 'RL.5.1', description: 'Quote' },
        { code: 'RL.5.2', description: 'Theme' }
    ])]);
    const { service, state, map } = makeService({ job, standardCreation });

    await service.applyJobSuggestions({
        req,
        map,
        job,
        body: { applyMode: 'all', standardDecisions: { 'RL.5.1': { action: 'skip' } } }
    });

    const links = state.savedMap.sections[0].items[0].standards;
    assert.deepEqual(links.map((link) => link.code), ['RL.5.2']);
});

test('description-only standards get generated codes and are created', async () => {
    const { service: standardCreation, store } = makeStandardCreation();
    const job = makeJob([itemWith([{ code: '', title: 'Summarise the main idea', description: 'Summarise the main idea' }])]);
    const { service, state, map } = makeService({ job, standardCreation });

    await service.applyJobSuggestions({ req, map, job, body: { applyMode: 'all' } });

    assert.equal(store.length, 1);
    assert.equal(store[0].code, 'ELA-G5-U1-1');
    assert.equal(state.savedMap.sections[0].items[0].standards[0].code, 'ELA-G5-U1-1');
});

test('an edited code is used for the created standard and its link', async () => {
    const { service: standardCreation, store } = makeStandardCreation();
    const job = makeJob([itemWith([{ code: 'RL.5.2', description: 'Theme' }])]);
    const { service, state, map } = makeService({ job, standardCreation });

    await service.applyJobSuggestions({
        req,
        map,
        job,
        body: { applyMode: 'all', standardDecisions: { 'RL.5.2': { action: 'create', code: 'ELA.5.RL.2' } } }
    });

    assert.ok(store.some((standard) => standard.code === 'ELA.5.RL.2'));
    assert.equal(state.savedMap.sections[0].items[0].standards[0].code, 'ELA.5.RL.2');
});

test('a job with no standards still applies its sections', async () => {
    const { service: standardCreation } = makeStandardCreation();
    const job = makeJob([{ title: 'Week 1', skills: ['Summarise'], learningObjectives: ['Identify theme'] }]);
    const { service, state, map } = makeService({ job, standardCreation });

    await service.applyJobSuggestions({ req, map, job, body: { applyMode: 'all' } });

    assert.equal(state.savedMap.sections.length, 1);
    assert.deepEqual(state.savedMap.sections[0].items[0].standards, []);
    assert.deepEqual(state.savedMap.sections[0].items[0].skills, ['Summarise']);
});
