// The one grade-average rule: each grade contributes its own percentage, and
// the average is the mean of those percentages. The gradebook screen and the
// report evidence collectors both call this module, so a report can never show
// a pooled mark-total figure the teacher does not recognise.
export const gradePercentage = (row) => {
    const marks = Number(row?.marks);
    const maxMarks = Number(row?.maxMarks);
    if (!Number.isFinite(marks) || !Number.isFinite(maxMarks) || maxMarks <= 0) {
        return null;
    }
    return (marks / maxMarks) * 100;
};

export const meanOfPercentages = (values = []) => {
    const usable = values.filter((value) => Number.isFinite(value));
    if (usable.length === 0) return null;
    return usable.reduce((sum, value) => sum + value, 0) / usable.length;
};

export const meanGradePercentage = (rows = []) =>
    meanOfPercentages(rows.map(gradePercentage));
