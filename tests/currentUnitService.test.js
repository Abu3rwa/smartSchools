import test from 'node:test';
import assert from 'node:assert/strict';

import { createCurrentUnitService } from '../services/curriculumLoop/currentUnitService.js';

const SCHOOL = '65f000000000000000000001';
const OTHER_SCHOOL = '65f000000000000000000009';
const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const MAP = '65f000000000000000000010';
const USER = '65f0000000000000000000aa';

const makeMap = () => ({
    _id: MAP,
    school: SCHOOL,
    classId: CLASS,
    subject: SUBJECT,
    version: 3,
    isCurrent: true,
    currentUnitKey: '',
    currentUnitSetAt: null,
    currentUnitSetBy: null,
    sections: [
        { unitKey: 'u1', title: 'Unit 1', items: [{ itemKey: 'i1', title: 'Week 1' }] },
        { unitKey: 'u2', title: 'Unit 2', items: [] }
    ],
    saveCount: 0,
    async save() {
        this.saveCount += 1;
    }
});

const makeService = ({ map = makeMap(), denyAccess = false, stored = null } = {}) => {
    const accessCalls = [];
    const model = {
        async findOne(query) {
            if (String(query._id) !== String(MAP)) return null;
            if (String(query.school) !== String(SCHOOL)) return null;
            return stored || map;
        }
    };
    const service = createCurrentUnitService({
        models: { CurriculumMap: model },
        assertAccess: async (scope) => {
            accessCalls.push(scope);
            if (denyAccess) {
                const error = new Error('You are not assigned to this class and subject');
                error.statusCode = 403;
                throw error;
            }
        },
        now: () => new Date('2026-12-01T09:00:00.000Z')
    });
    return { service, accessCalls, map };
};

const req = { schoolId: SCHOOL, user: { _id: USER, role: 'teacher' } };

test('a teacher marks a unit as current without touching the map content or version', async () => {
    const { service, accessCalls, map } = makeService();

    const result = await service.setCurrentUnit({ req, mapId: MAP, unitKey: 'u2' });

    assert.equal(result.unitKey, 'u2');
    assert.equal(result.setBy, USER);
    assert.equal(result.setAt.toISOString(), '2026-12-01T09:00:00.000Z');
    assert.equal(map.saveCount, 1);
    assert.equal(map.version, 3);
    assert.deepEqual(map.sections.map((section) => section.unitKey), ['u1', 'u2']);
    assert.deepEqual(map.sections[0].items.map((item) => item.itemKey), ['i1']);
    assert.equal(accessCalls.length, 1);
    assert.equal(accessCalls[0].classId, CLASS);
    assert.equal(accessCalls[0].subjectId, SUBJECT);
});

test('another teacher is refused by the class and subject check', async () => {
    const { service, map } = makeService({ denyAccess: true });

    await assert.rejects(
        () => service.setCurrentUnit({ req, mapId: MAP, unitKey: 'u1' }),
        (error) => error.statusCode === 403
    );
    assert.equal(map.saveCount, 0);
    assert.equal(map.currentUnitKey, '');
});

test('an unknown unit key is rejected with a 400 and nothing is saved', async () => {
    const { service, map } = makeService();

    await assert.rejects(
        () => service.setCurrentUnit({ req, mapId: MAP, unitKey: 'u99' }),
        (error) => error.statusCode === 400 && error.code === 'UNIT_NOT_FOUND'
    );
    assert.equal(map.saveCount, 0);
});

test('a map from another school is not found and access is never checked', async () => {
    const { service, accessCalls } = makeService();

    await assert.rejects(
        () => service.setCurrentUnit({ req: { ...req, schoolId: OTHER_SCHOOL }, mapId: MAP, unitKey: 'u1' }),
        (error) => error.statusCode === 404 && error.code === 'CURRICULUM_MAP_NOT_FOUND'
    );
    assert.equal(accessCalls.length, 0);
});
