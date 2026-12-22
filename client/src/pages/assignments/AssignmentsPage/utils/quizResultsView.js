export const sortStudents = (students, mode) => {
  const rows = [...students];
  const byName = (left, right) => String(left.fullName || "").localeCompare(
    String(right.fullName || ""),
    undefined,
    { sensitivity: "base" },
  );
  const byScore = (left, right) => {
    const leftScore = left.score;
    const rightScore = right.score;
    if (leftScore == null && rightScore == null) return byName(left, right);
    if (leftScore == null) return 1;
    if (rightScore == null) return -1;
    if (leftScore === rightScore) return byName(left, right);
    return mode === "score_high" ? rightScore - leftScore : leftScore - rightScore;
  };
  return rows.sort(mode === "name" ? byName : byScore);
};

export const filterStudents = (students, filter) => {
  if (filter === "needs_review") {
    return students.filter((student) => student.status === "needs_review");
  }
  if (filter === "not_started") {
    return students.filter((student) => student.status === "not_started");
  }
  return [...students];
};

export const resultTone = (result) => (
  ["correct", "partial", "wrong", "pending", "unanswered"].includes(result)
    ? result
    : "unanswered"
);

const averagePercent = (students) => {
  const scored = students.filter((student) => (
    student.score != null && Number(student.maxScore) > 0
  ));
  if (!scored.length) return null;
  return Math.round(scored.reduce(
    (sum, student) => sum + (Number(student.score) / Number(student.maxScore)) * 100,
    0,
  ) / scored.length);
};

export const overviewStats = (students = []) => ({
  submitted: students.filter((student) => ["submitted", "released", "needs_review"].includes(student.status)).length,
  notStarted: students.filter((student) => student.status === "not_started").length,
  needsReview: students.filter((student) => student.status === "needs_review").length,
  average: averagePercent(students),
});
