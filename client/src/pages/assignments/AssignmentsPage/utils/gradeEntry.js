const isBlank = (value) =>
  value === "" || value === null || value === undefined;

/** The maximum a row is saved with: its own saved one, else the assignment's. */
export const getRowMaxMarks = (row, assignment) =>
  Number(row?.maxMarks || assignment?.maxMarks || 10);

/** "blank", "valid" or the reason the mark can't be saved. */
export const getMarkState = (row, maxMarks) => {
  // A number field reports text it can't read ("8-") as an empty value.
  if (row?.marksUnreadable) return "notNumber";
  if (isBlank(row?.marks)) return "blank";
  const marks = Number(row.marks);
  if (!Number.isFinite(marks)) return "notNumber";
  if (marks < 0) return "negative";
  if (marks > maxMarks) return "aboveMax";
  return "valid";
};

export const isMarkError = (state) => state !== "blank" && state !== "valid";

export const summarizeGradeEntry = (students, rows, assignment) => {
  const summary = { total: 0, graded: 0, ungradedIds: [], invalidIds: [] };
  for (const student of students) {
    const row = rows[student.id];
    if (row?.excused === true) continue;
    summary.total += 1;
    const state = getMarkState(row, getRowMaxMarks(row, assignment));
    if (state === "valid") summary.graded += 1;
    else summary.ungradedIds.push(student.id);
    if (isMarkError(state)) summary.invalidIds.push(student.id);
  }
  return summary;
};

const isSameMark = (a, b) =>
  isBlank(a) || isBlank(b) ? isBlank(a) && isBlank(b) : Number(a) === Number(b);

/** Students whose mark or remark differs from what was loaded. */
export const getChangedStudentIds = (rows, savedRows) =>
  Object.keys(rows).filter((id) => {
    const row = rows[id];
    if (row.excused === true) return false;
    const saved = savedRows?.[id];
    return (
      row.marksUnreadable === true ||
      !isSameMark(row.marks, saved?.marks) ||
      String(row.remarks || "").trim() !== String(saved?.remarks || "").trim()
    );
  });
