import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

import TutorSettings from '../models/TutorSettings.js';
import logger from '../utils/logger.js';
import { DEFAULT_TUTOR_SETTINGS, getTutorSettings, saveTutorSettings } from '../services/tutorService.js';

const schoolId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();

const chain = (value) => {
    const query = {
        select: () => query,
        sort: () => query,
        limit: () => query,
        lean: async () => value
    };
    return query;
};

const stub = (target, key, replacement) => {
    const original = target[key];
    target[key] = replacement;
    return () => {
        target[key] = original;
    };
};

const withSettings = async ({ row = null, onSave }, run) => {
    const writes = [];
    const restores = [
        stub(TutorSettings, 'findOne', () => chain(row)),
        stub(TutorSettings, 'findOneAndUpdate', async (filter, update, options) => {
            writes.push({ filter, update, options });
            if (onSave) Object.assign(row || (row = {}), update.$set);
            return row;
        })
    ];
    try {
        await run({ writes });
    } finally {
        restores.forEach((restore) => restore());
    }
};

test('a school with no settings row reads the homework defaults', async () => {
    await withSettings({}, async () => {
        const settings = await getTutorSettings(schoolId);
        assert.equal(settings.homeworkEnabled, false);
        assert.equal(settings.homeworkExplainAllowed, false);
        assert.equal(settings.homeworkReadCost, 2);
        assert.equal(settings.homeworkDailyUploadLimit, 5);
        assert.equal(settings.homeworkSchoolDailyReadLimit, 300);
        assert.equal(settings.timezone, 'Africa/Tripoli');
        assert.equal(settings.enabled, false);
        assert.equal(settings.practiceEnabled, true);
        assert.equal(settings.defaultCredits, 30);
    });
});

test('a stored row reads its own homework values', async () => {
    await withSettings(
        {
            row: {
                enabled: true,
                homeworkEnabled: true,
                homeworkExplainAllowed: true,
                homeworkReadCost: 3,
                homeworkDailyUploadLimit: 8,
                homeworkSchoolDailyReadLimit: 50,
                timezone: 'Africa/Cairo'
            }
        },
        async () => {
            const settings = await getTutorSettings(schoolId);
            assert.equal(settings.homeworkEnabled, true);
            assert.equal(settings.homeworkExplainAllowed, true);
            assert.equal(settings.homeworkReadCost, 3);
            assert.equal(settings.homeworkDailyUploadLimit, 8);
            assert.equal(settings.homeworkSchoolDailyReadLimit, 50);
            assert.equal(settings.timezone, 'Africa/Cairo');
        }
    );
});

test('an unreadable stored timezone falls back instead of breaking the page', async () => {
    await withSettings({ row: { timezone: 'Not/AZone' } }, async () => {
        const settings = await getTutorSettings(schoolId);
        assert.equal(settings.timezone, DEFAULT_TUTOR_SETTINGS.timezone);
    });
});

test('saving accepts the homework switches and planning numbers together', async () => {
    await withSettings({}, async ({ writes }) => {
        await saveTutorSettings({
            schoolId,
            userId,
            patch: {
                homeworkEnabled: true,
                homeworkExplainAllowed: true,
                homeworkReadCost: 4,
                homeworkDailyUploadLimit: 6,
                homeworkSchoolDailyReadLimit: 120,
                timezone: 'Africa/Tripoli'
            }
        });
        assert.deepEqual(writes[0].update.$set, {
            homeworkEnabled: true,
            homeworkExplainAllowed: true,
            homeworkReadCost: 4,
            homeworkDailyUploadLimit: 6,
            homeworkSchoolDailyReadLimit: 120,
            timezone: 'Africa/Tripoli',
            updatedBy: userId
        });
        assert.deepEqual(writes[0].update.$setOnInsert, { school: schoolId });
    });
});

test('saving refuses every malformed homework value', async () => {
    await withSettings({}, async ({ writes }) => {
        for (const patch of [
            { homeworkEnabled: 'yes' },
            { homeworkExplainAllowed: 1 },
            { homeworkReadCost: 0 },
            { homeworkReadCost: 11 },
            { homeworkReadCost: 2.5 },
            { homeworkDailyUploadLimit: 0 },
            { homeworkDailyUploadLimit: 51 },
            { homeworkSchoolDailyReadLimit: 0 },
            { homeworkSchoolDailyReadLimit: 100001 },
            { timezone: 'Mars/Olympus' }
        ]) {
            await assert.rejects(saveTutorSettings({ schoolId, userId, patch }), { statusCode: 400 }, JSON.stringify(patch));
        }
        assert.equal(writes.length, 0, 'a refused patch never reaches the database');
    });
});

test('a homework settings change writes an audit line with before and after', async (t) => {
    const events = [];
    t.mock.method(logger, 'info', (message, meta) => { events.push({ message, meta }); });
    await withSettings(
        { row: { homeworkReadCost: 2, homeworkDailyUploadLimit: 5 }, onSave: true },
        async () => {
            await saveTutorSettings({ schoolId, userId, patch: { homeworkReadCost: 4 } });
        }
    );
    const audit = events.find((event) => event.message === 'homework_settings_changed');
    assert.ok(audit, 'the homework change is logged');
    assert.deepEqual(audit.meta.before, { homeworkReadCost: 2 });
    assert.deepEqual(audit.meta.after, { homeworkReadCost: 4 });
    assert.equal(audit.meta.schoolId, String(schoolId));
    assert.equal(audit.meta.userId, String(userId));
});

test('a non-homework settings change writes no homework audit line', async (t) => {
    const events = [];
    t.mock.method(logger, 'info', (message, meta) => { events.push({ message, meta }); });
    await withSettings({}, async () => {
        await saveTutorSettings({ schoolId, userId, patch: { enabled: true } });
    });
    assert.equal(events.some((event) => event.message === 'homework_settings_changed'), false);
});

test('the voice settings keep saving exactly as before', async () => {
    await withSettings({}, async ({ writes }) => {
        await saveTutorSettings({ schoolId, userId, patch: { enabled: true, practiceEnabled: false, defaultCredits: 12 } });
        assert.deepEqual(writes[0].update.$set, {
            enabled: true,
            practiceEnabled: false,
            defaultCredits: 12,
            updatedBy: userId
        });
    });
});