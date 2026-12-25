/**
 * Permanent removal of the data of the retired Social Studies pages.
 *
 * Dry run by default: prints what is stored and changes nothing. With --apply
 * it first saves a copy of every document in backups/, checks that the copy is
 * complete, then drops the four collections and clears the old on/off setting.
 *
 * Marks that were already sent to the gradebook, gradebook columns, the Social
 * Studies subject and its classes are never touched.
 *
 * Run it only after the server without the Social Studies pages is live.
 *
 * Usage:
 *   npm run cleanup:social-studies                (dry run)
 *   npm run cleanup:social-studies -- --apply     (copy, then delete)
 */
import 'dotenv/config';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;

export const SOCIAL_STUDIES_COLLECTIONS = [
    'socialstudiesunits',
    'socialstudieslessons',
    'socialstudiesassignments',
    'socialstudiessubmissions'
];

/** Where the feature's old on/off setting was saved. */
export const FEATURE_SETTINGS = {
    schools: 'settings.features.socialStudies',
    subscriptions: 'features.socialStudies',
    subscriptionplans: 'features.socialStudies'
};

export const collectReport = async (connection) => {
    const collections = {};
    for (const name of SOCIAL_STUDIES_COLLECTIONS) {
        collections[name] = await connection.collection(name).countDocuments({});
    }
    const settings = {};
    for (const [name, field] of Object.entries(FEATURE_SETTINGS)) {
        settings[name] = await connection.collection(name).countDocuments({ [field]: { $exists: true } });
    }
    const submissions = connection.collection('socialstudiessubmissions');
    return {
        collections,
        settings,
        inGradebook: await submissions.countDocuments({ grade: { $ne: null } }),
        waitingForMark: await submissions.countDocuments({ status: 'submitted', grade: null })
    };
};

/** One document per line, in a form that `mongoimport` can read back. */
export const backUpCollection = async ({ connection, name, folder }) => {
    const file = createWriteStream(path.join(folder, `${name}.jsonl`), { flags: 'wx' });
    const done = finished(file);
    done.catch(() => {}); // Reported by the await below.
    let saved = 0;
    for await (const doc of connection.collection(name).find({})) {
        if (!file.write(`${EJSON.stringify(doc, { relaxed: false })}\n`)) await Promise.race([once(file, 'drain'), done]);
        saved += 1;
    }
    file.end();
    await done;
    return saved;
};

const printReport = (logger, databaseName, report) => {
    logger.log(`Database: ${databaseName}`);
    logger.log('Social Studies data found:');
    for (const [name, count] of Object.entries(report.collections)) logger.log(`  ${name}: ${count}`);
    logger.log(`  student answers with a mark in the gradebook (the mark stays): ${report.inGradebook}`);
    logger.log(`  student answers still waiting for a mark: ${report.waitingForMark}`);
    for (const [name, count] of Object.entries(report.settings)) {
        logger.log(`  old on/off setting in ${name}: ${count}`);
    }
};

export const removeSocialStudiesData = async ({
    connection,
    databaseName = '',
    apply = false,
    backupRoot = 'backups',
    logger = console,
    now = new Date()
}) => {
    const report = await collectReport(connection);
    printReport(logger, databaseName, report);

    if (!apply) {
        logger.log('Nothing was changed. Run again with --apply to save a copy and delete.');
        return { applied: false, report };
    }

    const names = SOCIAL_STUDIES_COLLECTIONS.filter((name) => report.collections[name] > 0);
    let folder = null;
    if (names.length > 0) {
        folder = path.resolve(backupRoot, `social-studies-${now.toISOString().replace(/[:.]/g, '-')}`);
        await mkdir(folder, { recursive: true });
        // Every copy is finished and checked before anything is deleted.
        for (const name of names) {
            const saved = await backUpCollection({ connection, name, folder });
            const stored = await connection.collection(name).countDocuments({});
            if (saved !== stored) {
                throw new Error(`The copy of ${name} has ${saved} of ${stored} documents. Nothing was deleted.`);
            }
        }
        logger.log(`Copy saved in ${folder}`);
    }

    const existing = new Set((await connection.db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
    for (const name of SOCIAL_STUDIES_COLLECTIONS) {
        if (!existing.has(name)) continue;
        await connection.db.dropCollection(name);
        logger.log(`  deleted ${name}`);
    }
    for (const [name, field] of Object.entries(FEATURE_SETTINGS)) {
        const { modifiedCount } = await connection.collection(name)
            .updateMany({ [field]: { $exists: true } }, { $unset: { [field]: '' } });
        logger.log(`  cleared the old setting in ${name}: ${modifiedCount}`);
    }
    logger.log('Done. Gradebook marks were not changed.');
    return { applied: true, report, folder };
};

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        console.error('MONGODB_URI is not set in .env.');
        process.exit(1);
    }
    try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
        await removeSocialStudiesData({
            connection: mongoose.connection,
            databaseName: `${mongoose.connection.name} on ${mongoose.connection.host}`,
            apply: process.argv.includes('--apply')
        });
    } catch (error) {
        console.error('Social Studies removal failed:', error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.connection.close().catch(() => {});
    }
}
