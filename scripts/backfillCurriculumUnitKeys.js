/**
 * Idempotent backfill: assigns stable unitKey / itemKey / lessonKey values to
 * one school's curriculum maps that are missing them. Run with --dry-run
 * (default) to print counts; pass --apply to write. A school reference is
 * mandatory so the script can never touch another tenant. Does not change
 * status, version or any other field. Needs the user's approval before --apply.
 *
 * Usage: node scripts/backfillCurriculumUnitKeys.js --school <id|slug|name> [--apply]
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import CurriculumMap from '../models/CurriculumMap.js';
import { ensureSectionKeys } from '../services/curriculumLoop/unitKeys.js';
import { argValue, resolveSchoolRef } from './schoolLookup.js';

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

if (!MONGO_URI) {
    console.error('MONGO_URI is not set.');
    process.exit(1);
}

const apply = process.argv.includes('--apply');
const DRY_RUN = !apply;
const schoolRef = argValue('--school');

if (!schoolRef) {
    console.error('Usage: node scripts/backfillCurriculumUnitKeys.js --school <id|slug|name> [--apply]');
    process.exit(1);
}

const countMissingKeys = (sections = []) => {
    const counts = { sections: 0, items: 0, lessons: 0 };
    for (const section of sections || []) {
        if (!String(section?.unitKey || '').trim()) counts.sections += 1;
        for (const item of section?.items || []) {
            if (!String(item?.itemKey || '').trim()) counts.items += 1;
            for (const lesson of item?.plannedLessons || []) {
                if (!String(lesson?.lessonKey || '').trim()) counts.lessons += 1;
            }
        }
    }
    return counts;
};

const run = async () => {
    await mongoose.connect(MONGO_URI);

    const school = await resolveSchoolRef(schoolRef);

    const maps = await CurriculumMap.find({ school: school._id })
        .select('school title sections.unitKey sections.items.itemKey sections.items.plannedLessons.lessonKey')
        .setOptions({ skipTenantFilter: true })
        .lean();

    let mapsUpdated = 0;
    const samples = [];

    for (const map of maps) {
        const counts = countMissingKeys(map.sections);
        if (counts.sections + counts.items + counts.lessons === 0) continue;

        const keyedSections = ensureSectionKeys(map.sections || []);
        mapsUpdated += 1;
        if (samples.length < 3) samples.push({ title: map.title, counts });

        if (!DRY_RUN) {
            await CurriculumMap.updateOne(
                { _id: map._id, school: school._id },
                { $set: { sections: keyedSections } }
            );
        }
    }

    console.log(`${DRY_RUN ? '[dry-run] would update' : 'updated'} ${mapsUpdated} of ${maps.length} maps for ${school.name} (${school._id})`);
    for (const sample of samples) {
        console.log(`  - ${sample.title}: ${sample.counts.sections} section key(s), ${sample.counts.items} item key(s), ${sample.counts.lessons} lesson key(s) missing`);
    }

    await mongoose.disconnect();
};

run().catch(async (error) => {
    console.error(error);
    await mongoose.disconnect();
    process.exit(1);
});
