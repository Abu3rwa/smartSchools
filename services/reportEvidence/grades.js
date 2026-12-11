import gradeService from '../gradeService.js';
import {
    meanGradePercentage
} from '../../client/src/pages/gradebook/GradebookPage/utils/gradeAverage.js';

const roundToTenth = (value) => (value === null ? null : Math.round(value * 10) / 10);

/**
 * Evidence collector for grades.
 * Wraps the existing gradeService.getStudentGradesByDateRange.
 *
 * Averages follow the gradebook screen's rule (mean of per-grade percentages),
 * through the shared helper. A pooled marks/max total would let one large exam
 * drag the figure far below what the teacher sees on the gradebook.
 */
export async function collect({ schoolId, studentId, startDate, endDate, subjectId, academicYear }) {
    let grades = await gradeService.getStudentGradesByDateRange(studentId, {
        startDate,
        endDate,
        schoolId,
        academicYear
    });

    if (subjectId) {
        grades = grades.filter(g => String(g.subject?._id || g.subject || '') === String(subjectId));
    }

    if (!grades || grades.length === 0) {
        return {
            source: 'grades',
            available: false,
            recordCount: 0,
            metrics: {},
            facts: [],
            trend: 'insufficient_data',
            rows: []
        };
    }

    const totalMarks = grades.reduce((sum, g) => sum + (g.marks || 0), 0);
    const totalMax = grades.reduce((sum, g) => sum + (g.maxMarks || 0), 0);
    // No measurable maximum means no average — a fabricated 0% would read as
    // "the student scored nothing" instead of "nothing was graded".
    const average = roundToTenth(meanGradePercentage(grades));

    const meanByGroup = (rows, keyOf) => {
        const groups = new Map();
        for (const row of rows) {
            const key = keyOf(row);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(row);
        }
        return [...groups.entries()].map(([key, items]) => ({
            key,
            average: roundToTenth(meanGradePercentage(items)),
            count: items.length
        }));
    };

    const bySubject = meanByGroup(grades, g => g.subject?.name || 'Unknown');
    const byType = meanByGroup(grades, g => g.gradeType || 'other');

    // gradeService returns newest-first, so the second slice is the older half.
    const half = Math.floor(grades.length / 2);
    const olderAvg = meanGradePercentage(grades.slice(half));
    const newerAvg = meanGradePercentage(grades.slice(0, half));

    let trend = 'insufficient_data';
    if (grades.length >= 4 && olderAvg !== null && newerAvg !== null) {
        const diff = newerAvg - olderAvg;
        if (diff > 5) trend = 'improving';
        else if (diff < -5) trend = 'declining';
        else trend = 'stable';
    }

    const facts = [];
    if (average !== null) {
        facts.push(`Overall average: ${average}% across ${grades.length} grade entries.`);
    }
    for (const s of bySubject) {
        if (s.average !== null) {
            facts.push(`${s.key}: ${s.average}% average (${s.count} entries).`);
        }
    }
    for (const t of byType) {
        if (t.average !== null) {
            facts.push(`${t.key}: ${t.average}% average (${t.count} entries).`);
        }
    }

    return {
        source: 'grades',
        available: true,
        recordCount: grades.length,
        metrics: {
            average,
            totalMarks,
            totalMax,
            bySubject,
            byType
        },
        facts,
        trend,
        // The AI prompt reads these rows; returning them keeps the controller
        // from running the same grade query a second time.
        rows: grades
    };
}
