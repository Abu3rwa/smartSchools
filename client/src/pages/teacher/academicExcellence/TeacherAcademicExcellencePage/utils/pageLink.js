/**
 * The page's own address: class and subject. Old links and bookmarks also name
 * a unit; the page now shows all standards, so the unit is left out and the
 * rest of the link still works. The same object comes back when nothing changes.
 */
export const pageParams = (params, { classId, subjectId }) => {
  if (params.get('classId') === classId && params.get('subjectId') === subjectId && !params.has('unitKey')) return params;
  const next = new URLSearchParams(params);
  next.set('classId', classId);
  next.set('subjectId', subjectId);
  next.delete('unitKey');
  return next;
};

/** A linked standard or student is opened once, then leaves the address. */
export const withoutTarget = (params) => {
  const next = new URLSearchParams(params);
  next.delete('standardId');
  next.delete('studentId');
  return next;
};
