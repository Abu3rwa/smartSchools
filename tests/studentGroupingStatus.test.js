import test from 'node:test';
import assert from 'node:assert/strict';

import MasteryRecord from '../models/MasteryRecord.js';
import PracticeAttempt from '../models/PracticeAttempt.js';
import Standard from '../models/Standard.js';
import Student from '../models/Student.js';
import StudentGroupingOverride from '../models/StudentGroupingOverride.js';
import { createStudentGroupingAccess } from '../services/studentGroupingAccess.js';
import grouping, { groupOfCell } from '../services/studentGroupingService.js';
import { createUnitResultsService } from '../services/curriculumLoop/unitResultsService.js';

const ids = {
    school: '507f1f77bcf86cd799430001', class: '507f1f77bcf86cd799430002', math: '507f1f77bcf86cd799430003',
    ela: '507f1f77bcf86cd799430004', standard: '507f1f77bcf86cd799430005', other: '507f1f77bcf86cd799430006',
    studentA: '507f1f77bcf86cd799430007', studentB: '507f1f77bcf86cd799430008', user: '507f1f77bcf86cd799430009'
};
const req = { schoolId: ids.school, user: { _id: ids.user, role: 'teacher' } };
const chain = (value) => { const query = { select: () => query, lean: async () => value }; return query; };

const classDoc = { _id: ids.class, academicYear: '2026-2027', subjects: [{ subject: ids.ela }, { subject: ids.math }] };
const buildAccess = ({ taught = [ids.ela], found = classDoc, standard = { subject: ids.ela } } = {}) => {
    const filters = [];
    const one = (value) => ({ findOne: (filter) => { filters.push(filter); return chain(value); } });
    const access = createStudentGroupingAccess({
        models: { Class: one(found), Standard: one(standard), StandardAssignment: { distinct: async () => [] } },
        resolveTeacher: async () => ({ _id: 't1' }),
        canTeach: async (teacherId, classId, subjectId) => taught.includes(String(subjectId))
    });
    return { access, filters };
};

const standards = [
    { _id: ids.standard, code: 'ELA.5.L.1.A', name: 'Conjunctions', masteryThreshold: 80 },
    { _id: ids.other, code: 'ELA.5.L.1.B', name: 'Verbs', masteryThreshold: 80 }
];
const testRow = {
    studentId: ids.studentA, standardId: ids.standard, sourceType: 'standards_test', sourceId: 'test1', sourceTitle: 'Unit test',
    date: new Date('2026-11-14T08:00:00Z'), percent: 40, correct: 4, possible: 10, questionCount: 10, points: 10, precision: 'exact'
};
const buildResults = () => createUnitResultsService({
    evidenceLoader: async () => ({
        students: [{ id: ids.studentA, name: 'Test Student A' }, { id: ids.studentB, name: 'Test Student B' }],
        rows: [testRow],
        sources: []
    }),
    settingsLoader: async () => ({}),
    policyLoader: async () => ({}),
    overrideLoader: async () => new Map(),
    teachingStatusLoader: async () => null,
    passLoader: async () => new Map(),
    periodLoader: async () => ({}),
    flagsLoader: async () => new Map(),
    models: { Standard: { find: (filter) => chain(standards.filter((row) => !filter._id || filter._id.$in.includes(row._id))) } },
    assertAccess: async () => {}
});

test('a class or standard of another school is not found, and an untaught subject is refused', async () => {
    const missing = buildAccess({ found: null });
    await assert.rejects(missing.access.loadSubjects({ req, classId: ids.class }), { statusCode: 404 });
    assert.equal(missing.filters[0].school, ids.school);

    const noStandard = buildAccess({ standard: null });
    await assert.rejects(noStandard.access.loadStandard({ req, classId: ids.class, standardId: ids.standard }), { statusCode: 404 });
    assert.equal(noStandard.filters[0].school, ids.school);

    await assert.rejects(
        buildAccess({ standard: { subject: ids.math } }).access.loadStandard({ req, classId: ids.class, standardId: ids.standard }),
        { statusCode: 403 }
    );
    await assert.rejects(buildAccess({ taught: [] }).access.loadSubjects({ req, classId: ids.class }), { statusCode: 403 });
});

test('a teacher sees only the subjects they teach, and their own reports; an admin sees all', async () => {
    const { access } = buildAccess();
    assert.deepEqual((await access.loadSubjects({ req, classId: ids.class })).subjectIds, [ids.ela]);
    assert.deepEqual(await access.reportFilter({ req, classId: ids.class }), {
        $or: [{ generatedBy: ids.user }, { subject: { $in: [ids.ela] } }]
    });
    const admin = { ...req, user: { _id: ids.user, role: 'admin' } };
    assert.deepEqual((await access.loadSubjects({ req: admin, classId: ids.class })).subjectIds, [ids.ela, ids.math]);
    assert.deepEqual(await access.reportFilter({ req: admin, classId: ids.class }), {});
});

test('every Academic Excellence status has one group, and an early read has none', () => {
    const scored = (status, state = 'scored') => ({ level: 'met', teachingStatus: { rule: { state, status } } });
    assert.deepEqual(
        ['not_yet', 'approaching', 'meets', 'exceeds'].map((status) => groupOfCell(scored(status))),
        ['below', 'approaching', 'proficient', 'advanced']
    );
    assert.equal(groupOfCell(scored('meets', 'early_read')), '');
    assert.deepEqual(['met', 'not_yet', 'insufficient', 'no_evidence'].map((level) => groupOfCell({ level })), ['proficient', 'below', '', '']);
});

test('a standards test gives the same status in Academic Excellence and Student Grouping', async (t) => {
    t.mock.method(Standard, 'find', (filter) => {
        assert.equal(filter.school, ids.school);
        return chain(standards);
    });
    t.mock.method(MasteryRecord, 'find', () => chain([]));
    t.mock.method(PracticeAttempt, 'aggregate', async () => []);
    t.mock.method(StudentGroupingOverride, 'find', () => chain([]));
    const results = buildResults();
    const { access } = buildAccess();
    const scope = { req, classId: ids.class, academicYear: '2026-2027' };

    const { cells } = await results.getClassResults({ ...scope, subjectId: ids.ela });
    assert.equal(cells.find((cell) => cell.studentId === ids.studentA).level, 'not_yet');

    const overview = await grouping.computeOverview({ ...scope, subjectId: ids.ela }, { access, results });
    const [tested, untested] = overview.map((row) => row.counts);
    assert.deepEqual(tested, { advanced: 0, proficient: 0, approaching: 0, below: 1, notStarted: 1 });
    assert.deepEqual(untested, { advanced: 0, proficient: 0, approaching: 0, below: 0, notStarted: 2 });

    const { groups, notStarted } = await grouping.computeGroups({ ...scope, standardId: ids.standard }, { access, results });
    assert.deepEqual(groups.below.map((student) => [student.name, student.masteryPercentage]), [['Test Student A', 40]]);
    assert.deepEqual(notStarted.map((student) => student.name), ['Test Student B']);
});

test('a teacher can move only a student of the class', async (t) => {
    t.mock.method(Student, 'exists', async () => null);
    const { access } = buildAccess();
    await assert.rejects(grouping.saveOverride({
        req, classId: ids.class, standardId: ids.standard, studentId: ids.studentA, overrideLevel: 'below', academicYear: '2026-2027'
    }, { access }), { statusCode: 404 });
});
