import Attendance from '../../../models/Attendance.js';
import SupportCase from '../../../models/SupportCase.js';

const ABSENCE_PREFIX = 'absent';

/**
 * Student context for planning a reteach: absences in the unit's date range and
 * whether an active support case exists. Only counts/booleans leave this module.
 */
export const createStudentContextFlags = ({
    models = { Attendance, SupportCase }
} = {}) => {
    const getFlags = async ({
        schoolId,
        classId,
        academicYear,
        studentIds = [],
        dateRange = {}
    } = {}) => {
        const ids = studentIds.map((id) => String(id || '')).filter(Boolean);
        const flags = new Map(ids.map((id) => [id, { absences: 0, hasSupportCase: false }]));
        if (ids.length === 0) return flags;

        const hasRange = Boolean(dateRange?.startDate && dateRange?.endDate);

        const [attendanceRows, supportCases] = await Promise.all([
            hasRange
                ? models.Attendance.find({
                    school: schoolId,
                    class: classId,
                    date: { $gte: dateRange.startDate, $lte: dateRange.endDate },
                    'studentAttendance.student': { $in: ids }
                })
                    .select('studentAttendance')
                    .lean()
                : Promise.resolve([]),
            models.SupportCase.find({
                school: schoolId,
                student: { $in: ids },
                academicYear,
                status: 'active'
            })
                .select('student')
                .lean()
        ]);

        for (const row of attendanceRows) {
            for (const record of Array.isArray(row.studentAttendance) ? row.studentAttendance : []) {
                const studentId = String(record?.student || '');
                if (!flags.has(studentId)) continue;
                if (String(record.status || '').startsWith(ABSENCE_PREFIX)) {
                    flags.get(studentId).absences += 1;
                }
            }
        }

        for (const supportCase of supportCases) {
            const studentId = String(supportCase?.student || '');
            if (flags.has(studentId)) flags.get(studentId).hasSupportCase = true;
        }

        return flags;
    };

    return { getFlags };
};

export const studentContextFlags = createStudentContextFlags();

export default studentContextFlags;
