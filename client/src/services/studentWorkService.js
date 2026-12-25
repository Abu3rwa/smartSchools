import api from '../config/api';
import { changedSince } from '../utils/dataChanges.js';
import { createKeptLoader, fetchAllWork } from '../utils/studentWorkLoader.js';
import { readSkills } from '../utils/studentSkills.js';
import { mapPracticeRows, plpTaskRows, readingRows, skillPathRows } from '../utils/studentExtraWork.js';

const scope = () => localStorage.getItem('token') || '';
const read = async (url, params) => (await api.get(url, { params })).data?.data;

/** The student's whole work list, shared by the dashboard, My work and results. */
export const studentWork = createKeptLoader({
  fetch: (academicYear) => fetchAllWork((params) => read('/assignments/my-paginated', params), academicYear),
  scope,
  changedSince,
});

const EXTRA_WORK = {
  map: async () => mapPracticeRows(await read('/map-test-prep/practice/me/home')),
  skillpath: async () => skillPathRows(await read('/language-games/student/home')),
  reading: async () => readingRows(await read('/reading/assignments')),
  plp: async () => plpTaskRows(await read('/plp/students/me/tasks')),
};

/** Work that lives in its own part of the portal. Asked for only when it is opened. */
export const extraWork = createKeptLoader({ fetch: (kind) => EXTRA_WORK[kind](), scope, changedSince });

/** Report levels by skill. The key is a subject id, or '' for the first subject. */
export const studentSkills = createKeptLoader({
  fetch: (subjectId) => readSkills(() => read('/practice/my-skills', subjectId ? { subjectId } : undefined)),
  scope,
  changedSince,
});
