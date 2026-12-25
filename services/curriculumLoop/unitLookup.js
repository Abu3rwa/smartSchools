import { normalizeStandardCode } from './csvImport/curriculumCsvStandardMatcher.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { isDepartmentAllowed } from '../curriculum/curriculumUtils.js';
import {
    ensureTeacherMapScope,
    isOwnedBy,
    isTeacherLimited
} from '../curriculum/curriculumMapServiceHelpers.js';
import { curriculumRepository } from '../curriculum/curriculumRepository.js';
import { resolveAcademicYearDateRange } from '../../utils/academicYear.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';

const STAFF_ROLES = new Set(['admin', 'super_admin', 'department_principal']);

const toIdentity = (standard = {}) => {
    const standardId = String(standard.standardId || '').trim();
    if (standardId) return `id:${standardId}`;
    const code = normalizeStandardCode(standard.code);
    return code ? `code:${code}` : '';
};

/**
 * Union of the standards linked across a unit's items. The same standard
 * appears once; it is a priority standard when any item marks it.
 */
export const getUnitStandards = (unit = {}) => {
    const byIdentity = new Map();

    for (const item of Array.isArray(unit?.items) ? unit.items : []) {
        for (const standard of Array.isArray(item?.standards) ? item.standards : []) {
            const identity = toIdentity(standard);
            if (!identity) continue;

            const existing = byIdentity.get(identity);
            if (!existing) {
                byIdentity.set(identity, {
                    id: standard.standardId || null,
                    code: normalizeStandardCode(standard.code),
                    name: String(standard.title || '').trim(),
                    description: String(standard.description || '').trim(),
                    framework: String(standard.framework || '').trim(),
                    isPriority: standard.isPriority === true
                });
            } else if (standard.isPriority === true) {
                existing.isPriority = true;
            }
        }
    }

    return [...byIdentity.values()];
};

const toWeek = (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number >= 1 && number <= 53 ? Math.round(number) : null;
};

const weekRangeOf = (items = []) => {
    const starts = items.map((item) => toWeek(item?.startWeek)).filter(Boolean);
    const ends = items.map((item) => toWeek(item?.endWeek ?? item?.startWeek)).filter(Boolean);
    return {
        startWeek: starts.length ? Math.min(...starts) : null,
        endWeek: ends.length ? Math.max(...ends) : null
    };
};

export const getUnitWeekRange = (unit = {}) => weekRangeOf(
    Array.isArray(unit?.items) ? unit.items : []
);

export const buildUnitSummaries = (map = {}) => (Array.isArray(map?.sections) ? map.sections : [])
    .map((section) => {
        const items = Array.isArray(section?.items) ? section.items : [];
        const { startWeek, endWeek } = weekRangeOf(items);
        return {
            key: String(section?.unitKey || ''),
            title: String(section?.title || ''),
            startWeek,
            endWeek,
            standards: getUnitStandards(section),
            items: items.map((item) => ({
                itemKey: String(item?.itemKey || ''),
                title: String(item?.title || ''),
                startWeek: toWeek(item?.startWeek),
                endWeek: toWeek(item?.endWeek ?? item?.startWeek),
                plannedLessons: (Array.isArray(item?.plannedLessons) ? item.plannedLessons : []).map((lesson) => ({
                    lessonKey: String(lesson?.lessonKey || ''),
                    title: String(lesson?.title || ''),
                    date: lesson?.date || null
                }))
            }))
        };
    });

/**
 * Units of the current map for (class, subject, year), applying the same
 * visibility rule as GET /api/curriculum-maps/:mapId.
 */
export const loadCurrentMapForRequest = async ({
    req, classId, subjectId, academicYear, unitKey = null, repository = curriculumRepository
}) => {
    const [map, teacherScope] = await Promise.all([
        repository.findCurrentMapUnits({ schoolId: req.schoolId, academicYear, classId, subjectId, unitKey }),
        req.user?.role === 'teacher'
            ? repository.getTeacherScope({ schoolId: req.schoolId, userId: req.user._id })
            : null
    ]);
    if (!map) return null;

    assertCondition(isDepartmentAllowed(req.departmentId, map.department), 403, 'Map outside your department scope');
    await ensureTeacherMapScope({ repository, req, map, teacherScope });
    if (isTeacherLimited(req)) {
        assertCondition(
            map.status === 'published' || isOwnedBy(map, req.user._id),
            403,
            'Teachers can only view published maps or maps they created'
        );
    }
    return map;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Which week of the school year it is, counted like the weeks of a unit; null when the year has no dates. */
export const schoolWeekOf = ({ academicYear, school, now = new Date() }) => {
    const range = resolveAcademicYearDateRange(academicYear, school);
    return range ? Math.max(0, Math.floor((now - range.startDate) / WEEK_MS) + 1) : null;
};

export const describeUnits = (map, academicYear, school) => (map
    ? {
        mapId: map._id,
        academicYear: map.academicYear,
        units: buildUnitSummaries(map),
        currentUnitKey: String(map.currentUnitKey || ''),
        currentWeek: schoolWeekOf({ academicYear: map.academicYear, school })
    }
    : { mapId: null, academicYear, units: [] });

export const listCurrentUnits = async ({ req, repository = curriculumRepository }) => {
    const { classId, subjectId, academicYear } = req.query;
    const map = await loadCurrentMapForRequest({ req, classId, subjectId, academicYear, repository });
    return describeUnits(map, academicYear, req.school);
};

export const findUnit = (map, unitKey) => (Array.isArray(map?.sections) ? map.sections : [])
    .find((section) => String(section?.unitKey || '') === String(unitKey || '')) || null;

/**
 * Loads the current map and one unit for a staff member, failing with a
 * lookup error instead of an empty payload.
 */
export const loadUnitForRequest = async ({
    req,
    classId,
    subjectId,
    academicYear,
    unitKey,
    repository = curriculumRepository
}) => {
    const map = await loadCurrentMapForRequest({
        req, classId, subjectId, academicYear, unitKey: String(unitKey || ''), repository
    });
    assertCondition(map, 404, 'There is no current curriculum map for this class and subject', { code: 'UNIT_MAP_MISSING' });

    const unit = findUnit(map, unitKey);
    assertCondition(unit, 404, 'The unit is not in the current map', { code: 'UNIT_NOT_FOUND' });

    return { map, unit };
};

// One request passes through several services that each check access. Only an
// answer of "yes" is remembered, and only for that request.
const allowedByRequest = new WeakMap();

/**
 * Unit links and their catalog are writable/readable by admins, department
 * principals, and teachers assigned to the class + subject.
 */
export const assertClassSubjectStaffAccess = async ({
    req,
    classId,
    subjectId,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
}) => {
    if (STAFF_ROLES.has(req?.user?.role)) return;
    assertCondition(req?.user?.role === 'teacher', 403, 'Only teachers and administrators can use unit links');
    const key = `${req.user._id}:${classId}:${subjectId}`;
    if (allowedByRequest.get(req)?.has(key)) return;
    const teacher = await resolveTeacher(req);
    assertCondition(teacher, 403, 'Teacher profile not found');
    const allowed = await canTeach(teacher._id, classId, subjectId);
    assertCondition(allowed, 403, 'You are not assigned to this class and subject');
    allowedByRequest.set(req, (allowedByRequest.get(req) || new Set()).add(key));
};
