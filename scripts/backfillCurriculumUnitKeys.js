/**
 * Idempotent backfill: assigns stable unitKey / itemKey / lessonKey values to
 * curriculum maps that are missing them. Run with --dry-run (default) to print
 * counts per school; pass --apply to write. Does not change status, version or
 * any other field. Needs the user's approval before it touches production.
 *
 * Usage: node scripts/backfillCurriculumUnitKeys.js [--apply]
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import CurriculumMap from '../models/CurriculumMap.js';
import { ensureSectionKeys } from '../services/curriculumLoop/unitKeys.js';

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

if (!MONGO_URI) {
    console.error('MONGO_URI is not set.');
    process.exit(1);
}

const apply = process.argv.includes('--apply');
const DRY_RUN = !apply;

const hasMissingKeys = (sections = []) => (sections || []).some((section) => {
    if (!String(section?.unitKey || '').trim()) return true;
    return (section?.items || []).some((item) => {
        if (!String(item?.itemKey || '').trim()) return true;
        return (item?.plannedLessons || []).some((lesson) => !String(lesson?.lessonKey || '').trim());
    });
});

const run = async () => {
    await mongoose.connect(MONGO_URI);

    const maps = await CurriculumMap.find({})
        .select('school title sections.unitKey sections.items.itemKey sections.items.plannedLessons.lessonKey')
        .setOptions({ skipTenantFilter: true })
        .lean();

    const perSchool = new Map();
    let mapsUpdated = 0;

    for (const map of maps) {
        if (!hasMissingKeys(map.sections)) continue;

        const keyedSections = ensureSectionKeys(map.sections || []);
        mapsUpdated += 1;

        const schoolKey = String(map.school);
        perSchool.set(schoolKey, (perSchool.get(schoolKey) || 0) + 1);

        if (!DRY_RUN) {
            await CurriculumMap.updateOne(
                { _id: map._id },
                { $set: { sections: keyedSections } }
            );
        }
    }

    console.log(`${DRY_RUN ? '[dry-run] would update' : 'updated'} ${mapsUpdated} of ${maps.length} maps`);
    for (const [schoolId, count] of perSchool) {
        console.log(`  school ${schoolId}: ${count} map(s)`);
    }

    await mongoose.disconnect();
};

run().catch(async (error) => {
    console.error(error);
    await mongoose.disconnect();
    process.exit(1);
});
