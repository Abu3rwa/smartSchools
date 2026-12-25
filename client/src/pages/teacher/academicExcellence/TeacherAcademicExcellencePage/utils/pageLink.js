import { PERIODS } from '../../../../../components/common/periods.js';

// What a link may add for the first view only: old links a unit, the dashboard
// the period and view its numbers came from.
const ONCE = ['unitKey', 'period', 'view'];

/** The view a link asks for. Anything unknown leaves the page's own default. */
export const linkedView = (params) => ({
  period: PERIODS.includes(params.get('period')) ? params.get('period') : '',
  mode: params.get('view') === 'reported' ? 'reported' : 'current'
});

/**
 * The page's own address: class and subject. Old links and bookmarks also name
 * a unit; the page now shows all standards, so the unit is left out and the
 * rest of the link still works. The same object comes back when nothing changes.
 */
export const pageParams = (params, { classId, subjectId }) => {
  if (
    params.get('classId') === classId && params.get('subjectId') === subjectId
    && !ONCE.some((key) => params.has(key))
  ) return params;
  const next = new URLSearchParams(params);
  next.set('classId', classId);
  next.set('subjectId', subjectId);
  ONCE.forEach((key) => next.delete(key));
  return next;
};

/** A linked standard or student is opened once, then leaves the address. */
export const withoutTarget = (params) => {
  const next = new URLSearchParams(params);
  next.delete('standardId');
  next.delete('studentId');
  return next;
};
