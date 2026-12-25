/**
 * Lists practice and assessment pools that hold filler or repeated questions,
 * for each school. No student names are read or printed.
 *
 *   node scripts/reportFillerQuestions.js                    read only, every school
 *   node scripts/reportFillerQuestions.js --school <id>      read only, one school
 *   node scripts/reportFillerQuestions.js --apply            also clean practice pools
 *
 * --apply removes filler and extra copies from practice pools only. It never
 * empties a pool and never touches assessments, attempts or grades. The removed
 * questions are first written to a backup file in the current folder.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { applyFillerCleanUp, buildFillerReport, cleanUpBlock } from '../services/fillerQuestionReport.js';

const args = process.argv.slice(2);
const shouldApply = args.includes('--apply');
const schoolIndex = args.indexOf('--school');
const schoolId = schoolIndex >= 0 ? args[schoolIndex + 1] : null;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

const printReport = (report) => {
    for (const { schoolName, poolCount, rows } of report) {
        console.log(`\n${schoolName}: ${rows.length} of ${poolCount} question pools need attention`);
        if (rows.length === 0) continue;
        console.table(rows.map((row) => ({
            Assignment: row.title,
            Standard: [row.standardCode, row.standardName].filter(Boolean).join(' '),
            Class: row.className,
            Type: row.isAssessment ? 'assessment' : 'practice',
            Status: row.status,
            Filler: row.fillerCount,
            Usable: row.usableCount,
            Duplicates: row.duplicateCount,
            'Answers on filler': row.fillerAnswerCount,
            '--apply': cleanUpBlock(row) || 'would clean'
        })));
    }
    const rows = report.flatMap((school) => school.rows);
    console.log(`\nTotal: ${rows.length} pools, ${sum(rows, 'fillerCount')} filler, ${sum(rows, 'duplicateCount')} duplicates, ${sum(rows, 'fillerAnswerCount')} answers on filler.`);
};

const saveBackup = (report) => {
    const file = `filler-questions-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const pools = report.flatMap((school) => school.rows)
        .filter((row) => !cleanUpBlock(row))
        .map(({ poolId, assignmentId, title, removed }) => ({ poolId, assignmentId, title, removed }));
    writeFileSync(file, JSON.stringify(pools, null, 2));
    return file;
};

const run = async () => {
    if (!MONGO_URI) throw new Error('MONGO_URI is not set.');
    if (schoolIndex >= 0 && !mongoose.isValidObjectId(schoolId)) throw new Error('--school needs a school id.');
    // Loading the models must not create collections or indexes in the database.
    await mongoose.connect(MONGO_URI, { autoIndex: false, autoCreate: false });
    const report = await buildFillerReport({ schoolId });
    printReport(report);
    if (!shouldApply) {
        console.log('\nRead only: nothing was changed.');
        return;
    }
    console.log(`\nRemoved questions saved to ${saveBackup(report)}`);
    const results = await applyFillerCleanUp({ report });
    console.table(results.map((row) => ({ Assignment: row.title, Class: row.className, Result: row.outcome })));
};

run()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
