import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildReteachAssignQuery,
    buildReteachLessonQuery,
    parseStudentIds,
    readReteachAssignParams,
    readReteachLessonParams
} from './reteachPrefill.js';

const CLASS = '65f000000000000000000002';
const SUBJECT = '65f000000000000000000003';
const STANDARD = '65f000000000000000000004';
const CYCLE = '65f000000000000000000008';
const S1 = '65f000000000000000000011';
const S2 = '65f000000000000000000012';

const params = (entries = {}) => ({
    get: (key) => (key in entries ? String(entries[key]) : null)
});

test('parseStudentIds keeps real ids once and drops anything else', () => {
    assert.deepEqual(
        parseStudentIds(`${S1}, not-an-id, ${S2}, ${S1},,`),
        [S1, S2]
    );
    assert.deepEqual(parseStudentIds(''), []);
});

test('readReteachAssignParams maps a recheck hand-off onto the assign form', () => {
    const result = readReteachAssignParams(params({
        reteachCycleId: CYCLE,
        reteachAction: 'recheck',
        classId: CLASS,
        subjectId: SUBJECT,
        standardId: STANDARD,
        studentIds: `${S1},${S2}`,
        mode: 'assessment'
    }));

    assert.equal(result.active, true);
    assert.equal(result.cycleId, CYCLE);
    assert.equal(result.actionType, 'recheck');
    assert.deepEqual(result.formData, {
        classId: CLASS,
        subjectId: SUBJECT,
        standardId: STANDARD,
        students: [S1, S2],
        practiceConfig: { sessionType: 'assessment' }
    });
});

test('readReteachAssignParams is inactive without a cycle or standard', () => {
    assert.equal(readReteachAssignParams(params({})).active, false);
    assert.equal(readReteachAssignParams(params({ reteachCycleId: CYCLE })).active, false);
    assert.equal(readReteachAssignParams(params({ standardId: STANDARD })).active, false);
});

test('readReteachLessonParams prefills the lesson with the unit link and standard', () => {
    const result = readReteachLessonParams(params({
        reteachCycleId: CYCLE,
        standardId: STANDARD,
        classId: CLASS,
        subjectId: SUBJECT,
        unitKey: 'unit-1',
        title: 'Reteach: 5.RL.1'
    }));

    assert.equal(result.active, true);
    assert.equal(result.cycleId, CYCLE);
    assert.equal(result.formData.title, 'Reteach: 5.RL.1');
    assert.deepEqual(result.formData.standardIds, [STANDARD]);
    assert.deepEqual(result.formData.curriculumLink, { unitKey: 'unit-1', itemKey: null, lessonKey: null });
    assert.equal(readReteachLessonParams(params({ standardId: STANDARD })).active, false);
});

test('buildReteachAssignQuery round-trips through the reader', () => {
    const query = buildReteachAssignQuery({
        cycleId: CYCLE,
        actionType: 'recheck',
        classId: CLASS,
        subjectId: SUBJECT,
        standardId: STANDARD,
        studentIds: [S1, S2],
        mode: 'assessment'
    });
    const result = readReteachAssignParams(params(query));

    assert.equal(result.active, true);
    assert.equal(result.actionType, 'recheck');
    assert.deepEqual(result.formData.students, [S1, S2]);
    assert.equal(result.formData.practiceConfig.sessionType, 'assessment');
});

test('buildReteachLessonQuery round-trips through the reader', () => {
    const query = buildReteachLessonQuery({
        cycleId: CYCLE,
        classId: CLASS,
        subjectId: SUBJECT,
        standardId: STANDARD,
        unitKey: 'unit-9',
        title: 'Reteach: X'
    });
    const result = readReteachLessonParams(params(query));

    assert.equal(result.active, true);
    assert.equal(result.formData.curriculumLink.unitKey, 'unit-9');
    assert.deepEqual(result.formData.standardIds, [STANDARD]);
});
