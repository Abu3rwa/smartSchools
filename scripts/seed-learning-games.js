/**
 * Loads the bundled Lewis & Clark game into the LearningGame catalog and
 * publishes it. Safe to re-run: versions are immutable, so an unchanged file
 * is left alone and a changed file becomes a new published version.
 *
 * Usage: node scripts/seed-learning-games.js [--publish]
 */
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import LearningGame from '../models/LearningGame.js';
import LearningGameVersion from '../models/LearningGameVersion.js';
import { validateGameHtml } from '../services/learningGames/htmlValidator.js';
import { uploadGameHtml, updateGameCatalog } from '../services/learningGames/catalogService.js';

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
const GAME_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'lewis-clark-journey-west.html');

if (!MONGO_URI) {
    console.error('MONGO_URI is not set.');
    process.exit(1);
}

const run = async () => {
    const html = await fs.readFile(GAME_PATH, 'utf8');
    const preflight = validateGameHtml({ html });
    if (!preflight.passed) {
        console.error('Game file failed validation:');
        preflight.errors.forEach((error) => console.error(` - ${error}`));
        process.exit(1);
    }

    const manifest = preflight.manifest;
    const existing = await LearningGame.findOne({ slug: manifest.slug })
        .setOptions({ skipTenantFilter: true })
        .lean();
    if (existing?.currentVersion === manifest.version) {
        console.log(`${manifest.slug} version ${manifest.version} is already in the catalog.`);
        return;
    }
    const existingVersion = existing
        ? await LearningGameVersion.findOne({ version: manifest.version, game: existing._id })
            .setOptions({ skipTenantFilter: true })
            .select('version')
            .lean()
        : null;
    if (existingVersion) {
        console.log(`Version ${manifest.version} already exists; creating a new version number before re-uploading.`);
        return;
    }

    const report = await uploadGameHtml({ html, uploadedBy: null });
    if (!report.passed) {
        console.error('Upload rejected:');
        report.errors.forEach((error) => console.error(` - ${error}`));
        process.exit(1);
    }

    if (process.argv.includes('--publish')) {
        await updateGameCatalog(manifest.slug, { status: 'published', currentVersion: report.version });
        console.log(`Published ${manifest.slug} version ${report.version}.`);
    } else {
        console.log(`Uploaded ${manifest.slug} version ${report.version} as a draft. Run with --publish to publish it.`);
    }
};

mongoose.connect(MONGO_URI)
    .then(run)
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => mongoose.connection.close());
