import { getGradebookConfig } from '../gradebookConfigService.js';
import { findSemesterForDate, semesterByMonth, semesterNumberForPeriod } from '../../utils/schoolPeriods.js';

export const PDF_PERIODS = ['round', 'semester_1', 'semester_2', 'full_year'];

const toId = (value) => (value ? String(value._id || value) : '');
const roundKey = (record) => toId(record.cycle) || `month:${record.month}`;

/**
 * Which records, notes and goals belong to the time the teacher chose. The
 * semesters use the dates saved in the school's gradebook setup. `records`
 * come newest first; one round is the newest one of the class, or the one named.
 */
export const loadPeriod = async ({ key, records, recordId = '', schoolId, academicYear, now = new Date() }) => {
    if (key === 'round') {
        const chosen = records.find((row) => toId(row) === String(recordId)) || records[0];
        return {
            key,
            records: chosen ? records.filter((row) => roundKey(row) === roundKey(chosen)) : [],
            includes: () => true,
            hasGoal: () => true
        };
    }
    const semester = semesterNumberForPeriod(key);
    if (!semester) return { key: 'full_year', records, includes: () => true, hasGoal: () => true };

    const config = await getGradebookConfig(schoolId, academicYear);
    const semesterOf = (date) => findSemesterForDate(config?.semesters, date)?.number ?? semesterByMonth(date);
    return {
        key,
        records,
        includes: (date) => Boolean(date) && semesterOf(date) === semester,
        // A goal belongs to every semester in which someone worked on it.
        hasGoal: (goal) => semesterOf(goal.createdAt) <= semester
            && semesterOf(goal.status === 'active' ? now : goal.updatedAt || goal.createdAt) >= semester
    };
};
