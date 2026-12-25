/**
 * When this browser last changed something on the server. A list kept in
 * memory is only shown again when nothing was saved after it was loaded.
 */
let lastChangeAt = 0;

// These save nothing that a student's lists show.
const IGNORED = ['/auth/', '/behavior/', '/notifications'];

export const noteDataChange = ({ method = 'get', url = '' } = {}) => {
  if (['get', 'head'].includes(String(method).toLowerCase())) return;
  if (IGNORED.some((part) => String(url).includes(part))) return;
  lastChangeAt = Date.now();
};

export const changedSince = (time) => lastChangeAt >= time;
