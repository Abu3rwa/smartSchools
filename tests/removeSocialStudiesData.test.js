import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
    FEATURE_SETTINGS, SOCIAL_STUDIES_COLLECTIONS, removeSocialStudiesData
} from '../scripts/removeSocialStudiesData.js';

const silent = { log() {} };

const fakeConnection = (docs = {}, { lostInCopy = 0 } = {}) => {
    const calls = { dropped: [], updated: [] };
    return {
        calls,
        db: {
            listCollections: () => ({ toArray: async () => Object.keys(docs).map((name) => ({ name })) }),
            dropCollection: async (name) => { calls.dropped.push(name); }
        },
        collection: (name) => ({
            countDocuments: async (filter) => (Object.keys(filter).length ? 0 : (docs[name] || []).length),
            find: async function* find() { yield* (docs[name] || []).slice(lostInCopy); },
            updateMany: async (filter, update) => {
                calls.updated.push([name, update]);
                return { modifiedCount: 1 };
            }
        })
    };
};

const data = () => ({
    socialstudiesunits: [{ _id: 'u1', title: 'Egypt' }],
    socialstudiessubmissions: [{ _id: 's1', at: new Date('2026-01-02') }, { _id: 's2' }],
    grades: [{ _id: 'g1' }],
    gradebookcolumns: [{ _id: 'c1' }],
    subjects: [{ _id: 'x', name: 'Social Studies' }]
});

const withFolder = async (run) => {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'ss-'));
    try {
        await run(folder);
    } finally {
        await rm(folder, { recursive: true, force: true });
    }
};

test('without --apply nothing is written or deleted', () => withFolder(async (backupRoot) => {
    const connection = fakeConnection(data());
    const result = await removeSocialStudiesData({ connection, backupRoot, logger: silent });
    assert.equal(result.applied, false);
    assert.equal(result.report.collections.socialstudiessubmissions, 2);
    assert.deepEqual(connection.calls, { dropped: [], updated: [] });
    assert.deepEqual(await readdir(backupRoot), []);
}));

test('--apply copies everything first and deletes only the four collections', () => withFolder(async (backupRoot) => {
    const connection = fakeConnection(data());
    const { folder } = await removeSocialStudiesData({ connection, apply: true, backupRoot, logger: silent });
    const lines = (await readFile(path.join(folder, 'socialstudiessubmissions.jsonl'), 'utf8')).trim().split('\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], /\$date/);
    assert.deepEqual(connection.calls.dropped, ['socialstudiesunits', 'socialstudiessubmissions']);
    assert.deepEqual(connection.calls.updated.map(([name, update]) => [name, Object.keys(update.$unset)]),
        Object.entries(FEATURE_SETTINGS).map(([name, field]) => [name, [field]]));
}));

test('an incomplete copy stops the script before anything is deleted', () => withFolder(async (backupRoot) => {
    const connection = fakeConnection(data(), { lostInCopy: 1 });
    await assert.rejects(removeSocialStudiesData({ connection, apply: true, backupRoot, logger: silent }), /Nothing was deleted/);
    assert.deepEqual(connection.calls, { dropped: [], updated: [] });
}));

test('running it again is safe', () => withFolder(async (backupRoot) => {
    const connection = fakeConnection({ grades: [{ _id: 'g1' }] });
    const result = await removeSocialStudiesData({ connection, apply: true, backupRoot, logger: silent });
    assert.equal(result.folder, null);
    assert.deepEqual(connection.calls.dropped, []);
}));

test('the pages, routes and models are gone, and copies never reach git', () => {
    assert.equal(SOCIAL_STUDIES_COLLECTIONS.length, 4);
    const root = new URL('../', import.meta.url);
    for (const gone of ['models/SocialStudiesUnit.js', 'routes/socialStudiesUnitRoutes.js', 'client/src/pages/socialStudies']) {
        assert.equal(existsSync(new URL(gone, root)), false, gone);
    }
    assert.doesNotMatch(readFileSync(new URL('server.js', root), 'utf8'), /social-?studies/i);
    assert.match(readFileSync(new URL('.gitignore', root), 'utf8'), /^backups\/$/m);
});
