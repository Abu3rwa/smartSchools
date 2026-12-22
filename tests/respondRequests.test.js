import test from 'node:test';
import assert from 'node:assert/strict';

import { respondBodySchema, respondPreviewQuerySchema } from '../validators/curriculumLoopValidators.js';

const ID = '65f000000000000000000002';
const scope = { classId: ID, subjectId: ID, unitKey: 'u1', standardId: ID };
const body = {
    sendKey: 'a-long-enough-key',
    studentIds: [ID],
    practice: [{ questionText: 'One?', questionType: 'true_false', correctAnswer: 'True' }]
};

test('the preview reads the student list from the address', () => {
    assert.deepEqual(respondPreviewQuerySchema.parse({ ...scope, studentIds: `${ID}, ${ID}` }).studentIds, [ID, ID]);
    assert.deepEqual(respondPreviewQuerySchema.parse(scope).studentIds, []);
    assert.equal(respondPreviewQuerySchema.safeParse({ ...scope, studentIds: 'nobody' }).success, false);
});

test('Send needs a key, a student and a question, and keeps the answers', () => {
    assert.equal(respondBodySchema.parse(body).practice[0].correctAnswer, 'True');
    for (const field of ['sendKey', 'studentIds', 'practice']) {
        const { [field]: _missing, ...rest } = body;
        assert.equal(respondBodySchema.safeParse(rest).success, false, field);
    }
    assert.equal(respondBodySchema.safeParse({ ...body, practice: Array(21).fill(body.practice[0]) }).success, false);
});
