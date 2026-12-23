const monthOf = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.getMonth() + 1 : null;
};

const inScope = (item, { classId, subjectId }) =>
  (!classId || item.classId === String(classId)) &&
  (!subjectId || item.subjectId === String(subjectId));

/** Sent support work for the class and subject chosen on the page. */
export const supportWorkInScope = (items = [], scope = {}) =>
  items.filter((item) => inScope(item, scope));

/** The same month and search rules as the assignments list. */
export const filterSupportWork = (items = [], { month, search } = {}) => {
  const words = String(search || "").trim().toLowerCase();
  return items.filter(
    (item) =>
      (!month || monthOf(item.dueDate || item.sentAt) === Number(month)) &&
      (!words ||
        [item.title, item.className, item.subjectName].some((text) =>
          String(text || "").toLowerCase().includes(words),
        )),
  );
};
