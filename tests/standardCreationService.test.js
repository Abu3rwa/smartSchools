import test from 'node:test';
import assert from 'node:assert/strict';

import {
    createStandardCreationService,
    normalizeDescription
} from '../services/curriculumLoop/standardCreationService.js';

const SCHOOL = '65f000000000000000000001';
const OTHER_SCHOOL = '65f000000000000000000009';
const SUBJECT = '65f000000000000000000003';
const OTHER_SUBJECT = '65f000000000000000000004';
const USER = '65f0000000000000000000aa';

const makeStandardModel = ({ standards = [] } = {}) => {
    const store = standards.map((standard) => ({ isActive: true, ...standard }));
    const calls = { find: [], create: [], findOne: [] };
    let nextId = 1;

    const model = {
        find(query) {
            calls.find.push(query);
            const matches = store.filter((standard) => String(standard.school) === String(query.school)
                && (query.isActive === undefined || Boolean(standard.isActive) === Boolean(query.isActive)));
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
            calls.create.push(payload);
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
            calls.findOne.push(query);
            const found = store.find((standard) => String(standard.school) === String(query.school)
                && standard.code === query.code);
            return { async lean() { return found ? { ...found } : null; } };
        }
    };

    return { model, store, calls };
};

const makeService = (options = {}) => {
    const fake = makeStandardModel(options);
    const service = createStandardCreationService({ models: { Standard: fake.model } });
    return { service, ...fake };
};

const payload = (overrides = {}) => ({
    schoolId: SCHOOL,
    subjectId: SUBJECT,
    subjectCode: 'ELA',
    subjectName: 'English Language Arts',
    gradeLevel: 5,
    unitLabel: 'Unit 4',
    createdBy: USER,
    ...overrides
});

const existingStandard = (overrides = {}) => ({
    _id: 'std-existing',
    school: SCHOOL,
    code: 'RL.5.1',
    name: 'Quote accurately',
    description: 'Quote accurately from a text when explaining what it says',
    subject: SUBJECT,
    gradeLevel: 5,
    ...overrides
});

test('normalizeDescription ignores case, punctuation and spacing', () => {
    assert.equal(
        normalizeDescription('Quote  accurately, from a Text!'),
        'quote accurately from a text'
    );
});

test('a code that already exists for the same subject and grade matches', async () => {
    const { service, calls } = makeService({ standards: [existingStandard()] });

    const result = await service.prepare(payload({
        entries: [{ key: 'RL.5.1', code: 'rl.5.1', description: 'Quote accurately from a text when explaining what it says' }]
    }));

    assert.equal(result.entries[0].status, 'matched');
    assert.equal(result.entries[0].standardId, 'std-existing');
    assert.deepEqual(result.counts, { total: 1, matched: 1, willCreate: 0, clashes: 0, invalid: 0 });
    assert.equal(calls.create.length, 0);
});

test('a code used by another grade level and subject is a scope clash, never a silent match', async () => {
    const { service } = makeService({
        standards: [existingStandard({ gradeLevel: 6, subject: OTHER_SUBJECT })]
    });

    const result = await service.prepare(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Quote accurately' }]
    }));

    assert.equal(result.entries[0].status, 'clash');
    assert.equal(result.entries[0].reason, 'different_scope');
    assert.equal(result.entries[0].existing.code, 'RL.5.1');
});

test('the same code with a different description is a clash the teacher must decide', async () => {
    const { service } = makeService({ standards: [existingStandard()] });

    const result = await service.prepare(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Something else entirely' }]
    }));

    assert.equal(result.entries[0].status, 'clash');
    assert.equal(result.entries[0].reason, 'description_differs');
    assert.equal(result.counts.clashes, 1);
});

test('a description-only standard matches an existing one on normalised text', async () => {
    const { service } = makeService({ standards: [existingStandard({ code: 'RL.5.1' })] });

    const result = await service.prepare(payload({
        entries: [{
            key: '#1',
            description: 'quote ACCURATELY from a text — when explaining what it says.'
        }]
    }));

    assert.equal(result.entries[0].status, 'matched');
    assert.equal(result.entries[0].standardId, 'std-existing');
});

test('a description-only standard gets a readable Q9 code that avoids taken codes', async () => {
    const { service } = makeService({
        standards: [existingStandard({ _id: 'std-taken', code: 'ELA-G5-U4-1', gradeLevel: 2 })]
    });

    const result = await service.prepare(payload({
        entries: [
            { key: 'a', description: 'First brand new standard' },
            { key: 'b', description: 'Second brand new standard' }
        ]
    }));

    assert.equal(result.entries[0].status, 'new');
    assert.equal(result.entries[0].suggestedCode, 'ELA-G5-U4-2');
    assert.equal(result.entries[1].suggestedCode, 'ELA-G5-U4-3');
    assert.equal(result.counts.willCreate, 2);
});

test('the auto code falls back to the subject name initials when no code exists', async () => {
    const { service } = makeService();

    const result = await service.prepare(payload({
        subjectCode: '',
        entries: [{ key: 'a', description: 'Brand new standard' }]
    }));

    assert.equal(result.entries[0].suggestedCode, 'ELA-G5-U4-1');
});

test('an entry with no code, title or description is marked invalid', async () => {
    const { service } = makeService();

    const result = await service.prepare(payload({ entries: [{ key: 'empty' }] }));

    assert.equal(result.entries[0].status, 'invalid');
    assert.equal(result.counts.invalid, 1);
});

test('ensureMany creates missing standards scoped to the school, subject and grade', async () => {
    const { service, calls, store } = makeService();

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', title: 'Quote accurately', description: 'Quote accurately from a text' }]
    }));

    assert.equal(result.entries[0].status, 'created');
    assert.equal(result.entries[0].standardId, 'std-1');
    assert.equal(result.entries[0].sourceType, 'school_defined');
    assert.equal(calls.create.length, 1);
    assert.deepEqual(calls.create[0], {
        school: SCHOOL,
        code: 'RL.5.1',
        name: 'Quote accurately',
        description: 'Quote accurately from a text',
        subject: SUBJECT,
        gradeLevel: 5,
        createdBy: USER
    });
    assert.equal(store.length, 1);
});

test('use_existing links the teacher to the existing standard without creating one', async () => {
    const { service, calls } = makeService({ standards: [existingStandard()] });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Something else entirely' }],
        decisions: { 'RL.5.1': 'use_existing' }
    }));

    assert.equal(result.entries[0].status, 'matched');
    assert.equal(result.entries[0].standardId, 'std-existing');
    assert.equal(result.entries[0].name, 'Quote accurately');
    assert.equal(calls.create.length, 0);
});

test('keep_both creates the new standard under a suffixed code', async () => {
    const { service, calls } = makeService({ standards: [existingStandard()] });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Something else entirely' }],
        decisions: { 'RL.5.1': 'keep_both' }
    }));

    assert.equal(result.entries[0].status, 'created');
    assert.equal(result.entries[0].code, 'RL.5.1-B');
    assert.equal(calls.create.length, 1);
    assert.equal(calls.create[0].code, 'RL.5.1-B');
});

test('the legacy custom decision behaves like create, with a suffix on a clash', async () => {
    const { service, calls } = makeService({ standards: [existingStandard()] });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Something else entirely' }],
        decisions: { 'RL.5.1': 'custom' }
    }));

    assert.equal(result.entries[0].status, 'created');
    assert.equal(calls.create[0].code, 'RL.5.1-B');
});

test('skip drops the entry and creates nothing', async () => {
    const { service, calls } = makeService({ standards: [existingStandard()] });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Something else entirely' }],
        decisions: { 'RL.5.1': 'skip' }
    }));

    assert.equal(result.entries[0].status, 'skipped');
    assert.equal(result.counts.skipped, 1);
    assert.equal(calls.create.length, 0);
});

test('skip also drops an already matched entry', async () => {
    const { service, calls } = makeService({ standards: [existingStandard()] });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Quote accurately from a text when explaining what it says' }],
        decisions: { 'RL.5.1': 'skip' }
    }));

    assert.equal(result.entries[0].status, 'skipped');
    assert.equal(result.counts.matched, 0);
    assert.equal(result.counts.skipped, 1);
    assert.equal(calls.create.length, 0);
});

test('an undecided clash is reported back instead of guessed', async () => {
    const { service, calls } = makeService({ standards: [existingStandard()] });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Something else entirely' }]
    }));

    assert.equal(result.entries[0].status, 'undecided');
    assert.deepEqual(result.undecided, ['RL.5.1']);
    assert.equal(calls.create.length, 0);
});

test('re-importing the same entries is idempotent', async () => {
    const { service, calls } = makeService();
    const importPayload = payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Quote accurately from a text' }]
    });

    const first = await service.ensureMany(importPayload);
    const second = await service.ensureMany(importPayload);

    assert.equal(first.entries[0].status, 'created');
    assert.equal(second.entries[0].status, 'matched');
    assert.equal(second.entries[0].standardId, first.entries[0].standardId);
    assert.equal(calls.create.length, 1);
});

test('a concurrent insert that hits the unique index resolves to the existing standard', async () => {
    const { service, calls } = makeService({
        standards: [existingStandard({ _id: 'std-won-race', isActive: false })]
    });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Quote accurately from a text' }]
    }));

    assert.equal(calls.create.length, 1);
    assert.equal(result.entries[0].status, 'matched');
    assert.equal(result.entries[0].standardId, 'std-won-race');
});

test('standards from another school are never seen or matched', async () => {
    const { service, calls } = makeService({
        standards: [existingStandard({ _id: 'std-foreign', school: OTHER_SCHOOL })]
    });

    const result = await service.ensureMany(payload({
        entries: [{ key: 'RL.5.1', code: 'RL.5.1', description: 'Quote accurately from a text when explaining what it says' }]
    }));

    assert.equal(calls.find[0].school, SCHOOL);
    assert.equal(result.entries[0].status, 'created');
    assert.equal(calls.create[0].school, SCHOOL);
});
