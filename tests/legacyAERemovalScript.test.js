import test from 'node:test';
import assert from 'node:assert/strict';

import {
    LEGACY_AE_COLLECTIONS,
    LEGACY_SETTINGS_PATHS,
    collectLegacyACReport,
    hasPath,
    removeLegacyAEData
} from '../scripts/removeLegacyAcademicExcellenceData.js';

const silentLogger = { log() {}, error() {} };

const createFakeConnection = ({ counts = {}, bySchool = {}, schoolDocs = [] } = {}) => {
    const calls = { countDocuments: [], aggregate: [], deleteMany: [], updateMany: [], findOne: [] };

    const schoolCollection = {
        find: () => ({ toArray: async () => schoolDocs.map(({ _id, name }) => ({ _id, name })) }),
        findOne: async ({ _id }) => {
            calls.findOne.push(_id);
            return schoolDocs.find((doc) => String(doc._id) === String(_id)) || null;
        },
        updateMany: async (filter, update) => {
            calls.updateMany.push({ filter, update });
            return { modifiedCount: schoolDocs.length };
        }
    };

    const connection = {
        calls,
        collection(name) {
            if (name === 'schools') return schoolCollection;
            return {
                countDocuments: async () => {
                    calls.countDocuments.push(name);
                    return counts[name] ?? 0;
                },
                aggregate: (pipeline) => {
                    calls.aggregate.push({ name, pipeline });
                    return { toArray: async () => bySchool[name] || [] };
                },
                deleteMany: async (filter) => {
                    calls.deleteMany.push({ name, filter });
                    return { deletedCount: counts[name] ?? 0 };
                }
            };
        }
    };

    return connection;
};

test('the removal targets the four old collections and only old-engine settings fields', () => {
    assert.deepEqual(LEGACY_AE_COLLECTIONS, [
        'academicexcellenceobjectives',
        'academicexcellencetasks',
        'academicexcellenceexclusions',
        'academicexcellencenotificationpreferences'
    ]);

    const loopPaths = LEGACY_SETTINGS_PATHS.filter((path) => (
        path.includes('reteach')
        || path.includes('evidence')
        || path.includes('assessmentPolicy')
    ));
    assert.deepEqual(loopPaths, [], 'loop settings fields must never be removed');
});

test('hasPath sees stored false and zero values as present', () => {
    const doc = { settings: { academicExcellence: { enabled: false, taskDueDateDefault: 0 } } };
    assert.equal(hasPath(doc, 'settings.academicExcellence.enabled'), true);
    assert.equal(hasPath(doc, 'settings.academicExcellence.taskDueDateDefault'), true);
    assert.equal(hasPath(doc, 'settings.academicExcellence.thresholds'), false);
    assert.equal(hasPath({}, 'settings.academicExcellence.enabled'), false);
    assert.equal(hasPath(null, 'settings.academicExcellence.enabled'), false);
});

test('the dry run reports counts and never writes', async () => {
    const connection = createFakeConnection({
        counts: { academicexcellencetasks: 4, academicexcellenceobjectives: 2 },
        bySchool: { academicexcellencetasks: [{ _id: 'school-a', count: 4 }] },
        schoolDocs: [{
            _id: 'school-a',
            name: 'Alpha',
            settings: { academicExcellence: { enabled: true, thresholds: { masteryThreshold: 90 }, reteach: { wholeClassPercent: 50 } } }
        }]
    });

    const result = await removeLegacyAEData({ connection, logger: silentLogger });

    assert.equal(result.applied, false);
    assert.equal(result.report.collections.academicexcellencetasks, 4);
    assert.equal(result.report.collections.academicexcellenceobjectives, 2);
    assert.equal(result.report.collections.academicexcellencenotificationpreferences, 0);
    assert.deepEqual(result.report.schoolsWithLegacySettings, [{
        schoolId: 'school-a',
        name: 'Alpha',
        fields: ['settings.academicExcellence.enabled', 'settings.academicExcellence.thresholds']
    }]);
    assert.deepEqual(connection.calls.deleteMany, []);
    assert.deepEqual(connection.calls.updateMany, []);
});

test('apply deletes every old collection and unsets every old settings field', async () => {
    const connection = createFakeConnection({
        counts: { academicexcellencetasks: 3, academicexcellenceexclusions: 1 },
        schoolDocs: [{ _id: 'school-a', name: 'Alpha', settings: { academicExcellence: { enabled: true } } }]
    });

    const result = await removeLegacyAEData({ connection, apply: true, logger: silentLogger });

    assert.equal(result.applied, true);
    assert.deepEqual(connection.calls.deleteMany.map((call) => call.name), LEGACY_AE_COLLECTIONS);
    assert.ok(connection.calls.deleteMany.every((call) => Object.keys(call.filter).length === 0));
    assert.equal(result.deleted.academicexcellencetasks, 3);
    assert.equal(result.schoolsModified, 1);

    assert.equal(connection.calls.updateMany.length, 1);
    const [{ filter, update }] = connection.calls.updateMany;
    assert.deepEqual(filter, {
        $or: LEGACY_SETTINGS_PATHS.map((path) => ({ [path]: { $exists: true } }))
    });
    assert.deepEqual(Object.keys(update.$unset), LEGACY_SETTINGS_PATHS);
    assert.ok(Object.values(update.$unset).every((value) => value === ''));
});

test('collectLegacyACReport groups collection counts by school', async () => {
    const connection = createFakeConnection({
        counts: { academicexcellenceobjectives: 5 },
        bySchool: { academicexcellenceobjectives: [{ _id: 'school-b', count: 5 }] }
    });

    const report = await collectLegacyACReport(connection);

    assert.equal(report.collections.academicexcellenceobjectives, 5);
    assert.deepEqual(report.bySchool.academicexcellenceobjectives, [{ _id: 'school-b', count: 5 }]);
});
