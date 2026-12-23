import Student from '../models/Student.js';
import Class from '../models/Class.js';
import User from '../models/User.js';
import School from '../models/School.js';
import StudentPromotionDecision from '../models/StudentPromotionDecision.js';
import StudentYearSummary from '../models/StudentYearSummary.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { resolveTeacherProfile, getTeacherClassIds } from '../helpers/teacherScoping.js';
import { enrolledClassesAfterMove, findStaleSameGradeEnrollments, removeStaleSameGradeEnrollments } from '../helpers/classMoves.js';
import { applyDepartmentScope } from '../helpers/departmentScope.js';
import { findMovedOnStudents } from '../helpers/classRoster.js';
import { STUDENT_PICKER_FIELDS, studentSearchConditions } from '../helpers/studentSearch.js';
import { findStudentsWithRecords } from '../services/studentRemovalService.js';
import { buildClassMoveUpdate, buildHistoryEntry, findSchoolClass } from '../services/studentEnrollmentService.js';
import { resolveSchoolFeatureContext } from '../middleware/featureGate.js';
import { uploadFile, deleteFile } from '../services/firebaseStorageService.js';
import { runImportPipeline } from '../services/import/importPipeline.js';
import {
    deliverLoginInvite,
    generateInvitePassword,
    upsertInvitedUser
} from '../services/accountInviteService.js';

const generateTempPassword = generateInvitePassword;
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
const RE_ENROLLMENT_STATUSES = new Set([
    'pending_contact',
    'documents_pending',
    'financial_clearance_pending',
    'approved_for_placement',
    'enrolled'
]);
const PROMOTION_DECISION_TYPES = new Set(['promote', 'retain', 'promote_with_conditions', 'hold_review']);
const PROMOTION_APPROVAL_STATUSES = new Set(['pending', 'approved', 'rejected']);

const parseBooleanParam = (value) => {
    if (value === true || value === false) return value;
    if (value === undefined || value === null) return false;
    const normalized = String(value).trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
};

const normalizeStudentStatus = (value) => String(value || '').trim().toLowerCase();

const normalizeEmail = (value) => {
    if (typeof value !== 'string') return null;
    const normalized = value.trim().toLowerCase();
    return normalized || null;
};

const resolvePreferredStudentLoginEmail = ({ studentEmail, legacyEmail }) => {
    return normalizeEmail(legacyEmail) || normalizeEmail(studentEmail);
};

const getStudentCapacityContext = async (schoolId) => {
    const featureContext = await resolveSchoolFeatureContext(schoolId);
    const rawLimit = featureContext?.limits?.maxStudents;
    const maxStudents = Number(rawLimit);

    if (!Number.isFinite(maxStudents) || maxStudents < 0) {
        return {
            isLimited: false,
            maxStudents: null,
            currentStudents: await Student.countDocuments({ school: schoolId, status: 'active' })
        };
    }

    const currentStudents = await Student.countDocuments({ school: schoolId, status: 'active' });
    return {
        isLimited: true,
        maxStudents,
        currentStudents,
        remainingSeats: Math.max(0, maxStudents - currentStudents)
    };
};

const buildStudentLimitReachedMessage = ({ maxStudents, currentStudents }) => (
    `Student limit reached for your plan. You can have up to ${maxStudents} active students and currently have ${currentStudents}. Please request an upgrade to add more students.`
);

const appendClassHistoryEntry = (student, leftAt = new Date()) => {
    if (!student?.currentClass) return null;
    return {
        academicYear: student.academicYear,
        class: student.currentClass,
        leftAt
    };
};

const parseDateOrNull = (value) => {
    if (value === null) return null;
    if (value === undefined) return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const ensureClassCapacity = async ({ schoolId, classDoc, excludedStudentId = null }) => {
    const limit = Number(classDoc?.capacity ?? 0);
    if (!Number.isFinite(limit) || limit <= 0) {
        return { isLimited: false, limit: null, enrolled: null };
    }

    const enrollmentQuery = {
        school: schoolId,
        $or: [{ enrolledClasses: classDoc._id }, { currentClass: classDoc._id }],
        status: 'active'
    };

    if (excludedStudentId) {
        enrollmentQuery._id = { $ne: excludedStudentId };
    }

    const enrolled = await Student.countDocuments(enrollmentQuery);
    if (enrolled >= limit) {
        const className = classDoc.name || `Grade ${classDoc.grade}${classDoc.section ? `-${classDoc.section}` : ''}`;
        throw new Error(`Target class ${className} is full (${enrolled}/${limit})`);
    }

    return { isLimited: true, limit, enrolled };
};

const getSchoolPromotionReasonCodeSet = async (schoolId) => {
    const school = await School.findById(schoolId)
        .select('settings.admissionsPromotion.reasonCodes')
        .lean();

    const configured = school?.settings?.admissionsPromotion?.reasonCodes;
    if (!Array.isArray(configured) || configured.length === 0) {
        return null;
    }

    return new Set(
        configured
            .map((code) => String(code || '').trim().toUpperCase())
            .filter(Boolean)
    );
};

const splitContactName = (fullName = '', fallbackLastName = 'Parent') => {
    const normalized = String(fullName || '').trim().replace(/\s+/g, ' ');
    if (!normalized) {
        return { firstName: 'Parent', lastName: fallbackLastName || 'User' };
    }
    const parts = normalized.split(' ');
    if (parts.length === 1) {
        return { firstName: parts[0], lastName: fallbackLastName || 'User' };
    }
    return {
        firstName: parts[0],
        lastName: parts.slice(1).join(' ') || fallbackLastName || 'User'
    };
};

const buildParentContacts = (student) => {
    const parentInfo = student.parentInfo || {};
    const rawContacts = [
        {
            relation: 'father',
            relationLabel: 'Father',
            name: parentInfo.fatherName || '',
            email: parentInfo.fatherEmail || ''
        },
        {
            relation: 'mother',
            relationLabel: 'Mother',
            name: parentInfo.motherName || '',
            email: parentInfo.motherEmail || ''
        },
        {
            relation: 'guardian',
            relationLabel: 'Guardian',
            name: parentInfo.guardianName || '',
            email: parentInfo.guardianEmail || ''
        }
    ];

    const byEmail = new Map();
    for (const contact of rawContacts) {
        const email = String(contact.email || '').trim().toLowerCase();
        if (!email) continue;
        if (!byEmail.has(email)) {
            byEmail.set(email, {
                email,
                name: String(contact.name || '').trim(),
                relationLabels: [contact.relationLabel]
            });
            continue;
        }
        const existing = byEmail.get(email);
        if (contact.name && !existing.name) existing.name = String(contact.name).trim();
        if (!existing.relationLabels.includes(contact.relationLabel)) {
            existing.relationLabels.push(contact.relationLabel);
        }
    }

    return Array.from(byEmail.values()).map((item) => ({
        ...item,
        relationLabel: item.relationLabels.join('/')
    }));
};

const buildParentInviteGroups = (students = []) => {
    const byEmail = new Map();

    for (const student of students) {
        const studentName = `${student.firstName || ''} ${student.lastName || ''}`.trim() || student.studentId || 'Student';
        for (const contact of buildParentContacts(student)) {
            const email = String(contact.email || '').trim().toLowerCase();
            if (!email) continue;

            if (!byEmail.has(email)) {
                byEmail.set(email, {
                    email,
                    name: contact.name || '',
                    relationLabels: new Set([contact.relationLabel]),
                    linkedStudents: new Set([studentName]),
                    studentIds: new Map([[String(student._id), student._id]])
                });
                continue;
            }

            const existing = byEmail.get(email);
            if (!existing.name && contact.name) existing.name = contact.name;
            existing.relationLabels.add(contact.relationLabel);
            existing.linkedStudents.add(studentName);
            existing.studentIds.set(String(student._id), student._id);
        }
    }

    return Array.from(byEmail.values()).map((item) => ({
        email: item.email,
        name: item.name,
        relationLabel: Array.from(item.relationLabels).join('/'),
        linkedStudents: Array.from(item.linkedStudents),
        studentIds: Array.from(item.studentIds.values())
    }));
};

const ensureStudentUserLink = async (student, userId) => {
    if (student.user?.toString() === userId.toString()) {
        return;
    }
    student.user = userId;
    await student.save();
};

const prepareStudentLoginCredentials = async ({
    student,
    email,
    actorUserId,
    sendEmail = false
}) => {
    const tempPassword = generateTempPassword();
    const inviteProvision = await upsertInvitedUser({
        existingUserId: student.user || null,
        schoolId: student.school,
        email,
        firstName: student.firstName,
        lastName: student.lastName,
        role: 'student',
        tempPassword,
        allowRoleCorrection: true
    });

    await ensureStudentUserLink(student, inviteProvision.user._id);

    const inviteDelivery = sendEmail
        ? await deliverLoginInvite({
            schoolId: student.school,
            actorUserId,
            recipientUser: inviteProvision.user,
            recipientEmail: inviteProvision.email,
            recipientName: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
            role: 'student',
            tempPassword,
            studentId: student._id
        })
        : { emailSent: false, error: null };

    return {
        studentId: student._id,
        userId: inviteProvision.user._id,
        email: inviteProvision.email,
        tempPassword,
        created: inviteProvision.created,
        emailSent: inviteDelivery.emailSent,
        error: inviteDelivery.error || null
    };
};

const inviteParentContactGroup = async ({
    schoolId,
    actorUserId,
    contactGroup,
    fallbackLastName = 'Parent'
}) => {
    const tempPassword = generateTempPassword();
    const parsedName = splitContactName(contactGroup.name, fallbackLastName);
    const inviteProvision = await upsertInvitedUser({
        schoolId,
        email: contactGroup.email,
        firstName: parsedName.firstName,
        lastName: parsedName.lastName,
        role: 'parent',
        tempPassword
    });

    const inviteDelivery = await deliverLoginInvite({
        schoolId,
        actorUserId,
        recipientUser: inviteProvision.user,
        recipientEmail: inviteProvision.email,
        recipientName: contactGroup.name || `${parsedName.firstName} ${parsedName.lastName}`.trim(),
        role: 'parent',
        tempPassword,
        linkedStudents: contactGroup.linkedStudents,
        studentId: contactGroup.studentIds.length === 1 ? contactGroup.studentIds[0] : null
    });

    return {
        relation: contactGroup.relationLabel,
        name: contactGroup.name || `${parsedName.firstName} ${parsedName.lastName}`.trim(),
        email: inviteProvision.email,
        userId: inviteProvision.user._id,
        created: inviteProvision.created,
        tempPassword,
        emailSent: inviteDelivery.emailSent,
        linkedStudents: contactGroup.linkedStudents,
        error: inviteDelivery.error || null
    };
};

/**
 * @desc    Get all students
 * @route   GET /api/students
 * @access  Private
 */
export const getStudents = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search, classId, status, academicYear, fields } = req.query;
    const isUnassignedClassFilter = classId === 'unassigned';
    const effectiveAcademicYear = academicYear || req.academicYear;
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const parsedLimit = String(limit).toLowerCase() === 'all'
        ? 0
        : Math.max(parseInt(limit, 10) || 0, 0);
    const shouldPaginate = parsedLimit > 0;

    const query = {};
    // Search, year and teacher access each bring their own $or. They are kept as
    // separate conditions: writing them to query.$or let the teacher's class
    // list replace the search, so searching changed nothing for teachers.
    const conditions = studentSearchConditions(search);

    if (classId === 'unassigned') {
        query.currentClass = null;
    } else if (classId) {
        // The Class column, the class roster and its counters all read currentClass.
        // Matching enrolledClasses too surfaced students whose class list still carried a
        // class they had already left, contradicting the class shown in the table.
        // A closed class also lists the students who finished its year there.
        const movedOn = await findMovedOnStudents({ schoolId: req.schoolId, classIds: [classId] });
        if (movedOn.size > 0) {
            conditions.push({ $or: [{ currentClass: classId }, { _id: { $in: [...movedOn.keys()] } }] });
        } else {
            query.currentClass = classId;
        }

        // Verify class access for department principals
        if (req.departmentId && req.user.role === 'department_principal') {
            const targetClass = await Class.findById(classId).select('department');
            if (targetClass) {
                const classDeptId = targetClass.department?._id || targetClass.department;
                if (!classDeptId || classDeptId.toString() !== req.departmentId.toString()) {
                    return res.status(403).json({ success: false, message: 'Not authorized for this class department' });
                }
            }
        }
    } else if (effectiveAcademicYear && req.schoolAcademicYear && effectiveAcademicYear < req.schoolAcademicYear) {
        // A past year lists everyone who was there, including those who moved on.
        conditions.push({
            $or: [
                { academicYear: effectiveAcademicYear },
                { 'classEnrollmentHistory.academicYear': effectiveAcademicYear }
            ]
        });
    } else if (effectiveAcademicYear) {
        query.academicYear = effectiveAcademicYear;
    }

    if (status) query.status = status;

    // Only apply department scope to the student query if NOT filtering by a specific class.
    // This ensures that if a student is correctly enrolled in a class, they are visible 
    // even if their individual 'department' field is missing or out of sync, as long as
    // the user has access to that class.
    if (!classId || isUnassignedClassFilter) {
        applyDepartmentScope(query, req.departmentId);
    }
    
    if (req.queryFilter?.departmentId) query.department = req.queryFilter.departmentId;

    // Access Control: Teachers see only students in their assigned classes
    if (req.user.role === 'teacher') {
        const teacher = await resolveTeacherProfile(req);
        if (!teacher) {
            return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }
        const teacherClassIds = await getTeacherClassIds(teacher._id, teacher);

        if (classId && classId !== 'unassigned') {
            const canAccess = teacherClassIds.some(id => id.toString() === classId);
            if (!canAccess) {
                return res.status(403).json({ success: false, message: 'Not authorized for this class' });
            }
        } else if (classId === 'unassigned') {
            return res.status(403).json({ success: false, message: 'Not authorized for this class filter' });
        } else {
            conditions.push({ $or: [{ enrolledClasses: { $in: teacherClassIds } }, { currentClass: { $in: teacherClassIds } }] });
        }
    }

    if (conditions.length > 0) query.$and = conditions;

    const isPicker = fields === 'picker';
    const matching = Student.find(query)
        .populate('currentClass', 'name grade section')
        // _id last: students who share a name must not move between pages.
        .sort({ firstName: 1, lastName: 1, _id: 1 })
        .skip(shouldPaginate ? (parsedPage - 1) * parsedLimit : 0)
        .limit(shouldPaginate ? parsedLimit : 0);
    if (isPicker) {
        matching.select(STUDENT_PICKER_FIELDS).lean();
    } else {
        matching
            .populate('department', 'name type')
            .populate('user', 'email isActive mustChangePassword loginInvite');
    }

    const [students, total] = await Promise.all([matching, Student.countDocuments(query)]);
    const totalPages = shouldPaginate ? Math.max(1, Math.ceil(total / parsedLimit)) : 1;

    res.json({
        success: true,
        data: {
            students,
            pagination: {
                page: parsedPage,
                limit: shouldPaginate ? parsedLimit : total,
                total,
                pages: totalPages,
                totalPages
            }
        }
    });
});

/**
 * @desc    Get single student
 * @route   GET /api/students/:id
 * @access  Private
 */
export const getStudent = asyncHandler(async (req, res) => {
    const student = await Student.findById(req.params.id)
        .populate('department', 'name type')
        .populate('currentClass', 'name grade section academicYear')
        .populate('classEnrollmentHistory.class', 'name grade section academicYear')
        .populate('user', 'email isActive mustChangePassword loginInvite');

    if (!student) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    // Access Control: Teachers can only view students in their assigned classes
    if (req.user.role === 'teacher') {
        const teacher = await resolveTeacherProfile(req);
        if (!teacher) {
            return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }
        const teacherClassIds = await getTeacherClassIds(teacher._id);
        const currentClassId = student.currentClass?._id?.toString() || student.currentClass?.toString();
        const canAccess = currentClassId && teacherClassIds.some((id) => id.toString() === currentClassId);
        if (!canAccess) {
            return res.status(403).json({
                success: false,
                message: 'Not authorized to view this student'
            });
        }
    }

    // Department scope: department-scoped principal cannot see student with no department or other department
    if (req.departmentId) {
        const studentDeptId = student.department?._id || student.department;
        if (!studentDeptId || studentDeptId.toString() !== req.departmentId.toString()) {
            return res.status(403).json({
                success: false,
                message: 'Not authorized to view this student'
            });
        }
    }

    const yearSummaries = await StudentYearSummary.find({ school: req.schoolId, student: student._id })
        .sort({ academicYear: -1 })
        .lean();

    res.json({
        success: true,
        data: { student, yearSummaries }
    });
});

/**
 * @desc    Create student
 * @route   POST /api/students
 * @access  Private (Admin, Teacher)
 */
export const createStudent = asyncHandler(async (req, res) => {
    const studentData = req.body;

    // Inject school context
    studentData.school = req.schoolId;
    if (!studentData.academicYear && req.academicYear) {
        studentData.academicYear = req.academicYear;
    }
    
    // Generate student ID if not provided
    if (!studentData.studentId) {
        const count = await Student.countDocuments({ school: req.schoolId });
        const year = new Date().getFullYear().toString().slice(-2);
        studentData.studentId = `STU${year}${String(count + 1).padStart(4, '0')}`;
    }

    // Handle empty email to allow it to be sparse/unique
    if (studentData.email === '') {
        delete studentData.email;
    }

    const targetStatus = String(studentData.status || 'active').toLowerCase();
    if (targetStatus === 'active') {
        const capacity = await getStudentCapacityContext(req.schoolId);
        if (capacity.isLimited && capacity.currentStudents >= capacity.maxStudents) {
            return res.status(403).json({
                success: false,
                code: 'STUDENT_LIMIT_REACHED',
                message: buildStudentLimitReachedMessage(capacity),
                data: {
                    maxStudents: capacity.maxStudents,
                    currentStudents: capacity.currentStudents,
                    remainingSeats: 0
                }
            });
        }
    }

    try {
        const student = await Student.create(studentData);

        res.status(201).json({
            success: true,
            message: 'Student created successfully',
            data: { student }
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const validationErrors = Object.values(error.errors).map(val => val.message).join(', ');
            return res.status(400).json({
                success: false,
                message: 'Validation failed: ' + validationErrors
            });
        }
        throw error; // Let errorHandler middleware handle it
    }
});

/**
 * @desc    Update student
 * @route   PUT /api/students/:id
 * @access  Private (Admin, Teacher)
 */
export const updateStudent = asyncHandler(async (req, res) => {
    let student = await Student.findById(req.params.id)
        .populate('user', 'email');

    if (!student) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    const allowedFields = [
        'firstName', 'lastName', 'arabicName', 'externalName', 'dateOfBirth', 'email', 'gender', 'department', 'currentClass',
        'academicYear', 'enrollmentDate', 'parentInfo', 'address', 'medicalInfo',
        'previousSchool', 'studentEmail', 'reportPreferences', 'status', 'notes', 'spelling'
    ];
    const updates = {};
    allowedFields.forEach((field) => {
        if (req.body[field] !== undefined) updates[field] = req.body[field];
    });
    if (updates.email === '') updates.email = null;
    if (updates.studentEmail === '') updates.studentEmail = null;

    // Sync enrolledClasses when currentClass is changed via update
    const leavesClass = updates.currentClass !== undefined
        && String(updates.currentClass || '') !== String(student.currentClass || '');
    if (leavesClass && updates.currentClass) {
        const toClass = await findSchoolClass({ schoolId: req.schoolId, classId: updates.currentClass });
        if (!toClass) {
            return res.status(400).json({ success: false, message: 'Target class not found' });
        }
        const move = await buildClassMoveUpdate({ schoolId: req.schoolId, student, toClass });
        const { department, ...placement } = move.$set;
        Object.assign(updates, placement);
        if (updates.department === undefined) updates.department = department;
        if (move.$addToSet) updates.$addToSet = move.$addToSet;
        if (move.$push) updates.$push = move.$push;
    } else if (leavesClass) {
        const entry = buildHistoryEntry(student);
        if (entry) updates.$push = { classEnrollmentHistory: { $each: [entry], $position: 0 } };
    }

    const nextLegacyEmail = updates.email !== undefined ? updates.email : student.email;
    const nextStudentEmail = updates.studentEmail !== undefined ? updates.studentEmail : student.studentEmail;
    const nextPreferredLoginEmail = resolvePreferredStudentLoginEmail({
        studentEmail: nextStudentEmail,
        legacyEmail: nextLegacyEmail
    });

    if (student.user?._id && nextPreferredLoginEmail) {
        const currentUserEmail = normalizeEmail(student.user.email);
        if (currentUserEmail !== nextPreferredLoginEmail) {
            const conflictingUser = await User.findOne({
                email: nextPreferredLoginEmail,
                _id: { $ne: student.user._id }
            })
                .setOptions({ skipTenantFilter: true })
                .select('_id')
                .lean();

            if (conflictingUser) {
                return res.status(400).json({
                    success: false,
                    message: 'This email is already used by another account. Please use a different email.'
                });
            }
        }
    }

    student = await Student.findByIdAndUpdate(req.params.id, updates, {
        new: true,
        runValidators: true
    })
        .populate('department', 'name type')
        .populate('currentClass', 'name grade section')
        .populate('user', 'email isActive mustChangePassword loginInvite');

    if (student?.user?._id && nextPreferredLoginEmail) {
        const currentUserEmail = normalizeEmail(student.user.email);
        if (currentUserEmail !== nextPreferredLoginEmail) {
            await User.findByIdAndUpdate(
                student.user._id,
                { email: nextPreferredLoginEmail },
                { runValidators: true }
            ).setOptions({ skipTenantFilter: true });

            student.user.email = nextPreferredLoginEmail;
        }
    }

    res.json({
        success: true,
        message: 'Student updated successfully',
        data: { student }
    });
});

/**
 * @desc    Delete student
 * @route   DELETE /api/students/:id
 * @access  Private (Admin)
 */
export const deleteStudent = asyncHandler(async (req, res) => {
    const shouldPermanentlyDelete = parseBooleanParam(req.query?.permanent);
    const student = await Student.findById(req.params.id);

    if (!student) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    if (student.school?.toString() !== req.schoolId.toString()) {
        return res.status(403).json({
            success: false,
            message: 'Not authorized to delete this student'
        });
    }

    if (shouldPermanentlyDelete) {
        if (normalizeStudentStatus(student.status) !== 'inactive') {
            return res.status(400).json({
                success: false,
                message: 'Only inactive students can be permanently deleted'
            });
        }

        const withRecords = await findStudentsWithRecords({ schoolId: req.schoolId, studentIds: [student._id] });
        if (withRecords.size > 0) {
            return res.status(409).json({
                success: false,
                code: 'STUDENT_HAS_RECORDS',
                message: 'This student has school records, such as marks or attendance, so they cannot be permanently deleted. They stay inactive and their records are kept.'
            });
        }

        if (student.photoUrl && student.photoUrl.includes('storage.googleapis.com')) {
            try {
                await deleteFile(student.photoUrl);
            } catch {
                // Continue with deletion even if file cleanup fails.
            }
        }

        if (student.user) {
            const linkedUser = await User.findById(student.user)
                .setOptions({ skipTenantFilter: true })
                .select('role roles school');

            if (linkedUser) {
                const roles = Array.isArray(linkedUser.roles) && linkedUser.roles.length > 0
                    ? linkedUser.roles
                    : [linkedUser.role].filter(Boolean);
                const isStudentOnlyUser = roles.length > 0 && roles.every((role) => role === 'student');
                const sameSchool = !linkedUser.school || linkedUser.school.toString() === req.schoolId.toString();

                if (isStudentOnlyUser && sameSchool) {
                    await User.findByIdAndDelete(linkedUser._id).setOptions({ skipTenantFilter: true });
                } else {
                    await User.findByIdAndUpdate(
                        linkedUser._id,
                        { isActive: false },
                        { runValidators: false }
                    ).setOptions({ skipTenantFilter: true });
                }
            }
        }

        await student.deleteOne();

        return res.json({
            success: true,
            message: 'Inactive student permanently deleted successfully'
        });
    }

    // Soft delete - mark as inactive
    student.status = 'inactive';
    await student.save();

    res.json({
        success: true,
        message: 'Student marked inactive successfully',
        data: { student }
    });
});

/**
 * @desc    Bulk delete students (soft-deactivate or permanent)
 * @route   POST /api/students/bulk-delete
 * @access  Private (Admin)
 */
export const bulkDeleteStudents = asyncHandler(async (req, res) => {
    const { ids, classId, academicYear, permanent = false, preview = false } = req.body;

    const hasIds = Array.isArray(ids) && ids.length > 0;
    const hasClass = Boolean(classId);
    const hasYear = Boolean(academicYear);

    if (!hasIds && !hasClass && !hasYear) {
        return res.status(400).json({
            success: false,
            message: 'Provide at least one filter: ids, classId, or academicYear.'
        });
    }

    // Build tenant-scoped query
    const query = { school: req.schoolId };

    if (hasIds) {
        const mongoose = (await import('mongoose')).default;
        const validIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
        if (validIds.length === 0) {
            return res.status(400).json({ success: false, message: 'No valid student IDs provided.' });
        }
        query._id = { $in: validIds };
    } else if (hasClass) {
        query.currentClass = classId;
        if (hasYear) query.academicYear = academicYear;
    } else {
        query.academicYear = academicYear;
    }

    const BULK_LIMIT = 500;
    const total = await Student.countDocuments(query);

    if (total === 0) {
        return res.status(404).json({ success: false, message: 'No students matched the given filters.' });
    }

    if (total > BULK_LIMIT) {
        return res.status(400).json({
            success: false,
            message: `Operation would affect ${total} students, exceeding the safety limit of ${BULK_LIMIT}. Use more specific filters.`
        });
    }

    if (permanent) {
        // Only permanently remove students that are already inactive.
        // Normalize status in memory to handle legacy values with inconsistent casing/whitespace.
        const candidates = await Student.find(query).select('_id user photoUrl status');
        const inactive = candidates.filter((student) => normalizeStudentStatus(student.status) === 'inactive');
        const skipped = total - inactive.length;
        const withRecords = inactive.length > 0
            ? await findStudentsWithRecords({ schoolId: req.schoolId, studentIds: inactive.map((student) => student._id) })
            : new Map();
        const students = inactive.filter((student) => !withRecords.has(String(student._id)));
        const keptWithRecords = inactive.length - students.length;

        if (preview) {
            return res.json({
                success: true,
                data: { total, willDelete: students.length, skipped, keptWithRecords }
            });
        }

        let deleted = 0;
        let failed = 0;

        for (const student of students) {
            try {
                if (student.photoUrl && student.photoUrl.includes('storage.googleapis.com')) {
                    try { await deleteFile(student.photoUrl); } catch { /* non-fatal */ }
                }

                if (student.user) {
                    const linkedUser = await User.findById(student.user)
                        .setOptions({ skipTenantFilter: true })
                        .select('role roles school');

                    if (linkedUser) {
                        const roles = Array.isArray(linkedUser.roles) && linkedUser.roles.length > 0
                            ? linkedUser.roles : [linkedUser.role].filter(Boolean);
                        const isStudentOnly = roles.length > 0 && roles.every((r) => r === 'student');
                        const sameSchool = !linkedUser.school || linkedUser.school.toString() === req.schoolId.toString();

                        if (isStudentOnly && sameSchool) {
                            await User.findByIdAndDelete(linkedUser._id).setOptions({ skipTenantFilter: true });
                        }
                    }
                }

                await student.deleteOne();
                deleted++;
            } catch {
                failed++;
            }
        }

        const parts = [`Permanently deleted ${deleted} student(s).`];
        if (skipped > 0) parts.push(`${skipped} active student(s) were skipped — deactivate them first.`);
        if (keptWithRecords > 0) parts.push(`${keptWithRecords} student(s) have school records and were kept.`);
        if (failed > 0) parts.push(`${failed} deletion(s) failed.`);

        return res.json({
            success: true,
            message: parts.join(' '),
            data: { deleted, skipped, keptWithRecords, failed, total }
        });
    }

    // Soft delete — mark matching students as inactive
    // Graduates and leavers keep their own status.
    const deactivateQuery = { ...query, status: { $nin: ['inactive', 'graduated', 'transferred'] } };
    if (preview) {
        const willDeactivate = await Student.countDocuments(deactivateQuery);
        return res.json({ success: true, data: { total, willDeactivate, unchanged: total - willDeactivate } });
    }
    const result = await Student.updateMany(deactivateQuery, { $set: { status: 'inactive' } });

    return res.json({
        success: true,
        message: `${result.modifiedCount} student(s) marked as inactive.`,
        data: { markedInactive: result.modifiedCount, total }
    });
});

/**
 * @desc    Get students by class
 * @route   GET /api/students/class/:classId
 * @access  Private
 */
export const getStudentsByClass = asyncHandler(async (req, res) => {
    // Access Control: Teachers can only view students in their assigned classes
    if (req.user.role === 'teacher') {
        const teacher = await resolveTeacherProfile(req);
        if (!teacher) {
            return res.status(403).json({ success: false, message: 'Teacher profile not found' });
        }
        const classIds = await getTeacherClassIds(teacher._id);
        const canAccess = classIds.some(id => id.toString() === req.params.classId);
        if (!canAccess) {
            return res.status(403).json({ success: false, message: 'Not authorized for this class' });
        }
    }

    const students = await Student.find({
        $or: [{ enrolledClasses: req.params.classId }, { currentClass: req.params.classId }],
        status: 'active'
    }).sort({ firstName: 1, lastName: 1 });

    res.json({
        success: true,
        data: { students, count: students.length }
    });
});

/**
 * @desc    List class lists that still carry a class the student left; clears them when asked
 * @route   POST /api/students/cleanup-class-lists
 * @access  Private (Admin)
 */
export const cleanupClassLists = asyncHandler(async (req, res) => {
    const apply = parseBooleanParam(req.body?.apply);
    const rows = await findStaleSameGradeEnrollments({ schoolId: req.schoolId });

    let changed = 0;
    if (apply) {
        for (const row of rows) {
            const didRemove = await removeStaleSameGradeEnrollments({
                schoolId: req.schoolId,
                studentId: row.studentId,
                classIds: row.stale.map((item) => item.id)
            });
            if (didRemove) changed += 1;
        }
    }

    res.json({
        success: true,
        message: apply
            ? `${changed} student(s) had a class removed from their class list`
            : `${rows.length} student(s) carry a class they no longer belong to`,
        data: { apply, count: rows.length, changed, students: rows }
    });
});

/**
 * @desc    Bulk enroll students to a class
 * @route   POST /api/students/bulk-enroll
 * @access  Private (Admin)
 */
export const bulkEnrollStudents = asyncHandler(async (req, res) => {
    const { studentIds, classId } = req.body;

    const toClass = await findSchoolClass({ schoolId: req.schoolId, classId });
    if (!toClass) {
        return res.status(404).json({ success: false, message: 'Class not found' });
    }

    const students = await Student.find({ _id: { $in: studentIds }, school: req.schoolId })
        .select('_id currentClass academicYear department enrolledClasses')
        .lean();
    for (const student of students) {
        const update = await buildClassMoveUpdate({ schoolId: req.schoolId, student, toClass });
        await Student.updateOne({ _id: student._id, school: req.schoolId }, update, { runValidators: true });
    }

    res.json({
        success: true,
        message: `${students.length} students enrolled successfully`
    });
});

/**
 * @desc    Enroll or move student to a class (appends to enrollment history first)
 * @route   PUT /api/students/:id/enroll
 * @access  Private (Admin)
 */
export const enrollStudent = asyncHandler(async (req, res) => {
    const { classId, academicYear } = req.body;
    if (!classId || !academicYear) {
        return res.status(400).json({
            success: false,
            message: 'classId and academicYear are required'
        });
    }

    const student = await Student.findById(req.params.id);
    if (!student) {
        return res.status(404).json({ success: false, message: 'Student not found' });
    }
    if (student.school.toString() !== req.schoolId.toString()) {
        return res.status(403).json({ success: false, message: 'Student does not belong to your school' });
    }

    const newClass = await Class.findOne({ _id: classId, school: req.schoolId, academicYear });
    if (!newClass) {
        return res.status(400).json({
            success: false,
            message: 'Class not found or academic year does not match'
        });
    }

    try {
        await ensureClassCapacity({
            schoolId: req.schoolId,
            classDoc: newClass,
            excludedStudentId: student._id
        });
    } catch (error) {
        return res.status(409).json({
            success: false,
            message: error.message
        });
    }

    const updates = {
        currentClass: newClass._id,
        academicYear,
        department: newClass.department || student.department || null,
        'admissions.reEnrollmentStatus': 'enrolled',
        'admissions.lastStatusUpdatedAt': new Date(),
        'admissions.lastStatusUpdatedBy': req.user?._id || null
    };

    const historyEntry = appendClassHistoryEntry(student);
    if (historyEntry) {
        updates.$push = {
            classEnrollmentHistory: {
                $each: [historyEntry],
                $position: 0
            }
        };
    }
    const nextClasses = await enrolledClassesAfterMove({
        schoolId: req.schoolId,
        student,
        toClass: newClass._id
    });
    if (nextClasses) updates.enrolledClasses = nextClasses;
    else updates.$addToSet = { enrolledClasses: newClass._id };
    const updated = await Student.findByIdAndUpdate(
        req.params.id,
        updates,
        { new: true, runValidators: true }
    ).populate('currentClass', 'name grade section academicYear');

    res.json({
        success: true,
        message: 'Student enrolled successfully',
        data: { student: updated }
    });
});

/**
 * @desc    Student-by-student promotion queue with latest decision status
 * @route   GET /api/students/promotion/queue
 * @access  Private (Admin)
 */
export const getPromotionQueue = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search, academicYear, decisionStatus } = req.query;
    const effectiveAcademicYear = academicYear || req.academicYear;
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 200);

    if (!effectiveAcademicYear) {
        return res.status(400).json({
            success: false,
            message: 'academicYear is required'
        });
    }

    const query = {
        school: req.schoolId,
        status: 'active',
        academicYear: effectiveAcademicYear,
        currentClass: { $exists: true, $ne: null }
    };

    if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query.$or = [
            { firstName: { $regex: escapedSearch, $options: 'i' } },
            { lastName: { $regex: escapedSearch, $options: 'i' } },
            { studentId: { $regex: escapedSearch, $options: 'i' } }
        ];
    }

    const students = await Student.find(query)
        .populate('currentClass', 'name grade section academicYear')
        .sort({ firstName: 1, lastName: 1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit);

    const total = await Student.countDocuments(query);
    const studentIds = students.map((student) => student._id);

    const decisionRows = studentIds.length > 0
        ? await StudentPromotionDecision.find({
            school: req.schoolId,
            student: { $in: studentIds }
        })
            .sort({ createdAt: -1 })
            .lean()
        : [];

    const latestDecisionByStudent = new Map();
    for (const row of decisionRows) {
        const key = row.student?.toString();
        if (!key || latestDecisionByStudent.has(key)) continue;
        latestDecisionByStudent.set(key, row);
    }

    let queue = students.map((student) => {
        const latest = latestDecisionByStudent.get(student._id.toString()) || null;
        const computedStatus = latest
            ? (latest.decisionType === 'hold_review' && latest.approvalStatus === 'approved'
                ? 'hold_review'
                : latest.approvalStatus)
            : 'undecided';

        return {
            student,
            decisionStatus: computedStatus,
            latestDecision: latest
        };
    });

    if (decisionStatus) {
        queue = queue.filter((item) => item.decisionStatus === decisionStatus);
    }

    res.json({
        success: true,
        data: {
            academicYear: effectiveAcademicYear,
            queue,
            pagination: {
                page: parsedPage,
                limit: parsedLimit,
                total,
                pages: Math.max(Math.ceil(total / parsedLimit), 1)
            }
        }
    });
});

/**
 * @desc    Record and optionally apply a promotion decision for a single student
 * @route   POST /api/students/:id/promotion-decisions
 * @access  Private (Admin)
 */
export const decideStudentPromotion = asyncHandler(async (req, res) => {
    const {
        decisionType,
        reasonCode,
        note,
        conditions,
        targetClassId,
        targetAcademicYear,
        approvalStatus = 'approved',
        policySnapshot = null
    } = req.body;

    if (!PROMOTION_DECISION_TYPES.has(decisionType)) {
        return res.status(400).json({ success: false, message: 'Invalid decisionType' });
    }
    if (!PROMOTION_APPROVAL_STATUSES.has(approvalStatus)) {
        return res.status(400).json({ success: false, message: 'Invalid approvalStatus' });
    }
    if (!reasonCode || typeof reasonCode !== 'string' || !reasonCode.trim()) {
        return res.status(400).json({ success: false, message: 'reasonCode is required' });
    }

    const normalizedReasonCode = reasonCode.trim().toUpperCase();
    const reasonCodeSet = await getSchoolPromotionReasonCodeSet(req.schoolId);
    if (reasonCodeSet && !reasonCodeSet.has(normalizedReasonCode)) {
        return res.status(400).json({
            success: false,
            message: 'reasonCode is not allowed by school admissions/promotion settings'
        });
    }

    const student = await Student.findOne({ _id: req.params.id, school: req.schoolId })
        .populate('currentClass', 'grade section academicYear department capacity name');
    if (!student) {
        return res.status(404).json({ success: false, message: 'Student not found' });
    }

    if ((decisionType === 'promote' || decisionType === 'promote_with_conditions') && (!targetClassId || !targetAcademicYear)) {
        return res.status(400).json({
            success: false,
            message: 'targetClassId and targetAcademicYear are required for promotion decisions'
        });
    }

    let targetClass = null;
    let effectiveTargetYear = targetAcademicYear || null;

    if (targetClassId) {
        targetClass = await Class.findOne({ _id: targetClassId, school: req.schoolId });
        if (!targetClass) {
            return res.status(400).json({ success: false, message: 'Target class not found' });
        }

        if (effectiveTargetYear && targetClass.academicYear !== effectiveTargetYear) {
            return res.status(400).json({
                success: false,
                message: 'targetClass academicYear does not match targetAcademicYear'
            });
        }

        effectiveTargetYear = effectiveTargetYear || targetClass.academicYear;
    }

    const sourceClass = student.currentClass;
    const sourceAcademicYear = student.academicYear;

    if ((decisionType === 'promote' || decisionType === 'promote_with_conditions') && sourceClass && targetClass) {
        if (targetClass.grade < sourceClass.grade) {
            return res.status(400).json({
                success: false,
                message: 'Promoted class grade cannot be lower than current grade'
            });
        }
    }

    let updatedStudent = student;
    if (approvalStatus === 'approved' && decisionType !== 'hold_review') {
        const destinationClass = targetClass || sourceClass;
        const destinationYear = effectiveTargetYear || destinationClass?.academicYear || sourceAcademicYear;

        if (!destinationClass) {
            return res.status(400).json({
                success: false,
                message: 'Target class is required to apply this decision'
            });
        }

        const isChangingClass = !student.currentClass || destinationClass._id.toString() !== student.currentClass._id.toString();
        const isChangingYear = (destinationYear || '') !== (student.academicYear || '');

        if (isChangingClass) {
            try {
                await ensureClassCapacity({
                    schoolId: req.schoolId,
                    classDoc: destinationClass,
                    excludedStudentId: student._id
                });
            } catch (error) {
                return res.status(409).json({ success: false, message: error.message });
            }
        }

        const updates = {
            currentClass: destinationClass._id,
            academicYear: destinationYear,
            department: destinationClass.department || student.department || null,
            'admissions.reEnrollmentStatus': 'enrolled',
            'admissions.lastStatusUpdatedAt': new Date(),
            'admissions.lastStatusUpdatedBy': req.user?._id || null
        };

        if (isChangingClass || isChangingYear) {
            const historyEntry = appendClassHistoryEntry(student);
            if (historyEntry) {
                updates.$push = {
                    classEnrollmentHistory: {
                        $each: [historyEntry],
                        $position: 0
                    }
                };
            }
        }

        const nextClasses = await enrolledClassesAfterMove({
            schoolId: req.schoolId,
            student,
            toClass: destinationClass._id
        });
        if (nextClasses) updates.enrolledClasses = nextClasses;
        else updates.$addToSet = { enrolledClasses: destinationClass._id };

        const decisionNote = String(note || '').trim();
        if (decisionNote) {
            const currentNotes = String(student.notes || '').trim();
            updates.notes = currentNotes
                ? `${currentNotes}\nPromotion decision: ${decisionNote}`
                : `Promotion decision: ${decisionNote}`;
        }

        updatedStudent = await Student.findByIdAndUpdate(student._id, updates, { new: true, runValidators: true })
            .populate('currentClass', 'name grade section academicYear');
    }

    const decision = await StudentPromotionDecision.create({
        school: req.schoolId,
        student: student._id,
        sourceAcademicYear,
        targetAcademicYear: effectiveTargetYear,
        sourceClass: sourceClass?._id || null,
        targetClass: targetClass?._id || null,
        decisionType,
        reasonCode: normalizedReasonCode,
        note: String(note || '').trim(),
        conditions: String(conditions || '').trim(),
        approvalStatus,
        requestedBy: req.user?._id,
        approvedBy: approvalStatus === 'approved' ? req.user?._id : null,
        policySnapshot
    });

    res.status(201).json({
        success: true,
        message: 'Promotion decision recorded successfully',
        data: {
            decision,
            student: updatedStudent
        }
    });
});

/**
 * @desc    Update returning student re-enrollment pipeline state
 * @route   PATCH /api/students/:id/re-enrollment
 * @access  Private (Admin)
 */
export const updateStudentReEnrollmentStatus = asyncHandler(async (req, res) => {
    const { reEnrollmentStatus, seatFreezeUntil, placementRecommendation, note } = req.body;

    if (reEnrollmentStatus && !RE_ENROLLMENT_STATUSES.has(reEnrollmentStatus)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid reEnrollmentStatus'
        });
    }

    const updates = {};
    if (reEnrollmentStatus) updates['admissions.reEnrollmentStatus'] = reEnrollmentStatus;

    const parsedSeatFreezeUntil = parseDateOrNull(seatFreezeUntil);
    if (seatFreezeUntil !== undefined && parsedSeatFreezeUntil === undefined) {
        return res.status(400).json({
            success: false,
            message: 'seatFreezeUntil must be a valid date or null'
        });
    }
    if (parsedSeatFreezeUntil !== undefined) {
        updates['admissions.seatFreezeUntil'] = parsedSeatFreezeUntil;
    }

    if (placementRecommendation && typeof placementRecommendation === 'object') {
        if (placementRecommendation.grade !== undefined) {
            const gradeValue = Number(placementRecommendation.grade);
            if (!Number.isInteger(gradeValue) || gradeValue < 1 || gradeValue > 12) {
                return res.status(400).json({
                    success: false,
                    message: 'placementRecommendation.grade must be an integer between 1 and 12'
                });
            }
            updates['admissions.placementRecommendation.grade'] = gradeValue;
        }
        if (placementRecommendation.section !== undefined) {
            updates['admissions.placementRecommendation.section'] = String(placementRecommendation.section || '').trim().toUpperCase() || null;
        }
        if (placementRecommendation.note !== undefined) {
            updates['admissions.placementRecommendation.note'] = String(placementRecommendation.note || '').trim();
        }
    }

    if (Object.keys(updates).length === 0 && !note) {
        return res.status(400).json({
            success: false,
            message: 'No valid re-enrollment updates were provided'
        });
    }

    updates['admissions.lastStatusUpdatedAt'] = new Date();
    updates['admissions.lastStatusUpdatedBy'] = req.user?._id || null;

    const student = await Student.findOne({ _id: req.params.id, school: req.schoolId });
    if (!student) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    if (note && String(note).trim()) {
        const trimmed = String(note).trim();
        const existingNotes = String(student.notes || '').trim();
        updates.notes = existingNotes
            ? `${existingNotes}\nRe-enrollment update: ${trimmed}`
            : `Re-enrollment update: ${trimmed}`;
    }

    const updated = await Student.findByIdAndUpdate(student._id, updates, {
        new: true,
        runValidators: true
    }).populate('currentClass', 'name grade section academicYear');

    res.json({
        success: true,
        message: 'Re-enrollment status updated successfully',
        data: { student: updated }
    });
});

/**
 * @desc    Import students from CSV data
 * @route   POST /api/students/import
 * @access  Private (Admin)
 */
export const importStudents = asyncHandler(async (req, res) => {
    const result = await runImportPipeline({
        entityType: 'students',
        mode: 'commit',
        payload: req.body,
        context: {
            schoolId: req.schoolId,
            school: req.school,
            userId: req.user?._id,
            academicYear: req.academicYear
        }
    });

    res.status(result.statusCode).json({
        success: result.success,
        message: result.message,
        code: result.code,
        data: {
            imported: result.summary.importedRows,
            failed: result.summary.failedRows,
            total: result.summary.totalRows,
            skipped: result.summary.skippedRows,
            importRunId: result.importRunId,
            errorReportUrl: result.errorReportUrl,
            capacity: result.capacity,
            errors: result.errors.length > 0 ? result.errors : undefined
        },
        summary: result.summary,
        errors: result.errors,
        warnings: result.warnings
    });
});

/**
 * @desc    Create a login account (User) for a student
 * @route   POST /api/students/:id/create-login
 * @access  Private (Admin)
 *
 * Generates a temporary password and returns it **once** so the admin can
 * hand it to the student.  The password is bcrypt-hashed in the DB and can
 * never be retrieved again.
 */
export const createStudentLogin = asyncHandler(async (req, res) => {
    const student = await Student.findById(req.params.id);
    if (!student) {
        return res.status(404).json({ success: false, message: 'Student not found' });
    }

    if (student.user) {
        return res.status(400).json({
            success: false,
            message: 'This student already has a login account. Use reset password or send login invite instead.'
        });
    }

    const email = (req.body.email || student.email || student.studentEmail || '').trim().toLowerCase();
    if (!email) {
        return res.status(400).json({
            success: false,
            message: 'No email available. Please provide an email in the request body or add one to the student record first.'
        });
    }

    const credentials = await prepareStudentLoginCredentials({
        student,
        email,
        actorUserId: req.user?._id,
        sendEmail: false
    });

    res.status(201).json({
        success: true,
        message: 'Student login created successfully',
        data: credentials
    });
});

/**
 * @desc    Bulk create login accounts for students (no login yet).
 * @route   POST /api/students/bulk-create-login
 * @access  Private (Admin)
 *
 * Body: { studentIds: string[] } (max 100 per request).
 * Returns created credentials (email, tempPassword per student) and any errors.
 */
export const bulkCreateStudentLogin = asyncHandler(async (req, res) => {
    const { studentIds } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Provide an array of student IDs (studentIds).',
        });
    }

    if (studentIds.length > 100) {
        return res.status(400).json({
            success: false,
            message: 'Maximum 100 students per batch.',
        });
    }

    const students = await Student.find({
        _id: { $in: studentIds }
    });

    const created = [];
    const errors = [];

    for (const student of students) {
        const email = (student.email || student.studentEmail || '').trim().toLowerCase();
        const name = [student.firstName, student.lastName].filter(Boolean).join(' ') || 'Student';

        if (student.user) {
            errors.push({ studentId: student._id, name, error: 'Student already has a login account' });
            continue;
        }

        if (!email) {
            errors.push({ studentId: student._id, name, error: 'No email on file' });
            continue;
        }

        try {
            const credentials = await prepareStudentLoginCredentials({
                student,
                email,
                actorUserId: req.user?._id,
                sendEmail: false
            });

            created.push({
                studentId: credentials.studentId,
                name,
                email: credentials.email,
                tempPassword: credentials.tempPassword
            });
        } catch (err) {
            errors.push({
                studentId: student._id,
                name,
                error: err.message || 'Failed to create user',
            });
        }
    }

    const notFoundCount = studentIds.length - students.length;
    if (notFoundCount > 0) {
        errors.push({
            studentId: null,
            name: null,
            error: `${notFoundCount} student(s) were not found.`,
        });
    }

    res.status(201).json({
        success: true,
        message: `Created ${created.length} login(s).${errors.length ? ` ${errors.length} issue(s) reported.` : ''}`,
        data: {
            created,
            errors,
            total: studentIds.length,
        },
    });
});

/**
 * @desc    Reset a student's login password
 * @route   POST /api/students/:id/reset-password
 * @access  Private (Admin)
 *
 * Generates a new temporary password and returns it once.
 */
export const resetStudentPassword = asyncHandler(async (req, res) => {
    const student = await Student.findById(req.params.id).populate('user', 'email');
    if (!student) {
        return res.status(404).json({ success: false, message: 'Student not found' });
    }
    if (!student.user) {
        return res.status(400).json({
            success: false,
            message: 'This student does not have a login account yet. Create one first.'
        });
    }

    const preferredLoginEmail = resolvePreferredStudentLoginEmail({
        studentEmail: student.studentEmail,
        legacyEmail: student.email
    }) || normalizeEmail(student.user.email);

    if (!preferredLoginEmail) {
        return res.status(400).json({
            success: false,
            message: 'No email available. Add a student email before resetting the password.'
        });
    }

    const credentials = await prepareStudentLoginCredentials({
        student,
        email: preferredLoginEmail,
        actorUserId: req.user?._id,
        sendEmail: false
    });

    res.json({
        success: true,
        message: 'Password reset successfully',
        data: credentials
    });
});

/**
 * @desc    Create or rotate a student login and send invite email
 * @route   POST /api/students/:id/send-login-invite
 * @access  Private (Admin)
 */
export const sendStudentLoginInvite = asyncHandler(async (req, res) => {
    const student = await Student.findById(req.params.id).setOptions({ skipTenantFilter: true });
    if (!student || student.school?.toString() !== req.schoolId.toString()) {
        return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const email = (req.body.email || student.email || student.studentEmail || '').trim().toLowerCase();
    if (!email) {
        return res.status(400).json({
            success: false,
            message: 'No email available. Add a student email before sending an invite.'
        });
    }

    const credentials = await prepareStudentLoginCredentials({
        student,
        email,
        actorUserId: req.user?._id,
        sendEmail: true
    });

    const message = credentials.emailSent
        ? 'Student invite sent successfully'
        : 'Student credentials prepared, but email delivery failed';

    res.status(200).json({
        success: true,
        message,
        data: credentials
    });
});

/**
 * @desc    Bulk create or rotate student logins and send invite emails
 * @route   POST /api/students/bulk-send-login-invites
 * @access  Private (Admin)
 */
export const bulkSendStudentLoginInvites = asyncHandler(async (req, res) => {
    const { studentIds } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Provide an array of student IDs (studentIds).'
        });
    }

    if (studentIds.length > 100) {
        return res.status(400).json({
            success: false,
            message: 'Maximum 100 students per batch.'
        });
    }

    const students = await Student.find({
        _id: { $in: studentIds },
        school: req.schoolId
    }).setOptions({ skipTenantFilter: true });

    const created = [];
    const errors = [];

    for (const student of students) {
        const email = (student.email || student.studentEmail || '').trim().toLowerCase();
        const name = [student.firstName, student.lastName].filter(Boolean).join(' ') || 'Student';

        if (!email) {
            errors.push({ studentId: student._id, name, error: 'No email on file' });
            continue;
        }

        try {
            const credentials = await prepareStudentLoginCredentials({
                student,
                email,
                actorUserId: req.user?._id,
                sendEmail: true
            });

            created.push({
                studentId: credentials.studentId,
                name,
                email: credentials.email,
                tempPassword: credentials.tempPassword,
                emailSent: credentials.emailSent
            });

            if (!credentials.emailSent) {
                errors.push({
                    studentId: student._id,
                    name,
                    error: credentials.error || 'Credentials prepared but email delivery failed'
                });
            }
        } catch (error) {
            errors.push({
                studentId: student._id,
                name,
                error: error.message || 'Failed to prepare invite'
            });
        }
    }

    const notFoundCount = studentIds.length - students.length;
    if (notFoundCount > 0) {
        errors.push({
            studentId: null,
            name: null,
            error: `${notFoundCount} student(s) were not found.`
        });
    }

    res.status(200).json({
        success: true,
        message: `Prepared ${created.length} student invite(s).${errors.length ? ` ${errors.length} issue(s) reported.` : ''}`,
        data: {
            created,
            errors,
            total: studentIds.length
        }
    });
});

/**
 * @desc    Upload or replace student photo
 * @route   PUT /api/students/:id/photo
 * @access  Private (Admin)
 */
export const uploadStudentPhoto = asyncHandler(async (req, res) => {
    if (!req.file) {
        return res.status(400).json({
            success: false,
            message: 'Please provide a valid image file.'
        });
    }

    const student = await Student.findById(req.params.id);
    if (!student || student.school?.toString() !== req.schoolId.toString()) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    if (student.photoUrl && student.photoUrl.includes('storage.googleapis.com')) {
        await deleteFile(student.photoUrl);
    }

    const destinationPath = `schools/${req.schoolId}/students/${student._id}/photo-${Date.now()}`;
    const newPhotoUrl = await uploadFile(req.file.buffer, req.file.mimetype, destinationPath);

    student.photoUrl = newPhotoUrl;
    await student.save();

    res.json({
        success: true,
        message: 'Student photo updated successfully',
        data: { student }
    });
});

/**
 * @desc    Remove student photo
 * @route   DELETE /api/students/:id/photo
 * @access  Private (Admin)
 */
export const removeStudentPhoto = asyncHandler(async (req, res) => {
    const student = await Student.findById(req.params.id);
    if (!student || student.school?.toString() !== req.schoolId.toString()) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    if (student.photoUrl && student.photoUrl.includes('storage.googleapis.com')) {
        await deleteFile(student.photoUrl);
    }

    student.photoUrl = null;
    await student.save();

    res.json({
        success: true,
        message: 'Student photo removed successfully',
        data: { student }
    });
});

/**
 * @desc    Create/reset parent account credentials for a student and send by email
 * @route   POST /api/students/:id/send-parent-credentials
 * @access  Private (Admin)
 */
export const sendParentCredentials = asyncHandler(async (req, res) => {
    const student = await Student.findById(req.params.id).setOptions({ skipTenantFilter: true });
    if (!student || student.school?.toString() !== req.schoolId.toString()) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    const parentGroups = buildParentInviteGroups([student]);
    if (parentGroups.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'No parent/guardian emails found for this student'
        });
    }

    const sent = [];
    const errors = [];
    for (const contactGroup of parentGroups) {
        if (!EMAIL_PATTERN.test(contactGroup.email)) {
            errors.push({
                relation: contactGroup.relationLabel,
                email: contactGroup.email,
                error: 'Invalid email format'
            });
            continue;
        }

        try {
            const result = await inviteParentContactGroup({
                schoolId: student.school,
                actorUserId: req.user._id,
                contactGroup,
                fallbackLastName: student.lastName || 'Parent'
            });

            if (!result.emailSent) {
                errors.push({
                    relation: result.relation,
                    name: result.name || '',
                    email: result.email,
                    error: result.error || 'Credentials created but email delivery failed'
                });
            }

            sent.push({
                relation: result.relation,
                name: result.name,
                email: result.email,
                userId: result.userId,
                created: result.created,
                tempPassword: result.tempPassword,
                emailSent: result.emailSent,
                linkedStudents: result.linkedStudents
            });
        } catch (error) {
            errors.push({
                relation: contactGroup.relationLabel,
                name: contactGroup.name || '',
                email: contactGroup.email,
                error: error.message || 'Failed to send credentials'
            });
        }
    }

    if (sent.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Unable to send parent credentials',
            data: {
                studentId: student._id,
                studentName: `${student.firstName} ${student.lastName}`.trim(),
                sent,
                errors
            }
        });
    }

    const successfulEmailCount = sent.filter((item) => item.emailSent).length;

    res.status(200).json({
            success: true,
            message: `Credentials prepared for ${sent.length} parent contact(s). ${successfulEmailCount} email(s) delivered.${errors.length ? ` ${errors.length} issue(s) reported.` : ''}`,
            data: {
            studentId: student._id,
            studentName: `${student.firstName} ${student.lastName}`.trim(),
                sent,
                errors
            }
        });
});

/**
 * @desc    Create/reset parent account credentials for a student and send by email
 * @route   POST /api/students/:id/send-parent-login-invite
 * @access  Private (Admin)
 */
export const sendParentLoginInvite = sendParentCredentials;

/**
 * @desc    Bulk create/reset parent account credentials across selected students and send by email
 * @route   POST /api/students/bulk-send-parent-login-invites
 * @access  Private (Admin)
 */
export const bulkSendParentLoginInvites = asyncHandler(async (req, res) => {
    const { studentIds } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Provide an array of student IDs (studentIds).'
        });
    }

    if (studentIds.length > 100) {
        return res.status(400).json({
            success: false,
            message: 'Maximum 100 students per batch.'
        });
    }

    const students = await Student.find({
        _id: { $in: studentIds },
        school: req.schoolId
    }).setOptions({ skipTenantFilter: true });

    const studentNames = students.map((student) => `${student.firstName || ''} ${student.lastName || ''}`.trim());
    const parentGroups = buildParentInviteGroups(students);
    if (parentGroups.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'No parent/guardian emails found for the selected students'
        });
    }

    const sent = [];
    const errors = [];

    for (const contactGroup of parentGroups) {
        if (!EMAIL_PATTERN.test(contactGroup.email)) {
            errors.push({
                relation: contactGroup.relationLabel,
                name: contactGroup.name || '',
                email: contactGroup.email,
                error: 'Invalid email format'
            });
            continue;
        }

        try {
            const result = await inviteParentContactGroup({
                schoolId: req.schoolId,
                actorUserId: req.user._id,
                contactGroup,
                fallbackLastName: 'Parent'
            });

            sent.push({
                relation: result.relation,
                name: result.name,
                email: result.email,
                userId: result.userId,
                created: result.created,
                tempPassword: result.tempPassword,
                emailSent: result.emailSent,
                linkedStudents: result.linkedStudents
            });

            if (!result.emailSent) {
                errors.push({
                    relation: result.relation,
                    name: result.name || '',
                    email: result.email,
                    error: result.error || 'Credentials created but email delivery failed'
                });
            }
        } catch (error) {
            errors.push({
                relation: contactGroup.relationLabel,
                name: contactGroup.name || '',
                email: contactGroup.email,
                error: error.message || 'Failed to send credentials'
            });
        }
    }

    const notFoundCount = studentIds.length - students.length;
    if (notFoundCount > 0) {
        errors.push({
            relation: null,
            name: null,
            email: null,
            error: `${notFoundCount} student(s) were not found.`
        });
    }

    res.status(200).json({
        success: true,
        message: `Prepared ${sent.length} parent invite(s). ${sent.filter((item) => item.emailSent).length} email(s) delivered.${errors.length ? ` ${errors.length} issue(s) reported.` : ''}`,
        data: {
            studentNames,
            sent,
            errors
        }
    });
});

/**
 * @desc    Transfer student to another class
 * @route   PUT /api/students/:id/transfer
 * @access  Private (Admin)
 */
export const transferStudent = asyncHandler(async (req, res) => {
    const { newClassId, reason } = req.body;
    const student = await Student.findOne({ _id: req.params.id, school: req.schoolId });
    if (!student) {
        return res.status(404).json({
            success: false,
            message: 'Student not found'
        });
    }

    const targetClass = await Class.findOne({ _id: newClassId, school: req.schoolId });
    if (!targetClass) {
        return res.status(400).json({
            success: false,
            message: 'Target class not found'
        });
    }

    const currentClassId = student.currentClass?.toString();
    if (currentClassId && currentClassId === targetClass._id.toString()) {
        return res.status(400).json({
            success: false,
            message: 'Student is already assigned to this class'
        });
    }

    const nextClasses = await enrolledClassesAfterMove({
        schoolId: req.schoolId,
        student,
        toClass: targetClass._id
    });

    try {
        await ensureClassCapacity({
            schoolId: req.schoolId,
            classDoc: targetClass,
            excludedStudentId: student._id
        });
    } catch (error) {
        return res.status(409).json({
            success: false,
            message: error.message
        });
    }

    const transferNote = `Transferred on ${new Date().toLocaleDateString()}. Reason: ${reason || 'N/A'}`;
    const existingNotes = String(student.notes || '').trim();
    const historyEntry = appendClassHistoryEntry(student);

    if (nextClasses) student.enrolledClasses = nextClasses;
    student.currentClass = targetClass._id;
    student.academicYear = targetClass.academicYear || student.academicYear;
    student.department = targetClass.department || student.department || null;
    student.admissions = student.admissions || {};
    student.admissions.reEnrollmentStatus = 'enrolled';
    student.admissions.lastStatusUpdatedAt = new Date();
    student.admissions.lastStatusUpdatedBy = req.user?._id || null;
    student.notes = existingNotes ? `${existingNotes}\n${transferNote}` : transferNote;

    if (historyEntry) {
        student.classEnrollmentHistory.unshift(historyEntry);
    }

    await student.save();

    await student.populate('currentClass', 'name grade section');

    res.json({
        success: true,
        message: 'Student transferred successfully',
        data: { student }
    });
});
