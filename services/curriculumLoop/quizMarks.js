// Which Grade field holds the quiz, for each kind of evidence.
const GRADE_FIELDS = {
    google_form: 'assignment',
    in_app_quiz: 'standardAssignment',
    standards_test: 'standardAssignment',
    standards_practice: 'standardAssignment',
    gradebook_assessment: 'assessmentGroupId'
};

const FIELDS = [...new Set(Object.values(GRADE_FIELDS))];

const toId = (value) => (value ? String(value) : '');

const marksKey = ({ classId, subjectId, field, sourceId }) => [classId, subjectId, field, sourceId].map(toId).join(':');

const round = (value) => Math.round(value * 10) / 10;

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

const summarizeRows = (rows) => {
    const maxMarks = new Set(rows.map((row) => row.maxMarks));
    const sameTotal = maxMarks.size === 1;
    return {
        studentCount: new Set(rows.map((row) => toId(row.student))).size,
        averagePercent: round(average(rows.map((row) => (row.marks / row.maxMarks) * 100))),
        averageMarks: sameTotal ? round(average(rows.map((row) => row.marks))) : null,
        maxMarks: sameTotal ? rows[0].maxMarks : null
    };
};

/**
 * The same numbers for readings that count for the report level. The gradebook
 * holds no marks for a reading, so they are added up from the evidence rows:
 * the marked questions that have a standard. Returns null for any other work.
 */
export const readingMarks = (rows) => {
    const byReading = new Map();
    for (const row of rows) {
        if (row.sourceType !== 'reading_lesson' || !(row.possible > 0)) continue;
        const readingId = toId(row.sourceId);
        const studentId = toId(row.studentId);
        if (!byReading.has(readingId)) byReading.set(readingId, new Map());
        const students = byReading.get(readingId);
        const total = students.get(studentId) || { student: studentId, marks: 0, maxMarks: 0 };
        total.marks += row.earned;
        total.maxMarks += row.possible;
        students.set(studentId, total);
    }
    return ({ sourceType, sourceId }) => {
        const students = sourceType === 'reading_lesson' ? byReading.get(toId(sourceId)) : null;
        return students ? summarizeRows([...students.values()]) : null;
    };
};

/**
 * Average marks of the given quizzes, in one query for every class. Returns a
 * lookup that answers null for a quiz the gradebook has no marks for.
 */
export const loadQuizMarks = async ({ Grade, schoolId, academicYear, quizzes }) => {
    const idsByField = new Map();
    const classIds = new Set();
    for (const { classId, sourceType, sourceId } of quizzes) {
        const field = GRADE_FIELDS[sourceType];
        if (!field || !sourceId) continue;
        if (!idsByField.has(field)) idsByField.set(field, new Set());
        idsByField.get(field).add(toId(sourceId));
        classIds.add(toId(classId));
    }
    if (idsByField.size === 0) return () => null;

    const rows = await Grade.find({
        school: schoolId,
        academicYear,
        class: { $in: [...classIds] },
        $or: [...idsByField].map(([field, ids]) => ({ [field]: { $in: [...ids] } }))
    }).select('class subject student assignment standardAssignment assessmentGroupId marks maxMarks').lean();

    const rowsByQuiz = new Map();
    for (const row of rows) {
        if (!Number.isFinite(row.marks) || !(row.maxMarks > 0)) continue;
        for (const field of FIELDS) {
            if (!row[field]) continue;
            const key = marksKey({ classId: row.class, subjectId: row.subject, field, sourceId: row[field] });
            if (!rowsByQuiz.has(key)) rowsByQuiz.set(key, []);
            rowsByQuiz.get(key).push(row);
        }
    }

    return ({ classId, subjectId, sourceType, sourceId }) => {
        const found = rowsByQuiz.get(marksKey({ classId, subjectId, field: GRADE_FIELDS[sourceType], sourceId }));
        return found ? summarizeRows(found) : null;
    };
};
