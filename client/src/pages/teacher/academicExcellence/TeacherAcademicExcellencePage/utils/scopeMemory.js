const STORAGE_PREFIX = 'academicExcellence.scope.v1';

const EMPTY = Object.freeze({ classId: '', subjects: Object.freeze({}) });

// No user id means no key: a choice is never shared between accounts.
const keyFor = (userId) => (userId ? `${STORAGE_PREFIX}.${userId}` : '');

/** The class and the per-class subjects this user last picked. */
export const readScopeMemory = (userId) => {
  const key = keyFor(userId);
  if (!key) return EMPTY;
  try {
    const value = JSON.parse(window.localStorage.getItem(key));
    return {
      classId: typeof value?.classId === 'string' ? value.classId : '',
      subjects: value?.subjects && typeof value.subjects === 'object' ? value.subjects : {}
    };
  } catch {
    return EMPTY;
  }
};

export const saveScopeMemory = (userId, classId, subjectId) => {
  const key = keyFor(userId);
  if (!key || !classId) return;
  const { subjects } = readScopeMemory(userId);
  try {
    window.localStorage.setItem(key, JSON.stringify({
      classId,
      subjects: subjectId ? { ...subjects, [classId]: subjectId } : subjects
    }));
  } catch {
    // A full or disabled storage must not break the page.
  }
};

const teaches = (pairs, classId, subjectId) => (
  pairs.some((pair) => pair.classId === classId && (!subjectId || pair.subjectId === subjectId))
);

/** The first of the candidates this class still has, else its first subject. */
export const subjectForClass = (pairs, classId, ...candidates) => (
  candidates.find((subjectId) => subjectId && teaches(pairs, classId, subjectId))
    || pairs.find((pair) => pair.classId === classId)?.subjectId
    || ''
);

/**
 * The class and subject on screen: the URL or the teacher's pick, then the
 * saved choice, then the first. A class or subject that is no longer assigned
 * (or belongs to another year) is not in `pairs`, so it is skipped.
 */
export const resolveScope = ({ pairs = [], pickedClassId = '', pickedSubjectId = '', memory = EMPTY }) => {
  const classId = [pickedClassId, memory.classId].find((id) => id && teaches(pairs, id))
    || pairs[0]?.classId
    || '';
  return {
    classId,
    subjectId: subjectForClass(pairs, classId, pickedSubjectId, memory.subjects[classId])
  };
};
