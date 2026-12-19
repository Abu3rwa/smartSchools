import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import Grade from '../models/Grade.js';
import GradebookColumn from '../models/GradebookColumn.js';
import { describeInvalidMarks } from '../utils/gradeMarks.js';
import { batchSaveGrades } from '../controllers/gradebookController.js';

test('a score must be a number from 0 up to a maximum above 0', () => {
    assert.equal(describeInvalidMarks(8, 10), '');
    assert.equal(describeInvalidMarks('10', '10'), '');
    assert.equal(describeInvalidMarks(0, 10), '');
    assert.match(describeInvalidMarks(-1, 10), /negative/);
    assert.match(describeInvalidMarks(11, 10), /more than the maximum/);
    assert.match(describeInvalidMarks(5, 0), /more than 0/);
    assert.match(describeInvalidMarks('abc', 10), /number/);
    assert.match(describeInvalidMarks('', 10), /number/);
});

const run = (handler, req) => new Promise((resolve, reject) => {
    const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; resolve(this); return this; }
    };
    handler(req, res, (err) => (err ? reject(err) : resolve(res)));
});

const query = (value) => ({
    select() { return this; },
    lean: async () => value
});

test('the spreadsheet refuses a score above the maximum before writing anything', async (t) => {
    const columnId = new mongoose.Types.ObjectId();
    t.mock.method(GradebookColumn, 'find', () => query([{ _id: columnId, maxMarks: 10 }]));
    t.mock.method(Grade, 'find', () => query([]));
    const bulkWrite = t.mock.method(Grade, 'bulkWrite', async () => ({}));

    const res = await run(batchSaveGrades, {
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', roles: ['admin'] },
        schoolId: new mongoose.Types.ObjectId(),
        school: { currentAcademicYear: '2026-2027' },
        body: {
            classId: String(new mongoose.Types.ObjectId()),
            subject: String(new mongoose.Types.ObjectId()),
            entries: [{ studentId: String(new mongoose.Types.ObjectId()), columnId: String(columnId), marks: 15 }]
        }
    });

    assert.equal(res.statusCode, 400);
    assert.equal(bulkWrite.mock.callCount(), 0);
});
