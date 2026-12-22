import assert from 'node:assert/strict';
import test from 'node:test';
import Class from '../models/Class.js';
import Grade from '../models/Grade.js';
import Student from '../models/Student.js';
import User from '../models/User.js';
import { deleteClass } from '../controllers/classManagementController.js';
import { bulkDeleteStudents, deleteStudent } from '../controllers/studentController.js';
import { findStudentsWithRecords, listStudentLinks } from '../services/studentRemovalService.js';

const id = (end) => `507f1f77bcf86cd7994390${end}`;
const SCHOOL = id('11');
const run = (handler, req) => new Promise((resolve, reject) => {
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { resolve({ status: this.statusCode, body }); } };
    handler({ schoolId: SCHOOL, user: { _id: id('99'), role: 'admin' }, query: {}, params: {}, body: {}, ...req }, res, reject);
});
const lean = (value) => ({ select: () => ({ lean: async () => value }) });

const stubClass = (t) => {
    const doc = { _id: id('21'), name: '5-G', isActive: true, saved: 0, async save() { this.saved += 1; } };
    t.mock.method(Class, 'findOne', async () => doc);
    const erase = t.mock.method(Grade, 'deleteMany', async () => { throw new Error('marks must not be erased'); });
    return { doc, erase };
};

test('"delete the class only" archives it and erases nothing', async (t) => {
    const { doc, erase } = stubClass(t);
    const { status } = await run(deleteClass, { params: { id: doc._id }, query: { deleteMode: 'class_only' } });
    assert.equal(status, 200);
    assert.equal(doc.isActive, false);
    assert.equal(erase.mock.callCount(), 0);
});

test('erasing a class needs a choice and its typed name', async (t) => {
    const { doc, erase } = stubClass(t);
    const noChoice = await run(deleteClass, { params: { id: doc._id } });
    const wrongName = await run(deleteClass, {
        params: { id: doc._id },
        query: { deleteMode: 'with_related_data', confirmName: '5-H' }
    });
    assert.equal(noChoice.status, 400);
    assert.equal(wrongName.status, 400);
    assert.equal(doc.saved, 0);
    assert.equal(erase.mock.callCount(), 0);
});

test('every linked record type is checked before a student is deleted', () => {
    const names = new Set(listStudentLinks().map((link) => link.name));
    for (const name of ['Grade', 'Attendance', 'HomeworkSubmission', 'PracticeAttempt', 'Invoice', 'StudentYearSummary']) {
        assert.ok(names.has(name), name);
    }
});

test('students with records are found by any link or by class history', async (t) => {
    const link = (name, found) => ({ name, path: 'student', hasSchool: true, model: { distinct: async () => found } });
    t.mock.method(Student, 'find', () => lean([{ _id: id('33') }]));
    const found = await findStudentsWithRecords({
        schoolId: SCHOOL,
        studentIds: [id('31'), id('32'), id('33')],
        links: [link('Grade', [id('31')]), link('Invoice', [id('31'), id('77')])]
    });
    assert.deepEqual([...found.keys()].sort(), [id('31'), id('33')]);
    assert.deepEqual([...found.get(id('31'))], ['Grade', 'Invoice']);
});

const stubRecords = (t, withRecords) => {
    for (const { model } of listStudentLinks()) {
        if (model.distinct.mock) continue;
        t.mock.method(model, 'distinct', async () => (model.modelName === 'Grade' ? withRecords : []));
    }
};

test('a student with marks cannot be permanently deleted', async (t) => {
    stubRecords(t, [id('31')]);
    t.mock.method(Student, 'find', () => lean([]));
    const deleted = t.mock.method(Student.prototype, 'deleteOne', async () => {});
    const login = t.mock.method(User, 'findByIdAndDelete', () => ({ setOptions: async () => {} }));
    t.mock.method(Student, 'findById', async () => new Student({ _id: id('31'), school: SCHOOL, status: 'inactive', user: id('41') }));

    const { status, body } = await run(deleteStudent, { params: { id: id('31') }, query: { permanent: 'true' } });
    assert.equal(status, 409);
    assert.equal(body.code, 'STUDENT_HAS_RECORDS');
    assert.equal(deleted.mock.callCount(), 0);
    assert.equal(login.mock.callCount(), 0);
});

test('bulk deactivate leaves graduates alone, and preview changes nothing', async (t) => {
    t.mock.method(Student, 'countDocuments', async (query) => (query.status ? 7 : 10));
    let filter;
    const update = t.mock.method(Student, 'updateMany', async (query) => { filter = query; return { modifiedCount: 7 }; });

    const preview = await run(bulkDeleteStudents, { body: { academicYear: '2025-2026', preview: true } });
    assert.deepEqual(preview.body.data, { total: 10, willDeactivate: 7, unchanged: 3 });
    assert.equal(update.mock.callCount(), 0);

    await run(bulkDeleteStudents, { body: { academicYear: '2025-2026' } });
    assert.ok(filter.status.$nin.includes('graduated'));
    assert.ok(filter.status.$nin.includes('transferred'));
});
