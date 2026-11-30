import { assertCondition } from '../curriculum/curriculumErrors.js';
import { curriculumRepository } from '../curriculum/curriculumRepository.js';
import { loadUnitForRequest, getUnitStandards, assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import { UNIT_RESOURCE_KINDS } from '../../constants/curriculumLoop.js';
import CurriculumUnitResource from '../../models/CurriculumUnitResource.js';

const HTTP_URL_PATTERN = /^https?:\/\//i;

export const toResourcePayload = (resource = {}) => ({
    id: String(resource._id || ''),
    title: String(resource.title || ''),
    url: String(resource.url || ''),
    kind: UNIT_RESOURCE_KINDS.includes(resource.kind) ? resource.kind : 'link',
    standardId: resource.standardId ? String(resource.standardId) : null
});

export const createUnitResourceService = ({
    repository = curriculumRepository,
    ResourceModel = CurriculumUnitResource,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const listResourcesForUnit = async ({ schoolId, classId, subjectId, academicYear, unitKey }) => {
        const resources = await ResourceModel.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            unitKey: String(unitKey)
        }).sort({ createdAt: -1 }).lean();
        return resources.map(toResourcePayload);
    };

    const addResource = async ({ req, classId, subjectId, academicYear, unitKey, title, url, kind = 'link', standardId = null }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const { map, unit } = await loadUnitForRequest({ req, classId, subjectId, academicYear, unitKey, repository });

        const safeTitle = String(title || '').trim();
        assertCondition(safeTitle, 400, 'Resource title is required', { code: 'RESOURCE_TITLE_REQUIRED' });

        const safeUrl = String(url || '').trim();
        assertCondition(HTTP_URL_PATTERN.test(safeUrl), 400, 'Resource link must start with http:// or https://', { code: 'RESOURCE_URL_INVALID' });

        assertCondition(UNIT_RESOURCE_KINDS.includes(kind), 400, 'Unknown resource type', { code: 'RESOURCE_KIND_INVALID' });

        if (standardId) {
            const unitStandardIds = new Set(
                getUnitStandards(unit)
                    .map((standard) => (standard.id ? String(standard.id) : ''))
                    .filter(Boolean)
            );
            assertCondition(unitStandardIds.has(String(standardId)), 400, 'The standard is not part of this unit', { code: 'RESOURCE_STANDARD_NOT_IN_UNIT' });
        }

        const year = String(map.academicYear || academicYear || '');
        const created = await ResourceModel.create({
            school: req.schoolId,
            academicYear: year,
            class: classId,
            subject: subjectId,
            unitKey: String(unitKey),
            standardId: standardId || null,
            title: safeTitle.slice(0, 200),
            url: safeUrl,
            kind,
            createdBy: req.user?._id || null
        });
        return toResourcePayload(created);
    };

    const removeResource = async ({ req, unitKey, resourceId }) => {
        const resource = await ResourceModel.findById(resourceId).lean();
        assertCondition(
            resource && String(resource.school) === String(req.schoolId),
            404,
            'The resource was not found',
            { code: 'RESOURCE_NOT_FOUND' }
        );
        assertCondition(String(resource.unitKey) === String(unitKey), 404, 'The resource was not found', { code: 'RESOURCE_NOT_FOUND' });

        // Authorize against the stored resource scope; query parameters must not
        // widen access to a resource that belongs to another class or subject.
        await assertClassSubjectStaffAccess({
            req,
            classId: String(resource.class),
            subjectId: String(resource.subject),
            resolveTeacher,
            canTeach
        });

        await ResourceModel.deleteOne({ _id: resourceId, school: req.schoolId });
        return { id: String(resourceId) };
    };

    return { listResourcesForUnit, addResource, removeResource };
};

export const unitResourceService = createUnitResourceService();
