/**
 * G4 — permanent removal of the retired Academic Excellence data (Q7).
 *
 * Dry-run by default: prints counts per collection, per school, and the old
 * settings fields found on each school. Pass --apply only after the release is
 * verified and the user has confirmed these counts. Applying deletes the four
 * old collections and unsets the old-engine settings fields; it cannot be
 * undone. Loop settings (reteach, evidence, assessmentPolicy,
 * assessmentPolicyHistory) are never touched. Stored notification records are
 * left as history; no preference records are deleted with them.
 *
 * Usage:
 *   node scripts/removeLegacyAcademicExcellenceData.js            (dry run)
 *   node scripts/removeLegacyAcademicExcellenceData.js --apply     (delete)
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';

export const LEGACY_AE_COLLECTIONS = [
    'academicexcellenceobjectives',
    'academicexcellencetasks',
    'academicexcellenceexclusions',
    'academicexcellencenotificationpreferences'
];

// Fields only the retired engine read. Loop fields are listed here on purpose
// so the test can prove they are not removed.
export const LEGACY_SETTINGS_PATHS = [
    'settings.academicExcellence.enabled',
    'settings.academicExcellence.studentDashboardEnabled',
    'settings.academicExcellence.practiceTasksEnabled',
    'settings.academicExcellence.selfInitiatedPracticeEnabled',
    'settings.academicExcellence.trackingMode',
    'settings.academicExcellence.thresholds',
    'settings.academicExcellence.overrides',
    'settings.academicExcellence.notificationDefaults',
    'settings.academicExcellence.autoSyncOnGradeSave',
    'settings.academicExcellence.taskDueDateDefault',
    'settings.academicExcellence.maxTasksPerObjective'
];

export const hasPath = (source, path) => {
    let current = source;
    for (const key of path.split('.')) {
        if (current === null || typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, key)) {
            return false;
        }
        current = current[key];
    }
    return true;
};

const legacySettingsFilter = () => ({
    $or: LEGACY_SETTINGS_PATHS.map((path) => ({ [path]: { $exists: true } }))
});

const legacyUnsetUpdate = () => ({
    $unset: LEGACY_SETTINGS_PATHS.reduce((acc, path) => {
        acc[path] = '';
        return acc;
    }, {})
});

export const collectLegacyACReport = async (connection) => {
    const collections = {};
    const bySchool = {};

    for (const name of LEGACY_AE_COLLECTIONS) {
        const collection = connection.collection(name);
        collections[name] = await collection.countDocuments({});
        bySchool[name] = await collection
            .aggregate([{ $group: { _id: '$school', count: { $sum: 1 } } }])
            .toArray();
    }

    const schools = connection.collection('schools');
    const candidates = await schools
        .find(legacySettingsFilter(), { projection: { name: 1 } })
        .toArray();

    const schoolsWithLegacySettings = [];
    for (const candidate of candidates) {
        const doc = await schools.findOne({ _id: candidate._id });
        schoolsWithLegacySettings.push({
            schoolId: String(candidate._id),
            name: doc?.name || candidate.name || '',
            fields: LEGACY_SETTINGS_PATHS.filter((path) => hasPath(doc, path))
        });
    }

    return { collections, bySchool, schoolsWithLegacySettings };
};

const printReport = (logger, report) => {
    logger.log('Old Academic Excellence data (dry run unless --apply was given):');
    for (const name of LEGACY_AE_COLLECTIONS) {
        const perSchool = report.bySchool[name]
            .map((row) => `${String(row._id)}: ${row.count}`)
            .join(', ');
        logger.log(`  ${name}: ${report.collections[name]}${perSchool ? ` (by school: ${perSchool})` : ''}`);
    }
    logger.log(`  schools with old settings fields: ${report.schoolsWithLegacySettings.length}`);
    for (const school of report.schoolsWithLegacySettings) {
        logger.log(`    ${school.schoolId} ${school.name}: ${school.fields.join(', ')}`);
    }
};

export const removeLegacyAEData = async ({ connection, apply = false, logger = console }) => {
    const report = await collectLegacyACReport(connection);
    printReport(logger, report);

    if (!apply) {
        logger.log('Nothing was changed. Re-run with --apply to delete permanently.');
        return { applied: false, report };
    }

    const deleted = {};
    for (const name of LEGACY_AE_COLLECTIONS) {
        deleted[name] = (await connection.collection(name).deleteMany({})).deletedCount;
    }
    const schoolsResult = await connection
        .collection('schools')
        .updateMany(legacySettingsFilter(), legacyUnsetUpdate());

    logger.log('Applied:');
    for (const name of LEGACY_AE_COLLECTIONS) {
        logger.log(`  deleted ${deleted[name]} from ${name}`);
    }
    logger.log(`  cleared old settings fields on ${schoolsResult.modifiedCount} schools`);

    return { applied: true, report, deleted, schoolsModified: schoolsResult.modifiedCount };
};

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
    const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!MONGO_URI) {
        console.error('MONGO_URI is not set.');
        process.exit(1);
    }

    const apply = process.argv.includes('--apply');
    try {
        await mongoose.connect(MONGO_URI);
        await removeLegacyAEData({ connection: mongoose.connection, apply });
    } catch (error) {
        console.error('Legacy Academic Excellence removal failed:', error);
        process.exitCode = 1;
    } finally {
        await mongoose.connection.close().catch(() => {});
    }
}
