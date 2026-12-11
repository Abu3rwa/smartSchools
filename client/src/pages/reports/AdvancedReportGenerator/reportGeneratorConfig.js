// Mirrors `server/config/reportGeneratorConfig.js`. Keep the keys, defaults,
// section→source map and word limits in step; the server parity test fails
// when they drift.

export const REPORT_SOURCES = [
  { key: 'grades', label: 'Academic Grades', labelAr: 'الدرجات الأكاديمية', defaultEnabled: true },
  { key: 'spelling', label: 'Spelling Practice', labelAr: 'تدريب الإملاء', defaultEnabled: true },
  { key: 'liveLessons', label: 'Live Sessions', labelAr: 'الجلسات المباشرة', defaultEnabled: false },
  { key: 'classwork', label: 'Lesson Checks', labelAr: 'التحقق أثناء الدرس', defaultEnabled: true },
  { key: 'standards', label: 'Standards Mastery', labelAr: 'إتقان المعايير', defaultEnabled: false },
  { key: 'attendance', label: 'Attendance', labelAr: 'الحضور', defaultEnabled: true },
  { key: 'homework', label: 'Homework', labelAr: 'الواجبات المنزلية', defaultEnabled: true },
  { key: 'behavior', label: 'Behavior', labelAr: 'السلوك', defaultEnabled: false }
];

export const REPORT_SECTIONS = [
  { key: 'overview', label: 'Overview', labelAr: 'نظرة عامة', defaultMaxWords: 150, sources: null },
  { key: 'academic', label: 'Academic Progress', labelAr: 'التقدم الأكاديمي', defaultMaxWords: 200, sources: ['grades', 'standards'] },
  { key: 'spelling', label: 'Spelling', labelAr: 'الإملاء', defaultMaxWords: 150, sources: ['spelling'] },
  { key: 'participation', label: 'Participation', labelAr: 'المشاركة', defaultMaxWords: 150, sources: ['liveLessons', 'attendance', 'classwork'] },
  { key: 'homework', label: 'Homework', labelAr: 'الواجبات المنزلية', defaultMaxWords: 150, sources: ['homework'] },
  { key: 'behavior', label: 'Behavior', labelAr: 'السلوك', defaultMaxWords: 150, sources: ['behavior'] },
  { key: 'nextSteps', label: 'Next Steps', labelAr: 'الخطوات التالية', defaultMaxWords: 200, sources: null }
];

export const SECTION_MAX_WORDS = { min: 50, max: 500 };
