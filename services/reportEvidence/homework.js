import Assignment from '../../models/Assignment.js';
import Grade from '../../models/Grade.js';
import GoogleFormSubmission from '../../models/GoogleFormSubmission.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import WritingProject from '../../models/WritingProject.js';
import { meanGradePercentage } from '../../client/src/pages/gradebook/GradebookPage/utils/gradeAverage.js';
import { endOfDay, endOfDayInTimeZone } from './dateRange.js';

// A writing project is submitted from `submitted` onward; drafting and
// revising are still in progress.
const WRITING_SUBMITTED_STAGES = new Set([
    'submitted',
    'feedback_ready',
    'feedback_published',
    'revising',
    'compared',
    'ready_for_notebook',
    'awaiting_notebook_check',
    'completed'
]);

const toId = (value) => (value ? String(value) : '');

const inAudience = (assignment, { classId, subjectId, studentId }) => {
    if (classId && assignment.class && toId(assignment.class) !== String(classId)) return false;
    if (subjectId && assignment.subject && toId(assignment.subject) !== String(subjectId)) return false;
    if (assignment.scope === 'selected_students') {
        return (assignment.studentIds || []).some((id) => toId(id) === String(studentId));
    }
    return true;
};

const isExcused = (assignment, studentId) =>
    (assignment.excusedStudentIds || []).some((id) => toId(id) === String(studentId));

/**
 * Evidence collector for homework.
 * Reads live `Assignment` rows and the places their work is actually recorded:
 * Grade rows, Google Form submissions, in-app quiz entries and writing projects.
 */
export async function collect({ schoolId, studentId, startDate, endDate, classId, subjectId, timeZone }) {
    const assignmentQuery = {
        school: schoolId,
        status: { $in: ['published', 'closed'] }
    };

    if (classId) assignmentQuery.class = classId;
    if (subjectId) assignmentQuery.subject = subjectId;

    const dateFilter = {};
    if (startDate) dateFilter.$gte = new Date(startDate);
    if (endDate) dateFilter.$lte = timeZone ? endOfDayInTimeZone(endDate, timeZone) : endOfDay(endDate);
    if (Object.keys(dateFilter).length > 0) assignmentQuery.dueDate = dateFilter;

    const assignments = await Assignment.find(assignmentQuery)
        .select('_id title dueDate maxMarks scope studentIds excusedStudentIds class subject metadata')
        .sort({ dueDate: 1 })
        .lean();

    const audienceAssignments = assignments.filter((assignment) =>
        inAudience(assignment, { classId, subjectId, studentId })
    );

    if (audienceAssignments.length === 0) {
        return {
            source: 'homework',
            available: false,
            recordCount: 0,
            metrics: {},
            facts: [],
            trend: 'insufficient_data'
        };
    }

    const assignmentIds = audienceAssignments.map((assignment) => assignment._id);
    const quizIdByAssignment = new Map(
        audienceAssignments
            .map((assignment) => [toId(assignment._id), toId(assignment.metadata?.inAppQuiz?.standardAssignmentId)])
            .filter(([, quizId]) => quizId)
    );
    const quizIds = [...new Set(quizIdByAssignment.values())];

    const [grades, formSubmissions, quizEntries, writingProjects] = await Promise.all([
        Grade.find({
            school: schoolId,
            student: studentId,
            assignment: { $in: assignmentIds }
        })
            .select('assignment marks maxMarks')
            .lean(),
        GoogleFormSubmission.find({
            school: schoolId,
            student: studentId,
            assignment: { $in: assignmentIds }
        })
            .select('assignment status')
            .lean(),
        quizIds.length > 0
            ? StandardsGradebookEntry.find({
                school: schoolId,
                student: studentId,
                assignment: { $in: quizIds },
                status: { $in: ['submitted', 'released'] }
            })
                .select('assignment status')
                .lean()
            : [],
        WritingProject.find({
            school: schoolId,
            student: studentId,
            assignment: { $in: assignmentIds }
        })
            .select('assignment stage')
            .lean()
    ]);

    const gradeByAssignment = new Map(
        grades.map((grade) => [toId(grade.assignment), grade])
    );
    const formByAssignment = new Map(
        formSubmissions.map((submission) => [toId(submission.assignment), submission])
    );
    const quizAssignmentByQuizId = new Map(
        [...quizIdByAssignment.entries()].map(([assignmentId, quizId]) => [quizId, assignmentId])
    );
    const quizDoneAssignmentIds = new Set(
        quizEntries
            .map((entry) => quizAssignmentByQuizId.get(toId(entry.assignment)))
            .filter(Boolean)
    );
    const writingByAssignment = new Map(
        writingProjects.map((project) => [toId(project.assignment), project])
    );

    // One verdict per assignment, most authoritative evidence first: a graded
    // row, then a form submission, then an in-app quiz, then writing work.
    const outcomeOf = (assignment) => {
        const id = toId(assignment._id);
        const grade = gradeByAssignment.get(id);
        if (grade) return { kind: 'graded', grade };

        const form = formByAssignment.get(id);
        if (form) return { kind: form.status === 'late' ? 'late' : 'submitted' };

        if (quizDoneAssignmentIds.has(id)) return { kind: 'submitted' };

        const project = writingByAssignment.get(id);
        if (project && WRITING_SUBMITTED_STAGES.has(project.stage)) return { kind: 'submitted' };

        return { kind: 'not_submitted' };
    };

    const now = new Date();
    let submitted = 0;
    let late = 0;
    let graded = 0;
    let notSubmitted = 0;
    let excused = 0;
    let overdueCount = 0;
    let upcomingCount = 0;
    let dueSoFar = 0;
    const gradeRows = [];

    for (const assignment of audienceAssignments) {
        if (isExcused(assignment, studentId)) {
            excused += 1;
            continue;
        }

        const isDue = assignment.dueDate ? new Date(assignment.dueDate) <= now : true;
        if (isDue) dueSoFar += 1;

        const outcome = outcomeOf(assignment);
        switch (outcome.kind) {
            case 'graded':
                graded += 1;
                gradeRows.push(outcome.grade);
                break;
            case 'late':
                late += 1;
                break;
            case 'submitted':
                submitted += 1;
                break;
            default:
                notSubmitted += 1;
                if (isDue) overdueCount += 1;
                else upcomingCount += 1;
                break;
        }
    }

    // Completion is measured against work that was actually due — future
    // assignments are upcoming, not incomplete.
    const doneCount = submitted + late + graded;
    const completionRate = dueSoFar > 0
        ? Math.round((doneCount / dueSoFar) * 100)
        : null;

    const averagePercent = meanGradePercentage(gradeRows);
    const averageScore = averagePercent === null ? null : Math.round(averagePercent);

    const facts = [];
    facts.push(`Live assignments: ${audienceAssignments.length} total${excused > 0 ? ` — ${excused} excused` : ''}.`);
    facts.push(`Submitted: ${submitted}. Late: ${late}. Graded: ${graded}. Not submitted: ${notSubmitted}.`);
    if (completionRate !== null) {
        facts.push(`Completion rate on work due so far: ${completionRate}%.`);
    }
    if (upcomingCount > 0) {
        facts.push(`Upcoming (not yet due): ${upcomingCount}.`);
    }
    if (averageScore !== null) {
        facts.push(`Average score on graded work: ${averageScore}%.`);
    }
    if (overdueCount > 0) {
        facts.push(`Overdue assignments: ${overdueCount}.`);
    }

    // Trend compares the older and newer halves by due date, never by the
    // arbitrary order the database returned.
    let trend = 'insufficient_data';
    const countable = audienceAssignments.filter((assignment) => !isExcused(assignment, studentId));
    if (countable.length >= 4) {
        const ordered = [...countable].sort(
            (a, b) => new Date(a.dueDate || 0) - new Date(b.dueDate || 0)
        );
        const half = Math.floor(ordered.length / 2);
        const older = ordered.slice(0, half);
        const newer = ordered.slice(half);

        const doneIn = (rows) => rows.filter((assignment) => outcomeOf(assignment).kind !== 'not_submitted').length;

        const olderRate = Math.round((doneIn(older) / older.length) * 100);
        const newerRate = Math.round((doneIn(newer) / newer.length) * 100);
        const diff = newerRate - olderRate;
        trend = 'stable';
        if (diff > 10) trend = 'improving';
        else if (diff < -10) trend = 'declining';
    }

    return {
        source: 'homework',
        available: true,
        recordCount: audienceAssignments.length,
        metrics: {
            totalAssignments: audienceAssignments.length,
            submitted,
            late,
            graded,
            notSubmitted,
            excused,
            completionRate,
            averageScore,
            overdue: overdueCount,
            upcoming: upcomingCount
        },
        facts,
        trend
    };
}
