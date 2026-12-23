export const STUDENT_PAGE_SIZE = 20;
export const STUDENT_SEARCH_DELAY_MS = 250;

export const studentListParams = ({ term = '', classId = '', page = 1 } = {}) => {
  const params = { fields: 'picker', limit: STUDENT_PAGE_SIZE, page };
  const search = String(term || '').trim();
  if (search) params.search = search;
  if (classId) params.classId = classId;
  return params;
};

// A student added or removed between two pages can appear in both.
export const appendStudents = (current, next) => {
  const known = new Set(current.map((student) => String(student._id)));
  return [...current, ...next.filter((student) => !known.has(String(student._id)))];
};

export const hasMoreStudents = ({ page, pages } = {}) => Number(page) < Number(pages);
