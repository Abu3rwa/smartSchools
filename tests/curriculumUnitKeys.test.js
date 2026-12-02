import test from 'node:test';
import assert from 'node:assert/strict';

import { ensureSectionKeys } from '../services/curriculumLoop/unitKeys.js';
import {
    buildClonePayload,
    buildNormalizedMapPayload,
    buildVersionPayload
} from '../services/curriculum/curriculumMapServiceHelpers.js';
import { createCurriculumAiImportService } from '../services/curriculum/curriculumAiImportService.js';
import { curriculumExportService } from '../services/curriculum/curriculumExportService.js';

const makeReq = (overrides = {}) => ({
    schoolId: 'school-1',
    user: { _id: 'user-1', role: 'admin' },
    params: {},
    query: {},
    body: {},
    ...overrides
});

const makeKeyFactory = () => {
    let counter = 0;
    return () => {
        counter += 1;
        return `key-${counter}`;
    };
};

test('ensureSectionKeys assigns keys when missing', () => {
    const sections = [{ title: 'Unit 1', items: [{ title: 'Week 1', plannedLessons: [{ title: 'Lesson A' }] }] }];
    const [section] = ensureSectionKeys(sections, { generateKey: makeKeyFactory() });

    assert.equal(section.unitKey, 'key-1');
    assert.equal(section.items[0].itemKey, 'key-2');
    assert.equal(section.items[0].plannedLessons[0].lessonKey, 'key-3');
});

test('ensureSectionKeys preserves existing keys', () => {
    const sections = [{
        unitKey: 'unit-stable',
        title: 'Unit 1',
        items: [{ itemKey: 'item-stable', title: 'Week 1', plannedLessons: [{ lessonKey: 'lesson-stable', title: 'A' }] }]
    }];

    const [section] = ensureSectionKeys(sections, { generateKey: makeKeyFactory() });
    assert.equal(section.unitKey, 'unit-stable');
    assert.equal(section.items[0].itemKey, 'item-stable');
    assert.equal(section.items[0].plannedLessons[0].lessonKey, 'lesson-stable');
});

test('ensureSectionKeys replaces duplicate keys and keeps the first one', () => {
    const sections = [
        { unitKey: 'dup-unit', items: [{ itemKey: 'dup-item', title: 'A' }, { itemKey: 'dup-item', title: 'B' }] },
        { unitKey: 'dup-unit', items: [] }
    ];

    const result = ensureSectionKeys(sections, { generateKey: makeKeyFactory() });
    assert.equal(result[0].unitKey, 'dup-unit');
    assert.notEqual(result[1].unitKey, 'dup-unit');
    assert.equal(result[0].items[0].itemKey, 'dup-item');
    assert.notEqual(result[0].items[1].itemKey, 'dup-item');
});

test('buildNormalizedMapPayload assigns keys to new sections', () => {
    const payload = buildNormalizedMapPayload({
        body: { sections: [{ title: 'Unit 1', items: [{ title: 'Week 1' }] }] },
        settings: {}
    });

    assert.ok(payload.sections[0].unitKey);
    assert.ok(payload.sections[0].items[0].itemKey);
});

test('buildNormalizedMapPayload preserves keys sent by the editor', () => {
    const payload = buildNormalizedMapPayload({
        body: { sections: [{ unitKey: 'unit-1', title: 'Unit 1', items: [{ itemKey: 'item-1', title: 'Week 1' }] }] },
        settings: {}
    });

    assert.equal(payload.sections[0].unitKey, 'unit-1');
    assert.equal(payload.sections[0].items[0].itemKey, 'item-1');
});

test('a new map version keeps the same keys', () => {
    const sourceMap = {
        _id: 'map-1',
        academicYear: '2026-2027',
        classId: 'class-1',
        grade: 5,
        subject: 'subject-1',
        version: 2,
        status: 'published',
        sections: [{ unitKey: 'unit-1', title: 'Unit 1', items: [{ itemKey: 'item-1', title: 'Week 1' }] }]
    };

    const payload = buildVersionPayload({ sourceMap, req: makeReq(), settings: {} });
    assert.equal(payload.sections[0].unitKey, 'unit-1');
    assert.equal(payload.sections[0].items[0].itemKey, 'item-1');
});

test('a year clone keeps the same keys', () => {
    const sourceMap = {
        _id: 'map-1',
        academicYear: '2026-2027',
        classId: 'class-1',
        grade: 5,
        subject: 'subject-1',
        version: 1,
        sections: [{ unitKey: 'unit-1', title: 'Unit 1', items: [{ itemKey: 'item-1', title: 'Week 1' }] }]
    };

    const payload = buildClonePayload({
        sourceMap,
        req: makeReq({ body: { targetAcademicYear: '2027-2028' } }),
        settings: {},
        targetClass: { _id: 'class-2', grade: 5, section: 'A', academicYear: '2027-2028' }
    });
    assert.equal(String(payload.classId), 'class-2');
    assert.equal(payload.academicYear, '2027-2028');
    assert.equal(payload.sections[0].unitKey, 'unit-1');
    assert.equal(payload.sections[0].items[0].itemKey, 'item-1');
});

test('applying an AI import assigns keys and preserves existing keys', async () => {
    let savedMap = null;
    const service = createCurriculumAiImportService({
        repository: {
            saveCurriculumMap: async (map) => { savedMap = map; },
            saveCurriculumImportJob: async () => {}
        },
        notificationService: {}
    });

    const map = {
        _id: 'map-1',
        status: 'draft',
        version: 1,
        sections: [{ unitKey: 'unit-existing', title: 'Unit 1', items: [{ itemKey: 'item-existing', title: 'Week 1' }] }],
        workflow: {},
        auditTrail: []
    };
    const job = {
        _id: 'job-1',
        status: 'completed',
        suggestedSections: [{ suggestionId: 'sug-1', title: 'Unit 2', items: [{ title: 'Week 2' }] }]
    };

    await service.applyJobSuggestions({ req: makeReq(), map, job, body: { applyMode: 'all' } });

    assert.equal(savedMap.sections[0].unitKey, 'unit-existing');
    assert.equal(savedMap.sections[0].items[0].itemKey, 'item-existing');
    assert.ok(savedMap.sections[1].unitKey);
    assert.ok(savedMap.sections[1].items[0].itemKey);
});

test('export output is unchanged by key assignment', () => {
    const map = {
        title: 'Map',
        academicYear: '2026-2027',
        status: 'draft',
        structure: { sectionLabel: 'Unit', itemLabel: 'Week' },
        sections: [{
            title: 'Unit 1',
            items: [{ title: 'Week 1', standards: [{ code: 'RL.5.1', title: 'Quote' }], skills: ['Skill'], learningObjectives: ['Obj'] }]
        }]
    };

    const withKeys = {
        ...map,
        sections: ensureSectionKeys(map.sections, { generateKey: makeKeyFactory() })
    };

    const before = curriculumExportService.exportCurriculumMapAsCsv(map, {});
    const after = curriculumExportService.exportCurriculumMapAsCsv(withKeys, {});
    assert.equal(after, before);
});
