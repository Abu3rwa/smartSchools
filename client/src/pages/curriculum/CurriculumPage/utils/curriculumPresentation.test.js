import assert from 'node:assert/strict';
import test from 'node:test';

import { toEditorDraftFromMap, toMapPayloadFromDraft } from './curriculumPresentation.js';

test('the editor round-trips stable unit and item keys', () => {
  const map = {
    academicYear: '2026-2027',
    classId: 'class-1',
    subjectId: 'subject-1',
    title: 'Map',
    sections: [{
      unitKey: 'unit-1',
      title: 'Unit 1',
      items: [{
        itemKey: 'item-1',
        title: 'Week 1',
        plannedLessons: [{ lessonKey: 'lesson-1', title: 'Lesson A' }],
      }],
    }],
  };

  const payload = toMapPayloadFromDraft(toEditorDraftFromMap(map));

  assert.equal(payload.sections[0].unitKey, 'unit-1');
  assert.equal(payload.sections[0].items[0].itemKey, 'item-1');
  assert.equal(payload.sections[0].items[0].plannedLessons[0].lessonKey, 'lesson-1');
});

test('new editor sections carry no key so the server assigns one', () => {
  const draft = toEditorDraftFromMap({ sections: [] });
  draft.sections.push({ title: 'Unit 2', sectionType: 'period', items: [{ title: 'Week 1' }] });

  const payload = toMapPayloadFromDraft(draft);

  assert.equal(payload.sections[1].unitKey, '');
  assert.equal(payload.sections[1].items[0].itemKey, '');
});

test('priority standards survive the editor round-trip', () => {
  const map = {
    sections: [{
      title: 'Unit 1',
      items: [{
        title: 'Week 1',
        standards: [
          { code: 'RL.5.1', isPriority: true },
          { code: 'RL.5.2', isPriority: false },
        ],
      }],
    }],
  };

  const draft = toEditorDraftFromMap(map);
  assert.equal(draft.sections[0].items[0].standardPriorities['RL.5.1'], true);
  assert.equal(draft.sections[0].items[0].standardPriorities['RL.5.2'], undefined);

  draft.sections[0].items[0].standardPriorities['RL.5.2'] = true;

  const payload = toMapPayloadFromDraft(draft);
  const [first, second] = payload.sections[0].items[0].standards;
  assert.equal(first.code, 'RL.5.1');
  assert.equal(first.isPriority, true);
  assert.equal(second.isPriority, true);
});

test('standards without a mark are saved as non-priority', () => {
  const draft = toEditorDraftFromMap({
    sections: [{ title: 'Unit 1', items: [{ title: 'Week 1', standardsText: 'RL.5.3' }] }],
  });

  const payload = toMapPayloadFromDraft(draft);
  assert.equal(payload.sections[0].items[0].standards[0].isPriority, false);
});
