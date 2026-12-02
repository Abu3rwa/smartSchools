import assert from 'node:assert/strict';
import test from 'node:test';

import CurriculumMap from '../models/CurriculumMap.js';
import { curriculumRepository } from '../services/curriculum/curriculumRepository.js';
import { createCurriculumMapService } from '../services/curriculum/curriculumMapService.js';

const SCOPE = {
    schoolId: 'school-1',
    academicYear: '2026-2027',
    classId: 'class-1',
    subjectId: 'sub-1'
};

const makeReq = (overrides = {}) => ({
    schoolId: 'school-1',
    departmentId: null,
    user: { _id: 'admin-1', role: 'admin', permissions: [] },
    params: {},
    query: {},
    body: {},
    ...overrides
});

test('clearCurrentMap switches off other current maps but leaves the excluded map alone', async (t) => {
    const originalUpdateMany = CurriculumMap.updateMany;
    const calls = [];
    t.after(() => {
        CurriculumMap.updateMany = originalUpdateMany;
    });
    CurriculumMap.updateMany = async (filter, update) => {
        calls.push({ filter, update });
        return { modifiedCount: 1 };
    };

    await curriculumRepository.clearCurrentMap({ ...SCOPE, excludeMapId: 'map-published' });

    assert.equal(calls.length, 1);
    const [{ filter, update }] = calls;
    assert.equal(String(filter.school), SCOPE.schoolId);
    assert.equal(String(filter.classId), SCOPE.classId);
    assert.equal(String(filter.subject), SCOPE.subjectId);
    assert.equal(filter.academicYear, SCOPE.academicYear);
    assert.equal(filter.isCurrent, true);
    assert.equal(String(filter._id?.$ne), 'map-published');
    assert.deepEqual(update, { $set: { isCurrent: false } });
});

test('clearCurrentMap keeps its previous behaviour when no map is excluded', async (t) => {
    const originalUpdateMany = CurriculumMap.updateMany;
    const calls = [];
    t.after(() => {
        CurriculumMap.updateMany = originalUpdateMany;
    });
    CurriculumMap.updateMany = async (filter, update) => {
        calls.push({ filter, update });
        return { modifiedCount: 1 };
    };

    await curriculumRepository.clearCurrentMap(SCOPE);

    const [{ filter }] = calls;
    assert.equal(filter._id, undefined, 'version and other callers keep clearing the whole scope');
});

test('publishing a map leaves it current and switches off the previous current map', async () => {
    const store = {
        published: {
            _id: 'map-published',
            school: SCOPE.schoolId,
            academicYear: SCOPE.academicYear,
            classId: SCOPE.classId,
            subject: SCOPE.subjectId,
            grade: 5,
            department: null,
            status: 'approved',
            version: 2,
            isCurrent: true,
            workflow: { reviewDecision: 'approved', currentState: 'approved' },
            auditTrail: [],
            workflowHistory: []
        },
        previous: {
            _id: 'map-previous',
            school: SCOPE.schoolId,
            academicYear: SCOPE.academicYear,
            classId: SCOPE.classId,
            subject: SCOPE.subjectId,
            grade: 5,
            department: null,
            status: 'published',
            version: 1,
            isCurrent: true,
            workflow: {},
            auditTrail: [],
            workflowHistory: []
        },
        otherClass: {
            _id: 'map-other-class',
            school: SCOPE.schoolId,
            academicYear: SCOPE.academicYear,
            classId: 'class-2',
            subject: SCOPE.subjectId,
            grade: 5,
            department: null,
            status: 'published',
            version: 1,
            isCurrent: true,
            workflow: {},
            auditTrail: [],
            workflowHistory: []
        }
    };

    // The service works on a loaded document; the store stands in for the
    // database. Like Mongoose, save() only persists paths that changed since
    // the document was loaded.
    const loaded = { ...store.published };
    const original = { ...store.published };
    const originalUpdateMany = CurriculumMap.updateMany;

    const matches = (doc, filter) => (
        String(doc.school) === String(filter.school)
        && doc.academicYear === filter.academicYear
        && String(doc.classId) === String(filter.classId)
        && String(doc.subject) === String(filter.subject)
        && doc.isCurrent === filter.isCurrent
        && (!filter._id?.$ne || String(doc._id) !== String(filter._id.$ne))
    );

    CurriculumMap.updateMany = async (filter, update) => {
        let modifiedCount = 0;
        Object.values(store).forEach((doc) => {
            if (matches(doc, filter)) {
                Object.assign(doc, update.$set);
                modifiedCount += 1;
            }
        });
        return { modifiedCount };
    };

    const repository = {
        findCurriculumMapById: async () => (loaded._id === store.published._id ? loaded : store.published),
        saveCurriculumMap: async (map) => {
            const doc = Object.values(store).find((item) => item._id === map._id);
            ['status', 'isCurrent', 'updatedBy'].forEach((key) => {
                if (map[key] !== original[key]) doc[key] = map[key];
            });
            return map;
        },
        findSchoolById: async () => ({ settings: { curriculum: {} } }),
        clearCurrentMap: curriculumRepository.clearCurrentMap
    };

    try {
        const service = createCurriculumMapService({
            repository,
            notificationService: { notifyUsers: async () => ({ sent: 0 }) }
        });

        await service.publishCurriculumMap({ req: makeReq({ params: { mapId: 'map-published' } }) });

        assert.equal(store.published.isCurrent, true, 'the published map must stay current in the database');
        assert.equal(store.previous.isCurrent, false, 'the previous current map must be switched off');
        assert.equal(store.otherClass.isCurrent, true, 'another class in the same year must be untouched');
        assert.equal(loaded.status, 'published');
    } finally {
        CurriculumMap.updateMany = originalUpdateMany;
    }
});
