/**
 * Removes the old SkillPath questions: the ones made before every question had
 * a standard. It prints counts for each school and never a student's name.
 *
 *   node scripts/removeOldSkillpathQuestions.js                  report only, nothing changes
 *   node scripts/removeOldSkillpathQuestions.js --apply          save a backup file, then remove
 *   node scripts/removeOldSkillpathQuestions.js --restore <file> put everything in that file back
 *
 * Add --school <id> to work on one school only.
 *
 * Student answers, points, badges and marks stay as they are. Old SkillPath
 * work that is still open is closed, because its questions are going. The
 * backup is written to the backups folder, which git ignores.
 */
import 'dotenv/config';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import {
    buildOldQuestionReport, countStudentHistory, readBackup, removeOldQuestions, restoreOldQuestions
} from '../services/skillpath/oldQuestions.js';

const { EJSON } = mongoose.mongo.BSON;
const args = process.argv.slice(2);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] || '' : null);
const schoolId = valueOf('--school');
const restoreFile = valueOf('--restore');
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

const saveBackup = (backup) => {
    mkdirSync('backups', { recursive: true });
    const file = path.join('backups', `skillpath-old-questions-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, EJSON.stringify(backup, { relaxed: false }));
    // Read back before anything is removed: a broken backup is no backup.
    const saved = EJSON.parse(readFileSync(file, 'utf8'), { relaxed: false });
    if (saved.packs.length !== backup.packs.length) throw new Error('The backup file is not complete. Nothing was removed.');
    return { file, saved };
};

const run = async () => {
    if (!MONGO_URI) throw new Error('MONGO_URI is not set.');
    if (schoolId !== null && !mongoose.isValidObjectId(schoolId)) throw new Error('--school needs a school id.');
    if (restoreFile !== null && !restoreFile) throw new Error('--restore needs the backup file.');
    // Loading the models must not create collections or indexes in the database.
    await mongoose.connect(MONGO_URI, { autoIndex: false, autoCreate: false });

    if (restoreFile) {
        const backup = EJSON.parse(readFileSync(restoreFile, 'utf8'), { relaxed: false });
        if (backup.kind !== 'skillpath-old-questions') throw new Error('This is not a SkillPath backup file.');
        const { restored, reopened } = await restoreOldQuestions(backup);
        console.log(`Put back ${restored} question sets and reopened ${reopened} pieces of work.`);
        return;
    }

    const report = await buildOldQuestionReport({ schoolId });
    const before = await countStudentHistory({ schoolId });
    console.table(report.rows.map((row) => ({
        School: row.schoolName, 'Question sets': row.sets, Published: row.published, Questions: row.questions, 'Open work to close': row.openWork
    })));
    console.log(`Kept as they are: ${before.answers} answers, ${before.practices} practices, ${before.points} point records, ${before.profiles} student profiles.`);
    if (report.packIds.length === 0) {
        console.log('There are no old SkillPath questions.');
        return;
    }
    if (!args.includes('--apply')) {
        console.log('\nReport only: nothing was changed. Add --apply to remove them.');
        return;
    }
    const { file, saved } = saveBackup(await readBackup(report));
    console.log(`\nBackup saved to ${file}`);
    const { removed, closed } = await removeOldQuestions(saved);
    const after = await countStudentHistory({ schoolId });
    console.log(`Removed ${removed} question sets and closed ${closed} pieces of open work.`);
    console.log(`Student answers, practices, points and profiles now: ${after.answers}, ${after.practices}, ${after.points}, ${after.profiles}.`);
    console.log(`To undo: node scripts/removeOldSkillpathQuestions.js --restore ${file}`);
};

run()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
