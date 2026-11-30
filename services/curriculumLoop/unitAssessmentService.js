import { assertCondition, createHttpError } from '../curriculum/curriculumErrors.js';
import { curriculumRepository } from '../curriculum/curriculumRepository.js';
import {
    loadUnitForRequest,
    buildUnitSummaries,
    assertClassSubjectStaffAccess
} from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import { deriveAssessmentKind, ASSESSMENT_KIND } from '../../utils/assessmentKind.js';
import {
    UNIT_ASSESSMENT_ROLES,
    UNIT_ASSESSMENT_SOURCE_TYPES
} from '../../constants/curriculumLoop.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import Assignment from '../../models/Assignment.js';
import Grade from '../../models/Grade.js';
import Standard from '../../models/Standard.js';
import CurriculumUnitAssessment from '../../models/CurriculumUnitAssessment.js';
import { unitResourceService } from './unitResourceService.js';

const HIDDEN_ASSESSMENT_KINDS = new Set([
    ASSESSMENT_KIND.GENERAL_TEST,
    ASSESSMENT_KIND.GRAMMAR_TEST
]);

const toLinkPayload = (link = {}, sourceRemoved = false) => ({
    id: String(link._id || ''),
    role: link.role,
    sourceType: link.sourceType,
    title: String(link.titleSnapshot || ''),
    standardAssignmentId: link.standardAssignment ? String(link.standardAssignment) : null,
    assessmentGroupId: link.assessmentGroupId ? String(link.assessmentGroupId) : null,
    formAssignmentId: link.googleFormAssignment ? String(link.googleFormAssignment) : null,
    sourceRemoved
});

export const createUnitAssessmentService = ({
    repository = curriculumRepository,
    models = { StandardAssignment, Assignment, Grade, Standard, CurriculumUnitAssessment },
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    resourceLister = (scope) => unitResourceService.listResourcesForUnit(scope)
} = {}) => {
    const resolveSource = async ({
        sourceType,
        standardAssignmentId,
        assessmentGroupId,
        formAssignmentId,
        schoolId,
        classId,
        subjectId,
        academicYear
    }) => {
        if (sourceType === 'google_form') {
            assertCondition(formAssignmentId, 400, 'Choose a Google Form quiz to link', { code: 'ASSESSMENT_LINK_SOURCE_REQUIRED' });

            const formAssignment = await models.Assignment.findOne({
                _id: formAssignmentId,
                school: schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                assignmentTypeKey: 'google_form'
            }).select('title').lean();
            assertCondition(
                formAssignment,
                404,
                'The Google Form quiz was not found',
                { code: 'ASSESSMENT_SOURCE_MISSING' }
            );

            return {
                standardAssignment: null,
                assessmentGroupId: null,
                googleFormAssignment: formAssignment._id,
                titleSnapshot: String(formAssignment.title || '').slice(0, 200)
            };
        }

        if (sourceType === 'standard_assignment') {
            assertCondition(standardAssignmentId, 400, 'Choose a standards test to link', { code: 'ASSESSMENT_LINK_SOURCE_REQUIRED' });

            const assignment = await models.StandardAssignment.findById(standardAssignmentId).lean();
            assertCondition(
                assignment && String(assignment.school) === String(schoolId),
                404,
                'The assessment was not found',
                { code: 'ASSESSMENT_SOURCE_MISSING' }
            );
            assertCondition(
                String(assignment.class) === String(classId) && String(assignment.subject) === String(subjectId),
                400,
                'The assessment belongs to another class or subject',
                { code: 'ASSESSMENT_LINK_SCOPE_MISMATCH' }
            );
            if (assignment.academicYear) {
                assertCondition(
                    String(assignment.academicYear) === String(academicYear),
                    400,
                    'The assessment belongs to another academic year',
                    { code: 'ASSESSMENT_LINK_SCOPE_MISMATCH' }
                );
            }

            const standard = assignment.standard
                ? await models.Standard.findOne({ _id: assignment.standard, school: schoolId }).select('category').lean()
                : null;
            const kind = deriveAssessmentKind(assignment, standard);
            assertCondition(
                !HIDDEN_ASSESSMENT_KINDS.has(kind),
                400,
                'This test is not a curriculum standards assessment',
                { code: 'ASSESSMENT_LINK_HIDDEN_KIND' }
            );

            return {
                standardAssignment: assignment._id,
                assessmentGroupId: null,
                googleFormAssignment: null,
                titleSnapshot: String(assignment.title || '').slice(0, 200)
            };
        }

        const groupId = String(assessmentGroupId || '').trim();
        assertCondition(groupId, 400, 'Choose a gradebook quiz to link', { code: 'ASSESSMENT_LINK_SOURCE_REQUIRED' });

        const gradeRow = await models.Grade.findOne({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            assessmentGroupId: groupId
        }).select('title category gradeType').lean();
        assertCondition(gradeRow, 404, 'The gradebook quiz was not found', { code: 'ASSESSMENT_SOURCE_MISSING' });

        const title = String(gradeRow.title || gradeRow.category || gradeRow.gradeType || '').slice(0, 200);
        return { standardAssignment: null, assessmentGroupId: groupId, googleFormAssignment: null, titleSnapshot: title };
    };

    const linkAssessment = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        role,
        sourceType,
        standardAssignmentId = null,
        assessmentGroupId = null,
        formAssignmentId = null
    }) => {
        assertCondition(UNIT_ASSESSMENT_ROLES.includes(role), 400, 'Choose an assessment role', { code: 'ASSESSMENT_LINK_ROLE_INVALID' });
        assertCondition(UNIT_ASSESSMENT_SOURCE_TYPES.includes(sourceType), 400, 'Unknown assessment source', { code: 'ASSESSMENT_LINK_SOURCE_INVALID' });

        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const { map } = await loadUnitForRequest({ req, classId, subjectId, academicYear, unitKey, repository });
        const year = String(map.academicYear || academicYear || '');

        const source = await resolveSource({
            sourceType,
            standardAssignmentId,
            assessmentGroupId,
            formAssignmentId,
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear: year
        });

        const existing = await models.CurriculumUnitAssessment.findOne({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear: year,
            unitKey: String(unitKey),
            sourceType,
            standardAssignment: source.standardAssignment,
            assessmentGroupId: source.assessmentGroupId,
            googleFormAssignment: source.googleFormAssignment
        }).lean();
        assertCondition(!existing, 409, 'This assessment is already linked to the unit', { code: 'ASSESSMENT_LINK_EXISTS' });

        let created;
        try {
            created = await models.CurriculumUnitAssessment.create({
                school: req.schoolId,
                academicYear: year,
                class: classId,
                subject: subjectId,
                unitKey: String(unitKey),
                role,
                sourceType,
                standardAssignment: source.standardAssignment,
                assessmentGroupId: source.assessmentGroupId,
                googleFormAssignment: source.googleFormAssignment,
                titleSnapshot: source.titleSnapshot,
                createdBy: req.user?._id || null
            });
        } catch (error) {
            if (error?.code === 11000) {
                throw createHttpError(409, 'This assessment is already linked to the unit', { code: 'ASSESSMENT_LINK_EXISTS' });
            }
            throw error;
        }

        return toLinkPayload(created);
    };

    const unlinkAssessment = async ({ req, unitKey, linkId }) => {
        const link = await models.CurriculumUnitAssessment.findById(linkId).lean();
        assertCondition(
            link && String(link.school) === String(req.schoolId),
            404,
            'The unit link was not found',
            { code: 'UNIT_LINK_NOT_FOUND' }
        );
        assertCondition(String(link.unitKey) === String(unitKey), 404, 'The unit link was not found', { code: 'UNIT_LINK_NOT_FOUND' });

        await assertClassSubjectStaffAccess({
            req,
            classId: String(link.class),
            subjectId: String(link.subject),
            resolveTeacher,
            canTeach
        });

        await models.CurriculumUnitAssessment.deleteOne({ _id: linkId, school: req.schoolId });
        return { id: String(linkId) };
    };

    const attachSourceState = async ({ links, schoolId, classId, subjectId, academicYear }) => {
        const assignmentIds = links
            .filter((link) => link.sourceType === 'standard_assignment' && link.standardAssignment)
            .map((link) => link.standardAssignment);
        const groupIds = links
            .filter((link) => link.sourceType === 'gradebook_assessment' && link.assessmentGroupId)
            .map((link) => link.assessmentGroupId);
        const formAssignmentIds = links
            .filter((link) => link.sourceType === 'google_form' && link.googleFormAssignment)
            .map((link) => link.googleFormAssignment);

        const [assignments, existingGroups, formAssignments] = await Promise.all([
            assignmentIds.length
                ? models.StandardAssignment.find({ _id: { $in: assignmentIds }, school: schoolId }).select('title').lean()
                : Promise.resolve([]),
            groupIds.length
                ? models.Grade.distinct('assessmentGroupId', {
                    school: schoolId,
                    class: classId,
                    subject: subjectId,
                    academicYear,
                    assessmentGroupId: { $in: groupIds }
                })
                : Promise.resolve([]),
            formAssignmentIds.length
                ? models.Assignment.find({ _id: { $in: formAssignmentIds }, school: schoolId }).select('title').lean()
                : Promise.resolve([])
        ]);

        const existingAssignmentIds = new Set(assignments.map((assignment) => String(assignment._id)));
        const existingGroupIds = new Set(existingGroups.map((groupId) => String(groupId)));
        const existingFormIds = new Set(formAssignments.map((assignment) => String(assignment._id)));

        return links.map((link) => {
            let removed;
            if (link.sourceType === 'standard_assignment') {
                removed = !existingAssignmentIds.has(String(link.standardAssignment));
            } else if (link.sourceType === 'google_form') {
                removed = !existingFormIds.has(String(link.googleFormAssignment));
            } else {
                removed = !existingGroupIds.has(String(link.assessmentGroupId));
            }
            return toLinkPayload(link, removed);
        });
    };

    const getUnitHub = async ({ req, classId, subjectId, academicYear, unitKey }) => {
        const { map, unit } = await loadUnitForRequest({ req, classId, subjectId, academicYear, unitKey, repository });
        const year = String(map.academicYear || academicYear || '');
        const summary = buildUnitSummaries(map).find((entry) => entry.key === String(unitKey))
            || { startWeek: null, endWeek: null, standards: [] };

        const links = await models.CurriculumUnitAssessment.find({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear: year,
            unitKey: String(unitKey)
        }).sort({ createdAt: -1 }).lean();

        const assessments = await attachSourceState({
            links,
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear: year
        });

        const resources = resourceLister
            ? await resourceLister({
                schoolId: req.schoolId,
                classId,
                subjectId,
                academicYear: year,
                unitKey: String(unitKey)
            })
            : [];

        return {
            mapId: map._id,
            unit: {
                key: String(unit.unitKey || ''),
                title: String(unit.title || ''),
                startWeek: summary.startWeek,
                endWeek: summary.endWeek,
                standards: summary.standards
            },
            assessments,
            resources
        };
    };

    return { linkAssessment, unlinkAssessment, getUnitHub };
};

export const unitAssessmentService = createUnitAssessmentService();
