/**
 * Idempotent backfill: turns existing custom_entry standard links on one
 * school's curriculum maps into real Standard documents (and links them by id)
 * through the shared standard creation service. Run with --dry-run (default) to
 * print counts and the clashes it would resolve; pass --apply to write. A school
 * reference is mandatory so the script can never touch another tenant. Applying
 * uses "keep both" for clashes (a suffixed code), so no description is lost and
 * no existing standard is overwritten. Needs the user's approval before --apply.
 *
 * Usage: node scripts/backfillCurriculumStandards.js --school <id|slug|name> [--apply]
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import CurriculumMap from '../models/CurriculumMap.js';
import '../models/Subject.js';
import { standardCreationService } from '../services/curriculumLoop/standardCreationService.js';
import {
    collectCustomEntryStandards,
    importContextForMap,
    linkLookupFromResults,
    rewriteCustomEntryLinks
} from '../services/curriculumLoop/customStandardBackfill.js';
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
    console.error('Usage: node scripts/backfillCurriculumStandards.js --school <id|slug|name> [--apply]');
    process.exit(1);
}

const emptyTotals = () => ({ maps: 0, entries: 0, matched: 0, willCreate: 0, clashes: 0, invalid: 0, linked: 0, remaining: 0 });

const run = async () => {
    await mongoose.connect(MONGO_URI);

    const school = await resolveSchoolRef(schoolRef);

    const maps = await CurriculumMap.find({ school: school._id })
        .populate('subject', 'code name')
        .select('school grade subject sections')
        .setOptions({ skipTenantFilter: true })
        .lean();

    const totals = emptyTotals();
    const samples = [];

    for (const map of maps) {
        const entries = collectCustomEntryStandards(map.sections);
        if (entries.length === 0) continue;

        const context = importContextForMap(map);

        if (DRY_RUN) {
            const prepared = await standardCreationService.prepare({ ...context, entries });
            totals.maps += 1;
            totals.entries += prepared.counts.total;
            totals.matched += prepared.counts.matched;
            totals.willCreate += prepared.counts.willCreate;
            totals.clashes += prepared.counts.clashes;
            totals.invalid += prepared.counts.invalid;
            if (samples.length < 5) {
                samples.push({
                    title: map.title,
                    counts: prepared.counts,
                    clashes: prepared.entries.filter((entry) => entry.status === 'clash').map((entry) => entry.code)
                });
            }
            continue;
        }

        const decisions = {};
        const prepared = await standardCreationService.prepare({ ...context, entries });
        for (const entry of prepared.entries) {
            if (entry.status === 'clash') decisions[entry.key] = 'keep_both';
        }

        const ensured = await standardCreationService.ensureMany({
            ...context,
            entries,
            decisions
        });
        const lookup = linkLookupFromResults(ensured.entries);
        const { sections, linked, remaining } = rewriteCustomEntryLinks(map.sections, lookup);

        if (linked > 0) {
            await CurriculumMap.updateOne(
                { _id: map._id, school: school._id },
                { $set: { sections } }
            );
            totals.maps += 1;
        }
        totals.entries += ensured.counts.total;
        totals.matched += ensured.counts.matched;
        totals.willCreate += ensured.counts.created;
        totals.clashes += prepared.counts.clashes;
        totals.invalid += ensured.counts.total - ensured.counts.matched - ensured.counts.created - ensured.counts.skipped;
        totals.linked += linked;
        totals.remaining += remaining;
    }

    const verb = DRY_RUN ? '[dry-run] would update' : 'updated';
    console.log(`${verb} ${totals.maps} of ${maps.length} maps for ${school.name} (${school._id})`);
    console.log(`  standards: ${totals.entries} found, ${totals.matched} matched, ${totals.willCreate} ${DRY_RUN ? 'to create' : 'created'}, ${totals.clashes} clash(es), ${totals.invalid} unusable`);
    if (!DRY_RUN) {
        console.log(`  links rewritten: ${totals.linked}; left as custom_entry: ${totals.remaining}`);
    }
    for (const sample of samples) {
        console.log(`  - ${sample.title}: ${sample.counts.total} standard(s) (${sample.counts.matched} matched, ${sample.counts.willCreate} to create, ${sample.counts.clashes} clash)`);
        if (sample.clashes.length > 0) console.log(`      clashes (keep both on apply): ${sample.clashes.join(', ')}`);
    }

    await mongoose.disconnect();
};

run().catch(async (error) => {
    console.error(error);
    await mongoose.disconnect();
    process.exit(1);
});
