import LiveGroup from '../../models/LiveGroup.js';
import Student from '../../models/Student.js';
import {
    loadUnitForRequest,
    getUnitStandards,
    assertClassSubjectStaffAccess
} from './unitLookup.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';

const toId = (value) => (value ? String(value) : '');

const displayName = (student) => [student?.firstName, student?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();

/**
 * Turns the Academic Excellence (Student) ids a teacher picked into the User ids
 * a Live Lesson group is built from. A student with no app account is reported
 * back so the teacher sees who was not added — never dropped silently. A student
 * can be in one live group per class, so each one comes with the group they have.
 */
export const createStandardLiveGroupService = ({
    models = { LiveGroup, Student },
    loadUnit = loadUnitForRequest,
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const getMembers = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        standardId,
        studentIds
    }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const { unit } = await loadUnit({ req, classId, subjectId, academicYear, unitKey });
        const inUnit = getUnitStandards(unit)
            .some((standard) => standard.id && String(standard.id) === String(standardId));
        assertCondition(inUnit, 404, 'The standard is not part of this unit', {
            code: 'UNIT_STANDARD_NOT_FOUND'
        });

        const ids = [...new Set((Array.isArray(studentIds) ? studentIds : []).map(toId).filter(Boolean))];
        const [students, groups] = ids.length
            ? await Promise.all([
                models.Student.find({ _id: { $in: ids }, school: req.schoolId })
                    .select('user firstName lastName')
                    .lean(),
                models.LiveGroup.find({ school: req.schoolId, classId }).select('name studentIds').lean()
            ])
            : [[], []];
        const groupByUser = new Map(groups.flatMap((group) => (
            (group.studentIds || []).map((userId) => [toId(userId), group.name])
        )));
        const byId = new Map(students.map((student) => [toId(student._id), student]));

        const members = [];
        const seenUsers = new Set();
        const skipped = [];

        for (const id of ids) {
            const student = byId.get(id);
            const userId = toId(student?.user);
            if (userId) {
                if (!seenUsers.has(userId)) {
                    seenUsers.add(userId);
                    members.push({
                        userId,
                        name: displayName(student) || 'Student',
                        groupName: groupByUser.get(userId) || ''
                    });
                }
            } else {
                skipped.push({ id, name: displayName(student) || 'Student' });
            }
        }

        return {
            userStudentIds: members.map((member) => member.userId),
            members,
            skipped,
            groupNames: groups.map((group) => group.name)
        };
    };

    return { getMembers };
};

export const standardLiveGroupService = createStandardLiveGroupService();

export default standardLiveGroupService;
