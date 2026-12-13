/**
 * Loads the bundled learning games into the LearningGame catalog and publishes
 * them. Safe to re-run: versions are immutable, so an unchanged file is left
 * alone and a changed file becomes a new published version.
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
const GAMES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games');
const GAME_FILES = [
    'lewis-clark-journey-west.html',
    'westward-pioneers-phase1.html'
];

if (!MONGO_URI) {
    console.error('MONGO_URI is not set.');
    process.exit(1);
}

const seedGame = async (fileName) => {
    const html = await fs.readFile(path.join(GAMES_DIR, fileName), 'utf8');
    const preflight = validateGameHtml({ html });
    if (!preflight.passed) {
        console.error(`${fileName} failed validation:`);
        preflight.errors.forEach((error) => console.error(` - ${error}`));
        process.exitCode = 1;
        return;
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
        console.log(`${manifest.slug}: version ${manifest.version} already exists; bump the manifest version before re-uploading.`);
        return;
    }

    const report = await uploadGameHtml({ html, uploadedBy: null });
    if (!report.passed) {
        console.error(`${manifest.slug}: upload rejected:`);
        report.errors.forEach((error) => console.error(` - ${error}`));
        process.exitCode = 1;
        return;
    }

    if (process.argv.includes('--publish')) {
        await updateGameCatalog(manifest.slug, { status: 'published', currentVersion: report.version });
        console.log(`Published ${manifest.slug} version ${report.version}.`);
    } else {
        console.log(`Uploaded ${manifest.slug} version ${report.version} as a draft. Run with --publish to publish it.`);
    }
};

const run = async () => {
    for (const fileName of GAME_FILES) {
        await seedGame(fileName);
    }
};

mongoose.connect(MONGO_URI)
    .then(run)
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => mongoose.connection.close());
