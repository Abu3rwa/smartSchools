import test from 'node:test';
import assert from 'node:assert/strict';

import {
    REPAIR_TARGET,
    repairCurriculumMapClassScope
} from '../scripts/repairCurriculumMapClassScope.js';

const silentLogger = { log() {}, error() {} };

const TARGET = {
    mapId: '6b0e880ac50301581cb9c65a',
    academicYear: '2026-2027',
    fromClassId: '69c25791d9eb702cac95a7d1',
    toClassId: '69905d095a92ffed6dc078bb'
};

const makeMap = (overrides = {}) => ({
    _id: TARGET.mapId,
    title: 'ELA Curriculum Map',
    academicYear: '2026-2027',
    classId: TARGET.fromClassId,
    subject: '69c25791d9eb702cac95a7d2',
    school: '6984f2771b6aa993e32a0f28',
    grade: 5,
    isCurrent: false,
    ...overrides
});

const makeClasses = () => [
    {
        _id: TARGET.fromClassId,
        school: '6984f2771b6aa993e32a0f28',
        name: 'Grade 5-R',
        grade: 5,
        section: 'R',
        academicYear: '2025-2026'
    },
    {
        _id: TARGET.toClassId,
        school: '6984f2771b6aa993e32a0f28',
        name: 'Grade 5-R',
        grade: 5,
        section: 'R',
        academicYear: '2026-2027'
    }
];

const createFakeConnection = ({ map = makeMap(), classes = makeClasses(), currentConflict = null } = {}) => {
    const calls = { findOne: [], updateOne: [] };
    let storedMap = map ? { ...map } : null;

    const matchesId = (value, expected) => String(value?._id || value) === String(expected?._id || expected);

    const maps = {
        findOne: async (filter) => {
            calls.findOne.push(filter);
            if (filter._id && typeof filter._id === 'object' && '$ne' in filter._id) {
                return currentConflict;
            }
            return storedMap;
        },
        updateOne: async (filter, update) => {
            calls.updateOne.push({ filter, update });
            if (!storedMap || !matchesId(storedMap, filter._id)) return { modifiedCount: 0 };
            if (String(storedMap.classId) !== String(filter.classId)) return { modifiedCount: 0 };
            if (Boolean(storedMap.isCurrent) !== Boolean(filter.isCurrent)) return { modifiedCount: 0 };
            storedMap = {
                ...storedMap,
                classId: update.$set.classId,
                isCurrent: update.$set.isCurrent
            };
            return { modifiedCount: 1 };
        }
    };

    const classCollection = {
        findOne: async (filter) => classes.find((doc) => String(doc._id) === String(filter._id)) || null
    };

    return {
        calls,
        getStoredMap: () => storedMap,
        collection(name) {
            if (name === 'curriculummaps') return maps;
            if (name === 'classes') return classCollection;
            throw new Error(`Unexpected collection ${name}`);
        }
    };
};

test('the repair target describes the broken map and its corrected scope', () => {
    assert.deepEqual({ ...REPAIR_TARGET }, {
        mapId: '6b0e880ac50301581cb9c65a',
        academicYear: '2026-2027',
        fromClassId: '69c25791d9eb702cac95a7d1',
        toClassId: '69905d095a92ffed6dc078bb'
    });
});

test('the dry run prints the before and after state and never writes', async () => {
    const connection = createFakeConnection();

    const result = await repairCurriculumMapClassScope({ connection, logger: silentLogger, target: TARGET });

    assert.equal(result.applied, false);
    assert.equal(result.repaired, false);
    assert.deepEqual(result.problems, []);
    assert.equal(result.before.classId, TARGET.fromClassId);
    assert.equal(result.before.isCurrent, false);
    assert.equal(result.after.classId, TARGET.toClassId);
    assert.equal(result.after.isCurrent, true);
    assert.deepEqual(connection.calls.updateOne, []);
});

test('apply points the map at the target-year class and makes it current', async () => {
    const connection = createFakeConnection();

    const result = await repairCurriculumMapClassScope({
        connection,
        apply: true,
        logger: silentLogger,
        target: TARGET
    });

    assert.equal(result.applied, true);
    assert.equal(result.repaired, true);
    assert.equal(connection.calls.updateOne.length, 1);
    const [{ filter, update }] = connection.calls.updateOne;
    assert.equal(String(filter._id), TARGET.mapId);
    assert.equal(String(filter.classId), TARGET.fromClassId);
    assert.equal(update.$set.isCurrent, true);
    assert.equal(String(update.$set.classId), TARGET.toClassId);
    assert.equal(String(connection.getStoredMap().classId), TARGET.toClassId);
    assert.equal(connection.getStoredMap().isCurrent, true);
});

test('the repair refuses when another current map already covers the target scope', async () => {
    const connection = createFakeConnection({
        currentConflict: { _id: '6b0e880ac50301581cb9c6599', title: 'Other', classId: TARGET.toClassId }
    });

    const result = await repairCurriculumMapClassScope({
        connection,
        apply: true,
        logger: silentLogger,
        target: TARGET
    });

    assert.equal(result.applied, false);
    assert.ok(result.problems.some((problem) => problem.includes('Another current map')));
    assert.deepEqual(connection.calls.updateOne, []);
});

test('the repair refuses when the target class is missing or in the wrong year', async () => {
    const missing = createFakeConnection({ classes: makeClasses().slice(0, 1) });
    const missingResult = await repairCurriculumMapClassScope({
        connection: missing,
        apply: true,
        logger: silentLogger,
        target: TARGET
    });
    assert.equal(missingResult.applied, false);
    assert.ok(missingResult.problems.some((problem) => problem.includes('was not found')));

    const wrongYear = createFakeConnection({
        classes: [
            ...makeClasses().slice(0, 1),
            { ...makeClasses()[1], academicYear: '2027-2028' }
        ]
    });
    const wrongYearResult = await repairCurriculumMapClassScope({
        connection: wrongYear,
        apply: true,
        logger: silentLogger,
        target: TARGET
    });
    assert.equal(wrongYearResult.applied, false);
    assert.ok(wrongYearResult.problems.some((problem) => problem.includes('Target class academicYear')));
});

test('a map that is already repaired is reported and left untouched', async () => {
    const connection = createFakeConnection({
        map: makeMap({ classId: TARGET.toClassId, isCurrent: true })
    });

    const result = await repairCurriculumMapClassScope({
        connection,
        apply: true,
        logger: silentLogger,
        target: TARGET
    });

    assert.equal(result.alreadyRepaired, true);
    assert.equal(result.applied, false);
    assert.deepEqual(connection.calls.updateOne, []);
});
