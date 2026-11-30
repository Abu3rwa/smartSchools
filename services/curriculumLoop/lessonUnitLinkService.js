import { createHttpError, assertCondition } from '../curriculum/curriculumErrors.js';
import { curriculumRepository } from '../curriculum/curriculumRepository.js';
import { canManageCurriculumMap } from '../curriculum/curriculumAccessService.js';
import { isOwnedBy } from '../curriculum/curriculumMapServiceHelpers.js';
import { resolveSchoolFeatureContext } from '../../middleware/featureGate.js';

export const parseCurriculumLinkInput = (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        try {
            return JSON.parse(trimmed);
        } catch {
            throw createHttpError(400, 'curriculumLink must be valid JSON', { code: 'UNIT_LINK_INVALID' });
        }
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
        throw createHttpError(400, 'curriculumLink must be an object', { code: 'UNIT_LINK_INVALID' });
    }
    return value;
};

const findSection = (map, unitKey) => (Array.isArray(map?.sections) ? map.sections : [])
    .find((section) => String(section?.unitKey || '') === unitKey) || null;

const findItem = (unit, itemKey) => (Array.isArray(unit?.items) ? unit.items : [])
    .find((item) => String(item?.itemKey || '') === itemKey) || null;

const findPlannedLesson = (item, lessonKey) => (Array.isArray(item?.plannedLessons) ? item.plannedLessons : [])
    .find((lesson) => String(lesson?.lessonKey || '') === lessonKey) || null;

export const validateLessonUnitLink = async ({
    schoolId,
    user,
    academicYear,
    classId,
    subjectId,
    link,
    repository = curriculumRepository
}) => {
    if (link === null) return null;
    assertCondition(link && typeof link === 'object', 400, 'curriculumLink must be an object', { code: 'UNIT_LINK_INVALID' });

    const unitKey = String(link.unitKey || '').trim();
    const itemKey = String(link.itemKey || '').trim() || null;
    const lessonKey = String(link.lessonKey || '').trim() || null;

    assertCondition(unitKey, 400, 'curriculumLink.unitKey is required', { code: 'UNIT_LINK_UNIT_REQUIRED' });
    assertCondition(!lessonKey || itemKey, 400, 'curriculumLink.lessonKey requires itemKey', { code: 'UNIT_LINK_ITEM_REQUIRED' });

    const map = await repository.findCurrentCurriculumMapByScope({ schoolId, academicYear, classId, subjectId });
    assertCondition(map, 400, 'There is no current curriculum map for this class and subject', { code: 'UNIT_LINK_MAP_MISSING' });

    if (!canManageCurriculumMap(user)) {
        assertCondition(
            map.status === 'published' || isOwnedBy(map, user?._id),
            403,
            'You can only link lessons to published maps or maps you created',
            { code: 'UNIT_LINK_FORBIDDEN' }
        );
    }

    const unit = findSection(map, unitKey);
    assertCondition(unit, 400, 'The linked unit is not in the current map', { code: 'UNIT_LINK_UNIT_MISSING' });

    const item = itemKey ? findItem(unit, itemKey) : null;
    assertCondition(!itemKey || item, 400, 'The linked week is not in that unit', { code: 'UNIT_LINK_ITEM_MISSING' });

    const plannedLesson = lessonKey && item ? findPlannedLesson(item, lessonKey) : null;
    assertCondition(!lessonKey || plannedLesson, 400, 'The linked lesson is not in that week', { code: 'UNIT_LINK_LESSON_MISSING' });

    return {
        unitKey: String(unit.unitKey || unitKey),
        itemKey: item ? String(item.itemKey || itemKey) : null,
        lessonKey: plannedLesson ? String(plannedLesson.lessonKey || lessonKey) : null,
        mapId: map._id || null
    };
};

export const resolveCurriculumLinkForWrite = async ({
    req,
    classId,
    subjectId,
    repository = curriculumRepository,
    resolveFeatureContext = resolveSchoolFeatureContext
}) => {
    const featureContext = await resolveFeatureContext(req.schoolId);
    assertCondition(
        featureContext?.features?.curriculumLoop === true,
        403,
        'The curriculum loop is not enabled for this school',
        { code: 'FEATURE_LOCKED' }
    );

    const link = parseCurriculumLinkInput(req.body?.curriculumLink);
    if (link === null) return null;

    return validateLessonUnitLink({
        schoolId: req.schoolId,
        user: req.user,
        academicYear: req.academicYear,
        classId,
        subjectId,
        link,
        repository
    });
};

/**
 * Display resolution for a lesson's stored link. A unit that disappeared from
 * the current map is reported as `unit_missing`, never hidden.
 */
export const resolveLessonUnitLink = ({ link, map } = {}) => {
    if (!link || !link.unitKey) return null;

    const unit = findSection(map, String(link.unitKey));
    if (!unit) {
        return { unitTitle: '', weekTitle: '', status: 'unit_missing' };
    }
    const item = link.itemKey ? findItem(unit, String(link.itemKey)) : null;
    return {
        unitTitle: String(unit.title || ''),
        weekTitle: String(item?.title || ''),
        status: 'ok'
    };
};

export const attachCurriculumLinkInfo = async ({
    schoolId,
    academicYear,
    lessons = [],
    repository = curriculumRepository
}) => {
    const linkedLessons = lessons.filter((lesson) => lesson?.curriculumLink?.unitKey);
    if (linkedLessons.length === 0) return lessons;

    const seen = new Set();
    const scopes = [];
    for (const lesson of linkedLessons) {
        const classId = lesson.class?._id || lesson.class;
        const subjectId = lesson.subject?._id || lesson.subject;
        const scopeKey = `${classId}:${subjectId}`;
        if (!classId || !subjectId || seen.has(scopeKey)) continue;
        seen.add(scopeKey);
        scopes.push({ classId, subjectId });
    }

    const maps = await repository.findCurrentMapsByScopes({ schoolId, academicYear, scopes });
    const mapsByScope = new Map();
    for (const map of maps) {
        const scopeKey = `${map.classId}:${map.subject}`;
        const existing = mapsByScope.get(scopeKey);
        if (!existing || new Date(map.updatedAt) > new Date(existing.updatedAt)) {
            mapsByScope.set(scopeKey, map);
        }
    }

    for (const lesson of lessons) {
        if (!lesson?.curriculumLink?.unitKey) continue;
        const classId = lesson.class?._id || lesson.class;
        const subjectId = lesson.subject?._id || lesson.subject;
        const map = mapsByScope.get(`${classId}:${subjectId}`) || null;
        lesson.curriculumLinkInfo = resolveLessonUnitLink({ link: lesson.curriculumLink, map });
    }

    return lessons;
};
