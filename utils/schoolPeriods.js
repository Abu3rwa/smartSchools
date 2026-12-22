import { parseAcademicYear } from './academicYear.js';

export const PERIOD_KEYS = ['full_year', 'semester_1', 'semester_2'];

export const semesterNumberForPeriod = (period) => {
    if (period === 'semester_1') return 1;
    if (period === 'semester_2') return 2;
    return null;
};

const toDate = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};

// School dates are stored as midnight UTC, so the last day has to be stretched
// to its end or work handed in that day falls outside the period.
export const endOfUtcDay = (value) => {
    const date = toDate(value);
    if (!date) return null;
    date.setUTCHours(23, 59, 59, 999);
    return date;
};

export const semesterByMonth = (date) => (new Date(date).getMonth() + 1 >= 8 ? 1 : 2);

const containsDate = (range, date) => {
    const start = toDate(range?.startDate);
    const end = endOfUtcDay(range?.endDate);
    return Boolean(start && end && date >= start && date <= end);
};

/** The configured semester that covers a date, or null when none does. */
export const findSemesterForDate = (semesters, value) => {
    const date = toDate(value);
    if (!date) return null;
    return (semesters || []).find((semester) => containsDate(semester, date)) || null;
};

export const findExamPeriodForDate = (semesters, value) => {
    const date = toDate(value);
    if (!date) return null;
    for (const semester of semesters || []) {
        const match = (semester.examPeriods || []).find((period) => containsDate(period, date));
        if (match) return match;
    }
    return null;
};

export const semesterDateRange = (semesters, number) => {
    const semester = (semesters || []).find((entry) => Number(entry?.number) === Number(number));
    const startDate = toDate(semester?.startDate);
    const endDate = endOfUtcDay(semester?.endDate);
    return startDate && endDate ? { startDate, endDate } : null;
};

/**
 * Returns an error message for the first problem, or '' when the semesters can
 * be saved for that academic year.
 */
export const describeSemesterProblem = (semesters, academicYear) => {
    if (!Array.isArray(semesters)) return '';
    const seen = new Set();
    const year = parseAcademicYear(academicYear);
    const ranges = [];

    for (const semester of semesters) {
        const number = Number(semester?.number);
        if (!semester?.number || !semester?.label || !semester?.startDate || !semester?.endDate) {
            return `Semester ${semester?.number || '?'}: number, label, startDate, and endDate are required`;
        }
        if (seen.has(number)) return `Semester ${number} is listed twice`;
        seen.add(number);

        const startDate = toDate(semester.startDate);
        const endDate = toDate(semester.endDate);
        if (!startDate || !endDate) return `Semester ${number}: enter valid dates`;
        if (startDate >= endDate) return `Semester ${number}: startDate must be before endDate`;
        if (year && (startDate.getUTCFullYear() < year.startYear || endDate.getUTCFullYear() > year.endYear)) {
            return `Semester ${number}: the dates are outside ${year.normalized}`;
        }
        ranges.push({ number, startDate, endDate: endOfUtcDay(endDate) });
    }

    ranges.sort((a, b) => a.number - b.number);
    for (let index = 1; index < ranges.length; index += 1) {
        if (ranges[index].startDate <= ranges[index - 1].endDate) {
            return `Semester ${ranges[index].number} must start after semester ${ranges[index - 1].number} ends`;
        }
    }
    return '';
};
