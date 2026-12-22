import { getGradebookConfig, resolveCurrentSemester } from '../../gradebookConfigService.js';
import { PERIOD_KEYS, findSemesterForDate, semesterByMonth, semesterNumberForPeriod } from '../../../utils/schoolPeriods.js';
import { resolveSchoolAcademicYear } from '../../../utils/academicYear.js';

const FULL_YEAR = 'full_year';

/** The period the viewer picked, or the school's default when they picked none. */
const periodKeyFor = async ({ schoolId, academicYear, school, schoolAcademicYear, requested, standardsPeriod }) => {
    if (PERIOD_KEYS.includes(requested)) return requested;
    const isCurrentYear = academicYear === (schoolAcademicYear || resolveSchoolAcademicYear(school));
    if (standardsPeriod !== 'semester' || !isCurrentYear) return FULL_YEAR;
    return `semester_${await resolveCurrentSemester(schoolId, school)}`;
};

/**
 * Which part of the year standards results cover. `includes` is null for the
 * full year; otherwise it says whether a day falls in the chosen semester, by
 * the dates in that year's gradebook setup.
 */
export const resolveResultsPeriod = async (options) => {
    const key = await periodKeyFor(options);
    const semester = semesterNumberForPeriod(key);
    if (!semester) return { key: FULL_YEAR, includes: null };

    const config = await getGradebookConfig(options.schoolId, options.academicYear);
    const semesterOf = (date) => findSemesterForDate(config?.semesters, date)?.number ?? semesterByMonth(date);
    return { key, includes: (date) => Boolean(date) && semesterOf(date) === semester };
};
