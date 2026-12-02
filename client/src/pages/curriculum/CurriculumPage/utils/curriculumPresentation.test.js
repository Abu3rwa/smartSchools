import assert from 'node:assert/strict';
import test from 'node:test';

import {
  filterClassesForAcademicYear,
  formatCurriculumDate,
  formatCurriculumDateSpan,
  itemDateSpan,
  itemWeekSpan,
  summarizeMap,
  summarizeSection,
  toEditorDraftFromMap,
  toMapPayloadFromDraft,
} from './curriculumPresentation.js';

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

test('map and unit summaries count units, weeks, lessons and distinct standards', () => {
  const map = {
    sections: [
      {
        title: 'Unit 1',
        items: [
          {
            startWeek: 1,
            endWeek: 2,
            standards: [{ code: 'ela.5.rl.1' }, { code: 'ELA.5.RL.2' }],
            plannedLessons: [
              { title: 'A', date: '2026-08-17T00:00:00.000Z', standards: [{ code: 'ELA.5.RL.1' }] },
              { title: 'B', date: '2026-08-24T00:00:00.000Z', standards: [{ code: 'ELA.5.W.1' }] },
            ],
          },
          { startWeek: 4, standards: [], plannedLessons: [] },
        ],
      },
      { title: 'Unit 2', items: [{ startWeek: 2, standards: [{ code: 'ELA.5.L.1' }] }] },
    ],
  };

  assert.deepEqual(summarizeMap(map), { unitCount: 2, weekCount: 3, lessonCount: 2, standardCount: 4 });

  const unit = summarizeSection(map.sections[0]);
  assert.deepEqual(unit.weekSpan, { start: 1, end: 4 });
  assert.equal(unit.itemCount, 2);
  assert.equal(unit.lessonCount, 2);
  assert.equal(unit.standardCount, 3);
  assert.equal(unit.dateSpan.start.toISOString(), '2026-08-17T00:00:00.000Z');
  assert.equal(unit.dateSpan.end.toISOString(), '2026-08-24T00:00:00.000Z');
});

test('summaries tolerate missing weeks, dates and sections', () => {
  assert.deepEqual(summarizeMap(null), { unitCount: 0, weekCount: 0, lessonCount: 0, standardCount: 0 });
  assert.equal(itemWeekSpan({ startWeek: '' }), null);
  assert.deepEqual(itemWeekSpan({ startWeek: 5, endWeek: 3 }), { start: 5, end: 5 });
  assert.equal(itemDateSpan({ plannedLessons: [{ date: 'not a date' }] }), null);
  const empty = summarizeSection({ items: [] });
  assert.equal(empty.weekSpan, null);
  assert.equal(empty.dateSpan, null);
});

test('curriculum dates format as calendar days in the chosen language', () => {
  const span = { start: new Date('2026-08-17T00:00:00.000Z'), end: new Date('2026-08-24T00:00:00.000Z') };
  assert.equal(formatCurriculumDateSpan(span, 'en'), 'Aug 17 – Aug 24');
  assert.equal(formatCurriculumDateSpan({ start: span.start, end: span.start }, 'en'), 'Aug 17');
  assert.notEqual(formatCurriculumDate(span.start, 'ar'), formatCurriculumDate(span.start, 'en'));
  assert.equal(formatCurriculumDate(null, 'en'), '');
  assert.equal(formatCurriculumDateSpan(null, 'en'), '');
});

test('class options are limited to the map academic year', () => {
  const classes = [
    { _id: 'c-2025', name: 'Grade 5-R', academicYear: '2025-2026' },
    { _id: 'c-2026', name: 'Grade 5-R', academicYear: '2026-2027' },
    { _id: 'c-unknown', name: 'Grade 6-A' },
  ];

  assert.deepEqual(
    filterClassesForAcademicYear(classes, '2026-2027').map((cls) => cls._id),
    ['c-2026']
  );
  assert.deepEqual(filterClassesForAcademicYear(classes, '').map((cls) => cls._id), ['c-2025', 'c-2026', 'c-unknown']);
  assert.deepEqual(filterClassesForAcademicYear(null, '2026-2027'), []);
});
