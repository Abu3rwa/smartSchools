import assert from 'node:assert/strict';
import test from 'node:test';

import {
    attachCurriculumLinkInfo,
    parseCurriculumLinkInput,
    resolveCurriculumLinkForWrite,
    resolveLessonUnitLink,
    validateLessonUnitLink
} from '../services/curriculumLoop/lessonUnitLinkService.js';

const TEACHER = { _id: 'teacher-1', role: 'teacher' };
const ADMIN = { _id: 'admin-1', role: 'admin' };

const buildMap = (overrides = {}) => ({
    _id: 'map-1',
    classId: 'class-1',
    subject: 'subject-1',
    status: 'draft',
    createdBy: 'teacher-1',
    updatedAt: '2026-11-01T00:00:00.000Z',
    sections: [
        {
            unitKey: 'unit-1',
            title: 'Unit 1',
            items: [
                {
                    itemKey: 'week-1',
                    title: 'Week 1',
                    plannedLessons: [{ lessonKey: 'lesson-1', title: 'Lesson A' }]
                }
            ]
        }
    ],
    ...overrides
});

const buildRepository = (map) => {
    const calls = { findCurrent: 0, findScopes: 0 };
    return {
        calls,
        findCurrentCurriculumMapByScope: async () => {
            calls.findCurrent += 1;
            return map;
        },
        findCurrentMapsByScopes: async () => {
            calls.findScopes += 1;
            return map ? [map] : [];
        }
    };
};

const linkArgs = (repository, overrides = {}) => ({
    schoolId: 'school-1',
    user: TEACHER,
    academicYear: '2026-2027',
    classId: 'class-1',
    subjectId: 'subject-1',
    link: { unitKey: 'unit-1' },
    repository,
    ...overrides
});

test('curriculumLink input accepts objects, JSON strings and null', () => {
    assert.deepEqual(parseCurriculumLinkInput({ unitKey: 'u' }), { unitKey: 'u' });
    assert.deepEqual(parseCurriculumLinkInput('{"unitKey":"u"}'), { unitKey: 'u' });
    assert.equal(parseCurriculumLinkInput(null), null);
    assert.equal(parseCurriculumLinkInput('   '), null);
    assert.equal(parseCurriculumLinkInput(undefined), undefined);
    assert.throws(() => parseCurriculumLinkInput('{bad'), (error) => error.code === 'UNIT_LINK_INVALID');
    assert.throws(() => parseCurriculumLinkInput(['u']), (error) => error.code === 'UNIT_LINK_INVALID');
});

test('a link requires a current map for the class and subject', async () => {
    await assert.rejects(
        validateLessonUnitLink(linkArgs(buildRepository(null))),
        (error) => error.code === 'UNIT_LINK_MAP_MISSING' && error.statusCode === 400
    );
});

test('a teacher cannot link to another teacher\'s draft map', async () => {
    await assert.rejects(
        validateLessonUnitLink(linkArgs(buildRepository(buildMap({ createdBy: 'someone-else' })))),
        (error) => error.code === 'UNIT_LINK_FORBIDDEN' && error.statusCode === 403
    );
});

test('the owning teacher can link to their draft map and admins to any map', async () => {
    const own = await validateLessonUnitLink(linkArgs(buildRepository(buildMap())));
    assert.equal(own.unitKey, 'unit-1');
    assert.equal(own.mapId, 'map-1');

    const adminMap = buildMap({ createdBy: 'someone-else', status: 'submitted' });
    const adminLink = await validateLessonUnitLink(linkArgs(buildRepository(adminMap), { user: ADMIN }));
    assert.equal(adminLink.unitKey, 'unit-1');
});

test('unknown unit, week and planned lesson are rejected with specific codes', async () => {
    const repository = buildRepository(buildMap());

    await assert.rejects(
        validateLessonUnitLink(linkArgs(repository, { link: { unitKey: 'missing' } })),
        (error) => error.code === 'UNIT_LINK_UNIT_MISSING'
    );
    await assert.rejects(
        validateLessonUnitLink(linkArgs(repository, { link: { unitKey: 'unit-1', itemKey: 'missing' } })),
        (error) => error.code === 'UNIT_LINK_ITEM_MISSING'
    );
    await assert.rejects(
        validateLessonUnitLink(linkArgs(repository, { link: { unitKey: 'unit-1', itemKey: 'week-1', lessonKey: 'missing' } })),
        (error) => error.code === 'UNIT_LINK_LESSON_MISSING'
    );
    await assert.rejects(
        validateLessonUnitLink(linkArgs(repository, { link: { unitKey: 'unit-1', lessonKey: 'lesson-1' } })),
        (error) => error.code === 'UNIT_LINK_ITEM_REQUIRED'
    );
    await assert.rejects(
        validateLessonUnitLink(linkArgs(repository, { link: { unitKey: '' } })),
        (error) => error.code === 'UNIT_LINK_UNIT_REQUIRED'
    );
});

test('a full link keeps unit, week and lesson keys', async () => {
    const link = await validateLessonUnitLink(linkArgs(buildRepository(buildMap()), {
        link: { unitKey: 'unit-1', itemKey: 'week-1', lessonKey: 'lesson-1', mapId: 'ignored' }
    }));

    assert.deepEqual(link, {
        unitKey: 'unit-1',
        itemKey: 'week-1',
        lessonKey: 'lesson-1',
        mapId: 'map-1'
    });
});

test('null clears the link without touching the map', async () => {
    const repository = buildRepository(buildMap());
    const result = await validateLessonUnitLink(linkArgs(repository, { link: null }));
    assert.equal(result, null);
    assert.equal(repository.calls.findCurrent, 0);
});

test('writes are refused while the feature is off', async () => {
    await assert.rejects(
        resolveCurriculumLinkForWrite({
            req: { schoolId: 'school-1', user: TEACHER, academicYear: '2026-2027', body: { curriculumLink: { unitKey: 'unit-1' } } },
            classId: 'class-1',
            subjectId: 'subject-1',
            repository: buildRepository(buildMap()),
            resolveFeatureContext: async () => ({ features: { curriculumLoop: false } })
        }),
        (error) => error.code === 'FEATURE_LOCKED' && error.statusCode === 403
    );
});

test('writes validate through the current map when the feature is on', async () => {
    const repository = buildRepository(buildMap());
    const result = await resolveCurriculumLinkForWrite({
        req: { schoolId: 'school-1', user: TEACHER, academicYear: '2026-2027', body: { curriculumLink: '{"unitKey":"unit-1"}' } },
        classId: 'class-1',
        subjectId: 'subject-1',
        repository,
        resolveFeatureContext: async () => ({ features: { curriculumLoop: true } })
    });

    assert.equal(result.unitKey, 'unit-1');
    assert.equal(repository.calls.findCurrent, 1);
});

test('display resolution survives a removed unit and names week titles', () => {
    assert.equal(resolveLessonUnitLink({ link: null, map: buildMap() }), null);
    assert.deepEqual(
        resolveLessonUnitLink({ link: { unitKey: 'unit-1', itemKey: 'week-1' }, map: buildMap() }),
        { unitTitle: 'Unit 1', weekTitle: 'Week 1', status: 'ok' }
    );
    assert.deepEqual(
        resolveLessonUnitLink({ link: { unitKey: 'gone' }, map: buildMap() }),
        { unitTitle: '', weekTitle: '', status: 'unit_missing' }
    );
});

test('list enrichment resolves all links with one map query', async () => {
    const repository = buildRepository(buildMap());
    const lessons = [
        { class: 'class-1', subject: 'subject-1', curriculumLink: { unitKey: 'unit-1', itemKey: 'week-1' } },
        { class: 'class-1', subject: 'subject-1', curriculumLink: { unitKey: 'gone' } },
        { class: 'class-1', subject: 'subject-1', curriculumLink: null }
    ];

    await attachCurriculumLinkInfo({ schoolId: 'school-1', academicYear: '2026-2027', lessons, repository });

    assert.equal(repository.calls.findScopes, 1);
    assert.equal(lessons[0].curriculumLinkInfo.status, 'ok');
    assert.equal(lessons[0].curriculumLinkInfo.unitTitle, 'Unit 1');
    assert.equal(lessons[1].curriculumLinkInfo.status, 'unit_missing');
    assert.equal(lessons[2].curriculumLinkInfo, undefined);
});
