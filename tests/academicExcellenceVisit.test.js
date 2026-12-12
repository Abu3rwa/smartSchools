import test from 'node:test';
import assert from 'node:assert/strict';

import { createLastSeenService } from '../services/curriculumLoop/lastSeenService.js';
import { normalizeSupportPackPreferences } from '../utils/academicExcellenceSettings.js';

const chain = (value) => ({ select: () => chain(value), lean: async () => value });

const req = {
    schoolId: 'school-1',
    user: { _id: 'user-1', role: 'teacher' }
};

const build = ({ previous = null, assertAccess = async () => {} } = {}) => {
    const calls = { find: [], update: [] };
    const service = createLastSeenService({
        model: {
            findOne: (filter) => {
                calls.find.push(filter);
                return chain(previous);
            },
            updateOne: async (filter, update, options) => {
                calls.update.push({ filter, update, options });
            }
        },
        assertAccess,
        now: () => new Date('2026-12-12T09:00:00.000Z')
    });
    return { service, calls };
};

const baseArgs = {
    req,
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026/2027',
    unitKey: 'unit-1'
};

test('a first visit returns no previous time and records now', async () => {
    const { service, calls } = build();
    const result = await service.recordVisit(baseArgs);

    assert.equal(result.previousAt, null);
    assert.equal(new Date(result.at).toISOString(), '2026-12-12T09:00:00.000Z');
    assert.equal(calls.update.length, 1);
    assert.equal(calls.update[0].options.upsert, true);
    assert.equal(calls.update[0].filter.unitKey, 'unit-1');
    assert.equal(calls.update[0].filter.user, 'user-1');
    assert.equal(calls.update[0].filter.school, 'school-1');
});

test('a later visit returns the earlier time', async () => {
    const previousAt = new Date('2026-12-10T08:30:00.000Z');
    const { service } = build({ previous: { lastSeenAt: previousAt } });
    const result = await service.recordVisit(baseArgs);
    assert.equal(new Date(result.previousAt).toISOString(), previousAt.toISOString());
});

test('units and years keep separate markers', async () => {
    const { service, calls } = build();
    await service.recordVisit({ ...baseArgs, unitKey: '', academicYear: '' });
    assert.equal(calls.update[0].filter.unitKey, '');
    assert.equal(calls.update[0].filter.academicYear, '');
});

test('access is checked before any read or write', async () => {
    const { service, calls } = build({
        assertAccess: async () => {
            throw Object.assign(new Error('no'), { statusCode: 403 });
        }
    });
    await assert.rejects(() => service.recordVisit(baseArgs), (error) => error.statusCode === 403);
    assert.equal(calls.find.length, 0);
    assert.equal(calls.update.length, 0);
});

test('support pack preferences keep the last sizes and session type', () => {
    assert.deepEqual(
        normalizeSupportPackPreferences({ practiceCount: 8, recheckCount: 5, sessionType: 'homework' }),
        { practiceCount: 8, recheckCount: 5, sessionType: 'homework' }
    );
});

test('support pack preferences clamp counts and replace unknown values', () => {
    assert.deepEqual(
        normalizeSupportPackPreferences({ practiceCount: 99, recheckCount: 0, sessionType: 'project' }),
        { practiceCount: 20, recheckCount: 1, sessionType: 'classwork' }
    );
    assert.deepEqual(
        normalizeSupportPackPreferences({}),
        { practiceCount: 6, recheckCount: 4, sessionType: 'classwork' }
    );
});

test('a non-object is not a support pack preference', () => {
    assert.equal(normalizeSupportPackPreferences('homework'), undefined);
    assert.equal(normalizeSupportPackPreferences(null), undefined);
    assert.equal(normalizeSupportPackPreferences([1, 2]), undefined);
});
