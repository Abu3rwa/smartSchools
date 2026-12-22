import Attendance from '../../models/Attendance.js';
import Class from '../../models/Class.js';
import Grade from '../../models/Grade.js';
import GradeAuditLog from '../../models/GradeAuditLog.js';
import School from '../../models/School.js';
import Standard from '../../models/Standard.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import Student from '../../models/Student.js';
import StudentYearSummary from '../../models/StudentYearSummary.js';
import Subject from '../../models/Subject.js';
import { findMovedOnStudents } from '../../helpers/classRoster.js';
import { isValidAcademicYear, resolveAcademicYearDateRange, resolveSchoolAcademicYear } from '../../utils/academicYear.js';

const SAVE_BATCH = 500;
const ATTENDANCE_KEYS = {
    present: 'present',
    absent: 'absent',
    tardy: 'tardy',
    tardy_excused: 'excused',
    absent_excused: 'excused'
};

const toId = (value) => (value ? String(value._id ?? value) : '');
const fail = (statusCode, message, code) => Object.assign(new Error(message), { statusCode, code });
const round = (value, places) => (Number.isFinite(value) ? Number(value.toFixed(places)) : null);
const nameMap = async (model, ids, fields) => new Map(
    (await model.find({ _id: { $in: ids } }).select(fields).lean()).map((row) => [toId(row), row])
);

const loadSchool = async (schoolId) => {
    const school = await School.findById(schoolId).select('settings');
    if (!school) throw fail(404, 'School not found');
    return school;
};
const closedEntry = (school, academicYear) => (school.settings?.closedAcademicYears || [])
    .find((row) => row.academicYear === academicYear);

const requireClosed = (school, academicYear) => {
    const entry = closedEntry(school, academicYear);
    if (!entry) throw fail(409, `${academicYear} is not closed yet`, 'YEAR_NOT_CLOSED');
    return entry;
};

const loadMarks = (match) => Grade.aggregate([
    { $match: match },
    {
        $group: {
            _id: {
                student: '$student',
                subject: '$subject',
                semester: '$semester',
                month: '$month',
                category: { $ifNull: ['$category', '$gradeType'] }
            },
            count: { $sum: 1 },
            marks: { $sum: '$marks' },
            maxMarks: { $sum: '$maxMarks' }
        }
    }
]).allowDiskUse(true);

const loadStandards = (match) => StandardsGradebookEntry.aggregate([
    { $match: match },
    {
        $group: {
            _id: { student: '$student', standard: '$standard', subject: '$subject', semester: '$semester' },
            count: { $sum: 1 },
            // Unfinished work carries a 0 that was never earned, so only released results are averaged.
            percent: {
                $avg: {
                    $cond: [
                        { $and: [{ $eq: ['$status', 'released'] }, { $ne: ['$isManualEntry', true] }] },
                        '$percentage',
                        null
                    ]
                }
            },
            score: {
                $avg: { $cond: [{ $eq: ['$status', 'released'] }, { $ifNull: ['$effectiveScore', '$manualScore'] }, null] }
            }
        }
    }
]).allowDiskUse(true);

const loadAttendance = ({ schoolId, classIds }) => Attendance.aggregate([
    { $match: { school: schoolId, class: { $in: classIds } } },
    { $unwind: '$studentAttendance' },
    { $group: { _id: { student: '$studentAttendance.student', status: '$studentAttendance.status' }, count: { $sum: 1 } } }
]).allowDiskUse(true);

/** The class each student finished the year in, whether or not they have moved on. */
const loadPlacements = async ({ schoolId, classes }) => {
    const classIds = classes.map((row) => row._id);
    const placements = await findMovedOnStudents({ schoolId, classIds });
    const stillThere = await Student.find({ school: schoolId, currentClass: { $in: classIds } })
        .select('currentClass').lean();
    for (const student of stillThere) {
        if (!placements.has(toId(student))) placements.set(toId(student), toId(student.currentClass));
    }
    return placements;
};

/** Saves one small summary per student: monthly totals for each subject and kind of work. */
export const buildYearSummaries = async ({ schoolId, academicYear, builtAt = new Date() }) => {
    const yearMatch = { school: schoolId, academicYear };
    const classes = await Class.find(yearMatch).select('name grade section academicYear').lean();
    const [marks, standards, attendance, placements] = await Promise.all([
        loadMarks(yearMatch),
        loadStandards(yearMatch),
        loadAttendance({ schoolId, classIds: classes.map((row) => row._id) }),
        loadPlacements({ schoolId, classes })
    ]);
    const [subjects, standardDocs] = await Promise.all([
        nameMap(Subject, [...new Set(marks.map((row) => toId(row._id.subject)))], 'name'),
        nameMap(Standard, [...new Set(standards.map((row) => toId(row._id.standard)))], 'code name')
    ]);
    const classById = new Map(classes.map((row) => [toId(row), row]));

    const summaries = new Map();
    const summaryFor = (studentId) => {
        const id = toId(studentId);
        if (!summaries.has(id)) {
            const placed = classById.get(placements.get(id));
            summaries.set(id, {
                school: schoolId,
                student: id,
                academicYear,
                class: placed?._id || null,
                className: placed?.name || '',
                grade: placed?.grade ?? null,
                section: placed?.section || '',
                marks: [],
                standards: [],
                attendance: { present: 0, absent: 0, tardy: 0, excused: 0 },
                totals: { count: 0, marks: 0, maxMarks: 0, standardsCount: 0 },
                builtAt
            });
        }
        return summaries.get(id);
    };

    for (const studentId of placements.keys()) summaryFor(studentId);
    for (const { _id: key, count, marks: earned, maxMarks } of marks) {
        const summary = summaryFor(key.student);
        summary.marks.push({
            subject: key.subject,
            subjectName: subjects.get(toId(key.subject))?.name || '',
            semester: key.semester ?? null,
            month: key.month,
            category: key.category || 'other',
            count,
            marks: earned,
            maxMarks
        });
        summary.totals.count += count;
        summary.totals.marks += earned;
        summary.totals.maxMarks += maxMarks;
    }
    for (const { _id: key, count, percent, score } of standards) {
        const summary = summaryFor(key.student);
        const standard = standardDocs.get(toId(key.standard));
        summary.standards.push({
            standard: key.standard,
            code: standard?.code || '',
            name: standard?.name || '',
            subject: key.subject,
            semester: key.semester ?? null,
            count,
            percent: percent === null ? null : round(percent, 1),
            score: score === null ? null : round(score, 2)
        });
        summary.totals.standardsCount += count;
    }
    for (const { _id: key, count } of attendance) {
        const field = ATTENDANCE_KEYS[key.status];
        if (field) summaryFor(key.student).attendance[field] += count;
    }

    const rows = [...summaries.values()];
    for (let start = 0; start < rows.length; start += SAVE_BATCH) {
        await StudentYearSummary.bulkWrite(rows.slice(start, start + SAVE_BATCH).map((row) => ({
            updateOne: {
                filter: { school: schoolId, student: row.student, academicYear },
                update: { $set: row },
                upsert: true
            }
        })));
    }
    await StudentYearSummary.deleteMany({ school: schoolId, academicYear, builtAt: { $ne: builtAt } });
    return rows.length;
};

const sumTotals = async (model, match, fields) => {
    const [row] = await model.aggregate([{ $match: match }, { $group: { _id: null, ...fields } }]);
    return row || {};
};

/** Compares the saved summaries with the marks they were made from. */
export const compareSummaries = async ({ schoolId, academicYear }) => {
    const match = { school: schoolId, academicYear };
    const [live, marksCount, standardsCount, saved, summaryCount] = await Promise.all([
        sumTotals(Grade, match, { count: { $sum: 1 }, marks: { $sum: '$marks' }, maxMarks: { $sum: '$maxMarks' } }),
        // Counted apart from the totals, so marks the totals missed can never look like a match.
        Grade.countDocuments(match),
        StandardsGradebookEntry.countDocuments(match),
        sumTotals(StudentYearSummary, match, {
            count: { $sum: '$totals.count' },
            marks: { $sum: '$totals.marks' },
            maxMarks: { $sum: '$totals.maxMarks' },
            standardsCount: { $sum: '$totals.standardsCount' }
        }),
        StudentYearSummary.countDocuments(match)
    ]);
    const details = { marksCount, standardsCount };
    const same = (left = 0, right = 0) => Math.abs(left - right) < 0.01;
    const matches = summaryCount > 0
        && same(marksCount, live.count)
        && same(marksCount, saved.count)
        && same(live.marks, saved.marks)
        && same(live.maxMarks, saved.maxMarks)
        && same(standardsCount, saved.standardsCount);
    return { summaryCount, details, matches };
};

const yearOverview = async ({ schoolId, academicYear, entry, isCurrent }) => {
    const [comparison, studentsStillThere] = await Promise.all([
        compareSummaries({ schoolId, academicYear }),
        Student.countDocuments({ school: schoolId, academicYear, status: 'active' })
    ]);
    return {
        academicYear,
        isCurrent,
        closedAt: entry?.closedAt || null,
        clearedAt: entry?.clearedAt || null,
        clearingUnfinished: Boolean(entry?.clearingStartedAt && !entry.clearedAt),
        studentsStillThere,
        ...comparison
    };
};

export const listYears = async ({ schoolId }) => {
    const school = await loadSchool(schoolId);
    const current = resolveSchoolAcademicYear(school);
    const years = (await Class.distinct('academicYear', { school: schoolId }))
        .filter((year) => isValidAcademicYear(year) && year <= current)
        .sort()
        .reverse();
    return Promise.all(years.map((academicYear) => yearOverview({
        schoolId,
        academicYear,
        entry: closedEntry(school, academicYear),
        isCurrent: academicYear === current
    })));
};

const overviewOf = async ({ schoolId, academicYear }) => {
    const school = await loadSchool(schoolId);
    return yearOverview({
        schoolId,
        academicYear,
        entry: closedEntry(school, academicYear),
        isCurrent: academicYear === resolveSchoolAcademicYear(school)
    });
};

/** Locks a past year, then saves its summaries. Closing again refreshes them. */
export const closeYear = async ({ schoolId, academicYear, userId }) => {
    const school = await loadSchool(schoolId);
    if (!isValidAcademicYear(academicYear)) throw fail(400, 'Academic year must be in YYYY-YYYY format');
    if (academicYear >= resolveSchoolAcademicYear(school)) {
        throw fail(409, `${academicYear} has not finished. Switch the school to the new year first.`, 'YEAR_NOT_PAST');
    }
    const entry = closedEntry(school, academicYear);
    if (entry?.clearingStartedAt) {
        throw fail(409, `The detailed marks of ${academicYear} were cleared, so its summaries can't be made again.`, 'YEAR_CLEARED');
    }
    if (!entry) {
        const range = resolveAcademicYearDateRange(academicYear, school);
        const endDate = new Date(range.endDate);
        endDate.setUTCHours(23, 59, 59, 999);
        await School.updateOne(
            { _id: schoolId, 'settings.closedAcademicYears.academicYear': { $ne: academicYear } },
            {
                $push: {
                    'settings.closedAcademicYears': {
                        academicYear,
                        startDate: range.startDate,
                        endDate,
                        closedAt: new Date(),
                        closedBy: userId
                    }
                }
            }
        );
    }
    await buildYearSummaries({ schoolId, academicYear });
    return overviewOf({ schoolId, academicYear });
};

export const reopenYear = async ({ schoolId, academicYear, userId, reason }) => {
    const why = String(reason || '').trim();
    if (!why) throw fail(400, 'Say why the year is being reopened');
    const entry = requireClosed(await loadSchool(schoolId), academicYear);
    if (entry.clearingStartedAt) {
        throw fail(409, `The detailed marks of ${academicYear} were cleared, so it stays closed.`, 'YEAR_CLEARED');
    }
    await School.updateOne({ _id: schoolId }, {
        $pull: { 'settings.closedAcademicYears': { academicYear } },
        $push: {
            'settings.reopenedAcademicYears': {
                academicYear,
                reason: why.slice(0, 500),
                reopenedAt: new Date(),
                reopenedBy: userId
            }
        }
    });
    return overviewOf({ schoolId, academicYear });
};

/**
 * Permanently deletes a closed year's individual marks and standards results,
 * only after its summaries are proved to hold the same totals.
 */
export const clearYearDetails = async ({ schoolId, academicYear, confirmYear }) => {
    const entry = requireClosed(await loadSchool(schoolId), academicYear);
    if (entry.clearedAt) throw fail(409, `The detailed marks of ${academicYear} are already cleared.`, 'YEAR_CLEARED');
    if (String(confirmYear || '').trim() !== academicYear) {
        throw fail(400, `Type ${academicYear} to confirm`, 'CONFIRM_YEAR_REQUIRED');
    }
    const setEntry = (fields) => School.updateOne(
        { _id: schoolId, 'settings.closedAcademicYears.academicYear': academicYear },
        { $set: Object.fromEntries(Object.entries(fields).map(([key, value]) => [`settings.closedAcademicYears.$.${key}`, value])) }
    );

    // Once started, some details are gone and totals can no longer match, so a retry just finishes.
    if (!entry.clearingStartedAt) {
        const { matches } = await compareSummaries({ schoolId, academicYear });
        if (!matches) {
            throw fail(409, `The summaries of ${academicYear} don't match its marks. Refresh the summaries and try again.`, 'SUMMARY_MISMATCH');
        }
        await setEntry({ clearingStartedAt: new Date() });
    }

    const match = { school: schoolId, academicYear };
    const classIds = await Class.find(match).distinct('_id');
    const history = await GradeAuditLog.deleteMany({ school: schoolId, class: { $in: classIds } });
    const standards = await StandardsGradebookEntry.deleteMany(match).setOptions({ allowClosedYear: true });
    const marks = await Grade.deleteMany(match).setOptions({ allowClosedYear: true });
    await setEntry({ clearedAt: new Date() });

    return {
        ...(await overviewOf({ schoolId, academicYear })),
        cleared: {
            marks: marks.deletedCount,
            standards: standards.deletedCount,
            markHistory: history.deletedCount
        }
    };
};
