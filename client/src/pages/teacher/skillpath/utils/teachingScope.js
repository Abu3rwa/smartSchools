// Which class and subject the page is on: from the address first, then the
// last ones this teacher used, then the first on the list.

const KEY = "skillpath:last";

export const readLast = () => {
  try {
    return JSON.parse(window.localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};

export const rememberLast = (scope) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(scope));
  } catch {
    // A full or blocked store only means the page opens on the first class.
  }
};

export const pickScope = (classes, wanted = {}, last = {}) => {
  const classDoc = [wanted.classId, last.classId].map((id) => classes.find((row) => row._id === id)).find(Boolean) || classes[0];
  if (!classDoc) return null;
  const subject = [wanted.subjectId, last.subjectId]
    .map((id) => classDoc.subjects.find((row) => row._id === id)).find(Boolean) || classDoc.subjects[0];
  return subject ? { classId: classDoc._id, subjectId: subject._id } : null;
};

export const classLabel = (row) => {
  const name = row?.name || row?.className || "";
  const section = String(row?.section || "").toLowerCase();
  // "Grade 5-R" and "5R" already say the section; "Grade 5" does not say "A".
  const said = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((part) => part.replace(/^\d+(?=\p{L})/u, "") === section);
  return section && !said ? `${name} ${row.section}` : name;
};
