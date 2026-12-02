import test from 'node:test';
import assert from 'node:assert/strict';

import { createStandardCreationService } from '../services/curriculumLoop/standardCreationService.js';
import {
    collectCustomEntryStandards,
    importContextForMap,
    isCustomEntryLink,
    linkLookupFromResults,
    rewriteCustomEntryLinks
} from '../services/curriculumLoop/customStandardBackfill.js';

const SCHOOL = '65f000000000000000000001';
const SUBJECT = '65f000000000000000000003';

const makeStandardModel = ({ standards = [] } = {}) => {
    const store = standards.map((standard) => ({ isActive: true, ...standard }));
    let nextId = 1;
    return {
        store,
        find(query) {
            const matches = store.filter((standard) => String(standard.school) === String(query.school)
                && (query.isActive === undefined || Boolean(standard.isActive) === Boolean(query.isActive)));
            return {
                select() { return this; },
                async lean() { return matches.map((standard) => ({ ...standard })); }
            };
        },
        async create(payload) {
            if (store.some((standard) => String(standard.school) === String(payload.school) && standard.code === payload.code)) {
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
            const found = store.find((standard) => String(standard.school) === String(query.school) && standard.code === query.code);
            return { async lean() { return found ? { ...found } : null; } };
        }
    };
};

const makeMap = () => ({
    school: SCHOOL,
    grade: 5,
    subject: { _id: SUBJECT, code: 'ELA', name: 'English Language Arts' },
    title: 'Grade 5 ELA',
    sections: [
        {
            title: 'Unit 1',
            items: [
                {
                    title: 'Week 1',
                    standards: [
                        { sourceType: 'custom_entry', code: 'RL.5.1', description: 'Quote accurately from a text when explaining what it says', isPriority: true },
                        { sourceType: 'custom_entry', code: 'W.5.3', description: 'Write narratives to develop real experiences' },
                        { sourceType: 'custom_entry', code: 'RI.5.2', description: 'A brand new informational standard' }
                    ],
                    plannedLessons: [
                        {
                            title: 'Lesson 1',
                            standards: [
                                { sourceType: 'custom_entry', code: '', description: 'Description-only custom standard' }
                            ]
                        }
                    ]
                }
            ]
        }
    ]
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

test('collectCustomEntryStandards dedupes custom links across items and lessons', () => {
    const map = makeMap();
    const entries = collectCustomEntryStandards(map.sections);

    assert.deepEqual(entries.map((entry) => entry.code), ['RL.5.1', 'W.5.3', 'RI.5.2', '']);
    const descriptionOnly = entries[3];
    assert.match(descriptionOnly.key, /^DESC:DESCRIPTION ONLY CUSTOM STANDARD$/);
    assert.equal(descriptionOnly.description, 'Description-only custom standard');
});

test('collectCustomEntryStandards ignores links that are already real standards', () => {
    const sections = [{
        items: [{
            standards: [
                { sourceType: 'school_defined', standardId: 'std-1', code: 'RL.5.1' },
                { sourceType: 'custom_entry', code: 'W.5.3', description: 'Narrative writing' }
            ]
        }]
    }];

    const entries = collectCustomEntryStandards(sections);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].code, 'W.5.3');
});

test('prepare reports matched, new, clash and description-only entries', async () => {
    const map = makeMap();
    const model = makeStandardModel({
        standards: [
            existingStandard(),
            existingStandard({ _id: 'std-ri', code: 'RI.5.2', description: 'Something else entirely' })
        ]
    });
    const service = createStandardCreationService({ models: { Standard: model } });

    const prepared = await service.prepare({
        ...importContextForMap(map),
        entries: collectCustomEntryStandards(map.sections)
    });

    assert.deepEqual(prepared.counts, { total: 4, matched: 1, willCreate: 2, clashes: 1, invalid: 0 });
});

test('apply links matched and created standards and keeps both on a clash', async () => {
    const map = makeMap();
    const model = makeStandardModel({
        standards: [existingStandard({ code: 'RI.5.2', description: 'Something else entirely' })]
    });
    const service = createStandardCreationService({ models: { Standard: model } });
    const entries = collectCustomEntryStandards(map.sections);
    const decisions = {};
    for (const entry of entries) {
        if (entry.key === 'RI.5.2') decisions[entry.key] = 'keep_both';
    }

    const ensured = await service.ensureMany({ ...importContextForMap(map), entries, decisions });
    const lookup = linkLookupFromResults(ensured.entries);
    const { sections, linked, remaining } = rewriteCustomEntryLinks(map.sections, lookup);

    assert.equal(linked, 4);
    assert.equal(remaining, 0);

    const itemLinks = sections[0].items[0].standards;
    assert.equal(itemLinks[0].sourceType, 'school_defined');
    assert.equal(itemLinks[0].standardId, 'std-1');
    assert.equal(itemLinks[0].isPriority, true, 'priority survives the rewrite');
    assert.equal(itemLinks[1].code, 'W.5.3');
    assert.ok(itemLinks[1].standardId, 'new standard is created and linked');
    assert.equal(itemLinks[2].code, 'RI.5.2-B', 'a clash keeps both under a suffixed code');
    assert.notEqual(itemLinks[2].standardId, 'std-existing');

    const lessonLink = sections[0].items[0].plannedLessons[0].standards[0];
    assert.equal(lessonLink.sourceType, 'school_defined');
    assert.match(lessonLink.code, /^ELA-G5-U1-\d+$/, 'description-only link gets a readable code');
});

test('a second pass finds nothing to backfill, so the script is idempotent', async () => {
    const map = makeMap();
    const model = makeStandardModel({ standards: [existingStandard()] });
    const service = createStandardCreationService({ models: { Standard: model } });

    const firstEntries = collectCustomEntryStandards(map.sections);
    const ensured = await service.ensureMany({ ...importContextForMap(map), entries: firstEntries, decisions: {} });
    const { sections } = rewriteCustomEntryLinks(map.sections, linkLookupFromResults(ensured.entries));

    const secondEntries = collectCustomEntryStandards(sections);
    assert.equal(secondEntries.length, 0);
    assert.equal(sections[0].items[0].standards.every((link) => !isCustomEntryLink(link)), true);
});
