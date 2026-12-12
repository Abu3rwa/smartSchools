import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import AcademicExcellenceVisit from '../../models/AcademicExcellenceVisit.js';

const toId = (value) => (value ? String(value) : '');

/**
 * One row per teacher × class × subject × year × unit. Opening the workspace
 * returns the previous visit and then moves the marker to now, so a later visit
 * can compare against exactly this moment.
 */
export const createLastSeenService = ({
    model = AcademicExcellenceVisit,
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    now = () => new Date()
} = {}) => ({
    recordVisit: async ({ req, classId, subjectId, academicYear = '', unitKey = '' }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        const filter = {
            school: req.schoolId,
            user: toId(req.user?._id || req.user?.id),
            class: toId(classId),
            subject: toId(subjectId),
            academicYear: String(academicYear || ''),
            unitKey: String(unitKey || '')
        };

        const previous = await model.findOne(filter).select('lastSeenAt').lean();
        const at = now();
        await model.updateOne(filter, { $set: { lastSeenAt: at } }, { upsert: true });

        return {
            previousAt: previous?.lastSeenAt || null,
            at
        };
    }
});

export const lastSeenService = createLastSeenService();

export default lastSeenService;
