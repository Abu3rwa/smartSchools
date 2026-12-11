import {
    startOfWeek,
    endOfWeek,
    startOfMonth,
    endOfMonth,
    startOfYear,
    endOfYear
} from 'date-fns';

const REPORT_TYPES = ['weekly', 'monthly', 'quarterly', 'yearly', 'custom'];

const parseDate = (value, label) => {
    if (value === undefined || value === null || value === '') {
        throw new Error(`Custom date range requires a valid ${label}.`);
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw new Error(`Custom date range has an invalid ${label}.`);
    }
    return date;
};

const startOfDay = (date) => {
    const copy = new Date(date.getTime());
    copy.setHours(0, 0, 0, 0);
    return copy;
};

const endOfDay = (date) => {
    const copy = new Date(date.getTime());
    copy.setHours(23, 59, 59, 999);
    return copy;
};

/**
 * Validated report period boundaries. Dates are inclusive local days: the end
 * date covers the whole day (23:59:59.999). "yearly" is a calendar year — the
 * label says so instead of implying configured academic-year boundaries.
 */
export function calculateReportDateRange(reportType, customRange, { now = new Date() } = {}) {
    const type = REPORT_TYPES.includes(reportType) ? reportType : 'monthly';
    let startDate;
    let endDate;
    let period;

    switch (type) {
        case 'weekly':
            startDate = startOfWeek(now);
            endDate = endOfWeek(now);
            period = `Week of ${startDate.toLocaleDateString()}`;
            break;
        case 'quarterly': {
            const quarter = Math.floor(now.getMonth() / 3);
            startDate = new Date(now.getFullYear(), quarter * 3, 1);
            endDate = endOfMonth(new Date(now.getFullYear(), quarter * 3 + 2, 1));
            period = `Q${quarter + 1} ${now.getFullYear()}`;
            break;
        }
        case 'yearly':
            startDate = startOfYear(now);
            endDate = endOfYear(now);
            period = `Calendar Year ${now.getFullYear()}`;
            break;
        case 'custom': {
            const start = parseDate(customRange?.startDate, 'start date');
            const end = parseDate(customRange?.endDate, 'end date');
            if (startOfDay(start) > startOfDay(end)) {
                throw new Error('Custom date range is out of order: the start date must be on or before the end date.');
            }
            startDate = startOfDay(start);
            endDate = endOfDay(end);
            period = `${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()}`;
            break;
        }
        default:
            startDate = startOfMonth(now);
            endDate = endOfMonth(now);
            period = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }

    return { startDate, endDate, period, reportType: type };
}

/**
 * The school's own calendar decides these periods. A term is one configured
 * semester; an academic year spans every configured semester.
 */
export function calculateAcademicPeriodRange({ academicYear, term, semesters = [] } = {}) {
    if (!academicYear) {
        throw new Error('An academic year is required for a school-calendar period.');
    }
    if (!Array.isArray(semesters) || semesters.length === 0) {
        throw new Error(`No gradebook calendar is configured for ${academicYear}.`);
    }

    if (term !== undefined && term !== null && term !== '') {
        const termNumber = Number(term);
        const semester = semesters.find((s) => Number(s.number) === termNumber);
        if (!Number.isInteger(termNumber) || termNumber < 1 || termNumber > 2) {
            throw new Error('Term must be 1 or 2.');
        }
        if (!semester) {
            throw new Error(`${academicYear} has no configured term ${termNumber}.`);
        }
        return {
            startDate: startOfDay(new Date(semester.startDate)),
            endDate: endOfDay(new Date(semester.endDate)),
            period: `${semester.label || `Term ${termNumber}`} — ${academicYear}`,
            reportType: 'custom',
            academicYear,
            term: termNumber
        };
    }

    const starts = semesters.map((s) => new Date(s.startDate).getTime()).filter(Number.isFinite);
    const ends = semesters.map((s) => new Date(s.endDate).getTime()).filter(Number.isFinite);
    if (starts.length === 0 || ends.length === 0) {
        throw new Error(`No gradebook calendar is configured for ${academicYear}.`);
    }

    return {
        startDate: startOfDay(new Date(Math.min(...starts))),
        endDate: endOfDay(new Date(Math.max(...ends))),
        period: `Academic Year ${academicYear}`,
        reportType: 'yearly',
        academicYear,
        term: null
    };
}

export { REPORT_TYPES };