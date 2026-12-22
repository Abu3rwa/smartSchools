const lastWeekOfGrade = (grade) => (grade === 'KG' ? 40 : 36);

export const getRosterRow = ({ student, level = { grade: '' }, session = null }) => {
    const isScheduled = session?.status === 'scheduled';
    const gradeMismatch = Boolean(session?.curriculumGrade && level.grade && session.curriculumGrade !== level.grade);
    const liveDetails = session && !gradeMismatch ? session : null;

    const selectedGrade = level.grade || student.spelling?.currentGrade;
    const gradeProgress = student.spelling?.progressByGrade?.find((entry) => entry.grade === selectedGrade);
    const legacyWeek = student.spelling?.currentGrade === selectedGrade
        && !student.spelling?.progressByGrade?.length
        && student.spelling.currentWeek <= lastWeekOfGrade(selectedGrade)
        ? student.spelling.currentWeek
        : null;
    const week = session?.curriculumGrade === selectedGrade && session?.curriculumWeek
        ? session.curriculumWeek
        : (level.week || gradeProgress?.week || legacyWeek || null);

    return {
        student,
        level,
        session,
        isScheduled,
        gradeMismatch,
        week,
        wordNumber: liveDetails && !isScheduled
            ? liveDetails.nextSequence || (liveDetails.attempts?.length || 0) + 1
            : null,
        currentWord: liveDetails?.currentWord || null,
        isRetest: Boolean(liveDetails?.currentWordIsRetest),
        mistakes: liveDetails && !isScheduled ? liveDetails.mistakeCount || 0 : null
    };
};

/** The week a student is expected to resume at when moved to `grade`; the server's answer is final. */
export const resumeWeekForGrade = (student, grade, progressByGrade) => (
    (progressByGrade ?? student.spelling?.progressByGrade)?.find((entry) => entry.grade === grade)?.week || 1
);

const studentName = (row) => `${row.student.firstName} ${row.student.lastName}`;

/** Rows without a mistake count stay last in both directions. */
export const sortRosterRows = (rows, sort, locale) => {
    if (!sort?.key) return rows;
    const factor = sort.direction === 'desc' ? -1 : 1;
    const byName = (a, b) => studentName(a).localeCompare(studentName(b), locale, { sensitivity: 'base' });

    return [...rows].sort((a, b) => {
        if (sort.key === 'name') return factor * byName(a, b);
        if (a.mistakes === null || b.mistakes === null) {
            return (a.mistakes === null) - (b.mistakes === null) || byName(a, b);
        }
        return factor * (a.mistakes - b.mistakes) || byName(a, b);
    });
};
