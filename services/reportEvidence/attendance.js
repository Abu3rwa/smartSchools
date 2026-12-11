import Attendance, {
    ATTENDANCE_PRESENT_STATUSES,
    ATTENDANCE_ABSENT_STATUSES,
    ATTENDANCE_LATE_STATUSES,
    ATTENDANCE_EXCUSED_ABSENCE_STATUSES
} from '../../models/Attendance.js';
import { endOfDay, endOfDayInTimeZone } from './dateRange.js';
import {
    DEFAULT_SCHOOL_TIMEZONE,
    getDatePartsInTimeZone,
    resolveTimeZone,
    ymdKey
} from '../../utils/schoolTimezone.js';

const dayKeyOf = (date, timeZone) => {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return null;
    return ymdKey(getDatePartsInTimeZone(parsed, timeZone));
};

// One student can have a record per period on the same date. The day is counted
// once, and the worst status of that day describes it: absent, then late, then
// present. An excused absence is only the day's status when nothing else was
// recorded — it leaves the rate denominator rather than reading as attendance.
const dayStatusOf = (statuses) => {
    if (statuses.some((status) => ATTENDANCE_ABSENT_STATUSES.includes(status))) return 'absent';
    if (statuses.some((status) => ATTENDANCE_LATE_STATUSES.includes(status))) return 'late';
    if (statuses.some((status) => ATTENDANCE_PRESENT_STATUSES.includes(status))) return 'present';
    if (statuses.some((status) => ATTENDANCE_EXCUSED_ABSENCE_STATUSES.includes(status))) return 'excused_absence';
    return null;
};

const attendedRate = (days) => {
    const countable = days.filter((day) => day.status !== 'excused_absence');
    if (countable.length === 0) return null;
    const attended = countable.filter((day) => day.status === 'present' || day.status === 'late').length;
    return Math.round((attended / countable.length) * 100);
};

/**
 * Evidence collector for attendance.
 * Queries the Attendance model's studentAttendance subdocuments.
 */
export async function collect({ schoolId, studentId, startDate, endDate, classId, timeZone }) {
    const zone = resolveTimeZone(timeZone || DEFAULT_SCHOOL_TIMEZONE);
    const query = {
        school: schoolId,
        'studentAttendance.student': studentId
    };

    if (classId) query.class = classId;

    const dateFilter = {};
    if (startDate) dateFilter.$gte = new Date(startDate);
    if (endDate) dateFilter.$lte = timeZone ? endOfDayInTimeZone(endDate, zone) : endOfDay(endDate);
    if (Object.keys(dateFilter).length > 0) query.date = dateFilter;

    const records = await Attendance.find(query).sort({ date: 1 }).lean();

    if (records.length === 0) {
        return {
            source: 'attendance',
            available: false,
            recordCount: 0,
            metrics: {},
            facts: [],
            trend: 'insufficient_data'
        };
    }

    const statusesByDay = new Map();
    for (const record of records) {
        const entry = record.studentAttendance.find(
            sa => String(sa.student) === String(studentId)
        );
        if (!entry) continue;

        const dayKey = dayKeyOf(record.date, zone);
        if (!dayKey) continue;
        if (!statusesByDay.has(dayKey)) statusesByDay.set(dayKey, []);
        statusesByDay.get(dayKey).push(entry.status);
    }

    const days = [...statusesByDay.entries()]
        .map(([key, statuses]) => ({ key, status: dayStatusOf(statuses) }))
        .filter((day) => day.status !== null);

    const present = days.filter((day) => day.status === 'present').length;
    const late = days.filter((day) => day.status === 'late').length;
    const absent = days.filter((day) => day.status === 'absent').length;
    const excused = days.filter((day) => day.status === 'excused_absence').length;
    const total = days.length;

    const attendanceRate = attendedRate(days) ?? 0;

    const half = Math.floor(days.length / 2);
    const firstRate = attendedRate(days.slice(0, half));
    const secondRate = attendedRate(days.slice(half));

    let trend = 'insufficient_data';
    if (days.length >= 6 && firstRate !== null && secondRate !== null) {
        const diff = secondRate - firstRate;
        if (diff > 5) trend = 'improving';
        else if (diff < -5) trend = 'declining';
        else trend = 'stable';
    }

    const facts = [];
    facts.push(`Attendance days: ${total}. Present: ${present}. Late: ${late}. Absent: ${absent}. Excused absence: ${excused}.`);
    facts.push(
        `Attendance rate: ${attendanceRate}%` +
        (excused > 0 ? ' (excused absences are not counted).' : '.')
    );

    return {
        source: 'attendance',
        available: true,
        recordCount: total,
        metrics: {
            totalDays: total,
            present,
            absent,
            tardy: late,
            excused,
            attendanceRate
        },
        facts,
        trend
    };
}
