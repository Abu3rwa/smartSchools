import Class from '../../models/Class.js';
import PlpSupervisorAssignment from '../../models/PlpSupervisorAssignment.js';
import Subject from '../../models/Subject.js';
import User from '../../models/User.js';
import { getTeacherAssignments, getTeacherClassIds, resolveTeacherProfile } from '../../helpers/teacherScoping.js';
import { resolveRequestedAcademicYear } from '../../utils/academicYear.js';
import { canManageBehaviorAdmin } from '../behavior/accessService.js';
import { isBehaviorSystemEnabled } from '../behavior/settingsService.js';
import { getTeacherHomeroomClassIds, isHomeroomSubject } from '../plpAccessService.js';

// Who may see and write what in Student growth. Every other file here asks
// this one, so the page never has a second set of rules:
//   full    - a homeroom teacher, an admin, or a supervisor of that teacher:
//             every note and goal of the class
//   subject - a subject teacher: their own notes, and the academic goals of
//             their subject
//   none    - behavior staff: Behavior records only

export const growthError = (statusCode, message, code) => Object.assign(new Error(message), { statusCode, code });

const toId = (value) => (value ? String(value._id || value) : '');

const isAdmin = (user) => ['admin', 'super_admin'].includes(user?.role);

const loadClasses = async (filter) => Class.find({ isActive: true, ...filter })
    .select('name grade section academicYear subjects.subject')
    .sort({ grade: 1, name: 1, section: 1 })
    .lean();

const teacherAccess = async (req, academicYear) => {
    const [homeroom, teacher] = await Promise.all([
        getTeacherHomeroomClassIds(req.schoolId, req.user._id, academicYear),
        resolveTeacherProfile(req)
    ]);
    const [taught, assignments] = teacher
        ? await Promise.all([getTeacherClassIds(teacher._id), getTeacherAssignments(teacher._id)])
        : [[], []];
    const subjectsByClass = new Map();
    for (const { classId, subjectId } of assignments) {
        const key = toId(classId);
        subjectsByClass.set(key, [...(subjectsByClass.get(key) || []), toId(subjectId)]);
    }
    const full = new Set(homeroom);
    return {
        classIds: [...new Set([...homeroom, ...taught.map(toId)])],
        levelOf: (id) => (full.has(id) ? 'full' : 'subject'),
        ownSubjectsOf: (id) => subjectsByClass.get(id) || []
    };
};

const supervisedTeachers = async (req) => (await PlpSupervisorAssignment.find({
    school: req.schoolId, supervisor: req.user._id, active: true
}).select('teacher').lean()).map((row) => row.teacher);

const supervisorAccess = async (req, academicYear) => {
    const teachers = await supervisedTeachers(req);
    const lists = await Promise.all(teachers.map((teacher) => getTeacherHomeroomClassIds(req.schoolId, teacher, academicYear)));
    return { classIds: [...new Set(lists.flat())], levelOf: () => 'full' };
};

const loadScope = async (req) => {
    const academicYear = resolveRequestedAcademicYear(req.query?.academicYear || req.body?.academicYear, req.school);
    const { user } = req;
    const base = { school: req.schoolId, academicYear };
    let access = { classIds: null, levelOf: () => 'full' };
    if (user.role === 'teacher') access = await teacherAccess(req, academicYear);
    else if (user.role === 'department_principal') access = await supervisorAccess(req, academicYear);
    else if (!isAdmin(user)) access = { classIds: null, levelOf: () => 'none' };

    const [classes, behaviorEnabled] = await Promise.all([
        access.classIds?.length === 0
            ? []
            : loadClasses({ ...base, ...(access.classIds ? { _id: { $in: access.classIds } } : {}) }),
        isBehaviorSystemEnabled(req.schoolId)
    ]);
    const subjectIds = [...new Set(classes.flatMap((row) => (row.subjects || []).map((entry) => toId(entry.subject))))];
    const subjects = subjectIds.length
        ? await Subject.find({ _id: { $in: subjectIds }, school: req.schoolId }).select('name code').lean()
        : [];
    // Homeroom is a timetable subject with no skills, so it never takes a goal.
    const subjectNames = new Map(subjects.filter((row) => !isHomeroomSubject(row)).map((row) => [toId(row), row.name]));

    return {
        academicYear,
        behaviorEnabled,
        isAdmin: isAdmin(user),
        // A supervisor reads; teachers and admins write.
        canWritePlp: isAdmin(user) || user.role === 'teacher',
        canManageBehavior: canManageBehaviorAdmin(user),
        classes: classes.map((row) => {
            const id = toId(row);
            const level = access.levelOf(id);
            const own = access.ownSubjectsOf?.(id) || null;
            const named = [...new Set((row.subjects || []).map((entry) => toId(entry.subject)))]
                .filter((subjectId) => subjectNames.has(subjectId))
                .map((subjectId) => ({ id: subjectId, name: subjectNames.get(subjectId) }))
                .sort((a, b) => a.name.localeCompare(b.name));
            return {
                id,
                name: row.name || '',
                grade: row.grade || '',
                section: row.section || '',
                level,
                // Academic Excellence shows a teacher only the subjects they teach.
                subjects: own ? named.filter((subject) => own.includes(subject.id)) : named
            };
        })
    };
};

const scopes = new WeakMap();

/** The classes of the signed-in person, read once for each request. */
export const getGrowthScope = (req) => {
    if (!scopes.has(req)) scopes.set(req, loadScope(req));
    return scopes.get(req);
};

/** The page for one teacher's homeroom classes, as a supervisor opens it from the list of teachers. */
export const getTeacherScope = async (req, teacherId) => {
    const scope = await getGrowthScope(req);
    const [own, teacher] = await Promise.all([
        getTeacherHomeroomClassIds(req.schoolId, teacherId, scope.academicYear),
        User.findOne({ _id: teacherId, school: req.schoolId }).select('firstName lastName').lean()
    ]);
    const classes = scope.classes.filter((row) => row.level === 'full' && own.includes(row.id));
    return {
        ...scope,
        classes,
        teacher: {
            id: String(teacherId),
            name: classes.length ? [teacher?.firstName, teacher?.lastName].filter(Boolean).join(' ') : ''
        }
    };
};

/**
 * The PLP records this person may open, in any school year. The same people
 * as in plpAccessService: homeroom teachers, their supervisors and admins.
 */
export const openRecordFilter = async (req) => {
    const base = { school: req.schoolId };
    if (isAdmin(req.user)) return base;
    if (req.user.role === 'teacher') {
        return { ...base, class: { $in: await getTeacherHomeroomClassIds(req.schoolId, req.user._id) } };
    }
    if (req.user.role === 'department_principal') return { ...base, teacher: { $in: await supervisedTeachers(req) } };
    return { ...base, _id: { $in: [] } };
};

/** The class asked for, or an error when it is not one of theirs. */
export const requireClass = async (req, classId) => {
    const scope = await getGrowthScope(req);
    const classroom = scope.classes.find((row) => row.id === String(classId || ''));
    if (!classroom) throw growthError(403, 'This is not one of your classes.', 'CLASS_NOT_YOURS');
    return { scope, classroom };
};

/** One class, or every class of theirs when none is named. */
export const classesFor = async (req, classId) => (classId
    ? [(await requireClass(req, classId)).classroom]
    : (await getGrowthScope(req)).classes);

/** Which PLP notes they may read in these classes. */
export const noteScopeFilter = (req, classes) => {
    const full = classes.filter((row) => row.level === 'full').map((row) => row.id);
    const own = classes.filter((row) => row.level === 'subject').map((row) => row.id);
    return {
        school: req.schoolId,
        $or: [{ class: { $in: full } }, { class: { $in: own }, teacher: req.user._id }]
    };
};

/** Whether they may read a goal, given the class of its record. */
export const canSeeGoal = (classroom, goal) => classroom?.level === 'full'
    || (classroom?.level === 'subject'
        && goal.goalType === 'academic'
        && classroom.subjects.some((subject) => subject.id === toId(goal.linkedSubjectId)));
