/**
 * Counts the questions whose explanation names a choice by its letter
 * ("Option D is ..."). The app mixes the choices after the explanation is
 * written, so these letters can point to another choice on the student's page.
 * Read only: nothing is ever changed. No student names are read or printed.
 *
 *   node scripts/reportExplanationLetters.js                  every school
 *   node scripts/reportExplanationLetters.js --school <id>    one school
 *   node scripts/reportExplanationLetters.js --list           also print each question
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { buildExplanationLetterReport } from '../services/explanationLetterReport.js';

const args = process.argv.slice(2);
const schoolIndex = args.indexOf('--school');
const schoolId = schoolIndex >= 0 ? args[schoolIndex + 1] : null;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

const sum = (rows, read) => rows.reduce((total, row) => total + read(row), 0);

const printQuestions = (rows) => {
    for (const row of rows) {
        console.log(`\n== ${row.title} (${row.className})`);
        row.questions.forEach((question, index) => {
            console.log(`\n${index + 1}. ${question.questionText}`);
            question.options.forEach((option) => console.log(`   ${option.label}. ${option.text}`));
            console.log(`   Right answer: ${question.correctAnswer}`);
            console.log(`   Explanation: ${question.explanation}`);
        });
    }
};

const run = async () => {
    if (!MONGO_URI) throw new Error('MONGO_URI is not set.');
    if (schoolIndex >= 0 && !mongoose.isValidObjectId(schoolId)) throw new Error('--school needs a school id.');
    // Loading the models must not create collections or indexes in the database.
    await mongoose.connect(MONGO_URI, { autoIndex: false, autoCreate: false });
    for (const { schoolName, choiceCount, rows } of await buildExplanationLetterReport({ schoolId })) {
        console.log(`\n${schoolName}: ${sum(rows, (row) => row.questions.length)} of ${choiceCount} questions with choices name a letter in the explanation.`);
        if (rows.length === 0) continue;
        console.table(rows.map((row) => ({
            Assignment: row.title,
            Class: row.className,
            Type: row.isAssessment ? 'assessment' : 'practice',
            'Questions with choices': row.choiceCount,
            'Names a letter': row.questions.length,
            'Answers with a letter': row.answerCount,
            'Letter moved for the student': row.movedCount
        })));
        console.log(`Students' answers with such an explanation: ${sum(rows, (row) => row.answerCount)}. The letter had moved in at least ${sum(rows, (row) => row.movedCount)}.`);
        if (args.includes('--list')) printQuestions(rows);
    }
    console.log('\nRead only: nothing was changed.');
};

run()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
