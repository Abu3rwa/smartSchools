import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildLessonPayload,
  getInitialFormData,
  lessonToFormData,
} from './lessonPlanConstants.js';

const baseForm = () => ({
  ...getInitialFormData(),
  classId: 'class-1',
  subjectId: 'subject-1',
  title: 'Fractions',
});

test('the create form carries no curriculum link until the teacher picks one', () => {
  const formData = getInitialFormData();

  assert.equal(Object.prototype.hasOwnProperty.call(formData, 'curriculumLink'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(buildLessonPayload(baseForm()), 'curriculumLink'), false);
});

test('a chosen unit link is sent with the lesson payload', () => {
  const payload = buildLessonPayload({
    ...baseForm(),
    curriculumLink: { unitKey: 'unit-1', itemKey: 'item-1', lessonKey: null },
  });

  assert.deepEqual(payload.curriculumLink, {
    unitKey: 'unit-1',
    itemKey: 'item-1',
    lessonKey: null,
  });
});

test('an explicit clear is sent as null so the server removes the link', () => {
  const payload = buildLessonPayload({ ...baseForm(), curriculumLink: null });

  assert.equal(Object.prototype.hasOwnProperty.call(payload, 'curriculumLink'), true);
  assert.equal(payload.curriculumLink, null);
});

test('editing a linked lesson restores the link into the form', () => {
  const formData = lessonToFormData({
    _id: 'lesson-1',
    title: 'Fractions',
    date: '2026-11-03',
    curriculumLink: { unitKey: 'unit-1', itemKey: 'item-1', lessonKey: 'lesson-a' },
  });

  assert.deepEqual(formData.curriculumLink, {
    unitKey: 'unit-1',
    itemKey: 'item-1',
    lessonKey: 'lesson-a',
  });
  assert.deepEqual(buildLessonPayload(formData).curriculumLink, formData.curriculumLink);
});

test('editing an unlinked lesson leaves the payload without a link key', () => {
  const formData = lessonToFormData({
    _id: 'lesson-2',
    title: 'Decimals',
    date: '2026-11-04',
    curriculumLink: null,
  });

  assert.equal(Object.prototype.hasOwnProperty.call(formData, 'curriculumLink'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(buildLessonPayload(formData), 'curriculumLink'), false);
});
