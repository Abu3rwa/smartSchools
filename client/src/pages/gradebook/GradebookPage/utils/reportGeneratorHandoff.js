// The Gradebook's AI action hands the student and the month it was looking at
// to the Advanced Report Generator, where the report is drafted and approved.
export const buildReportGeneratorUrl = ({ studentId, selectedMonth, academicYear }) => {
  const params = new URLSearchParams();
  if (studentId) params.set('student', studentId);
  if (Number.isInteger(selectedMonth) && selectedMonth >= 1 && selectedMonth <= 12) {
    params.set('month', String(selectedMonth));
  }
  if (academicYear) params.set('academicYear', String(academicYear));
  const query = params.toString();
  return `/portal/reports/generator${query ? `?${query}` : ''}`;
};
