const SCHOOL_YEAR_START = 8;
const schoolMonthOrder = (month) => (month + 12 - SCHOOL_YEAR_START) % 12;
const percentOf = ({ marks, maxMarks }) => (maxMarks > 0 ? Math.round((marks / maxMarks) * 100) : null);
const add = (total, row) => ({
  count: total.count + row.count,
  marks: total.marks + row.marks,
  maxMarks: total.maxMarks + row.maxMarks
});
const EMPTY = { count: 0, marks: 0, maxMarks: 0 };
const withPercent = (total) => ({ ...total, percent: percentOf(total) });

/**
 * Turns one saved year into a table per subject: a row for each month, a column
 * for each kind of work, and totals both ways.
 */
export const buildSubjectTables = (marks = []) => {
  const subjects = new Map();
  for (const row of marks) {
    const key = String(row.subject);
    if (!subjects.has(key)) subjects.set(key, { id: key, name: row.subjectName, rows: [] });
    subjects.get(key).rows.push(row);
  }
  return [...subjects.values()]
    .sort((left, right) => left.name.localeCompare(right.name))
    .map(({ id, name, rows }) => {
      const categories = [...new Set(rows.map((row) => row.category))].sort();
      const months = [...new Set(rows.map((row) => row.month))]
        .sort((left, right) => schoolMonthOrder(left) - schoolMonthOrder(right));
      const totalOf = (matches) => {
        const found = rows.filter(matches);
        return found.length > 0 ? withPercent(found.reduce(add, EMPTY)) : null;
      };
      return {
        id,
        name,
        categories,
        months: months.map((month) => ({
          month,
          cells: categories.map((category) => totalOf((row) => row.month === month && row.category === category)),
          total: totalOf((row) => row.month === month)
        })),
        totals: categories.map((category) => totalOf((row) => row.category === category)),
        total: totalOf(() => true)
      };
    });
};
