import api from '../config/api';
import { downloadBlob, filenameFromContentDisposition } from '../utils/downloadBlob';

// Thin transport for the Student growth page. Goals, tasks, traits and the
// behaviour log keep the endpoints they already have.
const base = '/student-growth';
const data = (response) => response.data.data;
const post = (url, payload) => api.post(url, payload).then(data);
const put = (url, payload) => api.put(url, payload).then(data);
const get = (url, params, signal) => api.get(url, { params, signal }).then(data);
const remove = (url) => api.delete(url);

/** Saves a file the server makes. A refusal comes back as a blob, so its words are read first. */
const saveFile = async (url, params, name) => {
    try {
        const response = await api.get(url, { params, responseType: 'blob' });
        downloadBlob(response.data, filenameFromContentDisposition(response.headers?.['content-disposition'], name));
    } catch (error) {
        const blob = error.response?.data;
        if (typeof blob?.text === 'function') {
            error.response.data = await blob.text().then(JSON.parse).catch(() => ({}));
        }
        throw error;
    }
};

/** Every record of a class in a round; the server gives them by the page. */
const allRecords = async (params, signal) => {
    const rows = [];
    for (let page = 1, pages = 1; page <= pages; page += 1) {
        const response = await api.get('/plp/records', { params: { ...params, page, limit: 100 }, signal });
        rows.push(...response.data.data);
        pages = response.data.pagination?.pages || 1;
    }
    return rows;
};

export const studentGrowthApi = {
    scope: (params, signal) => get(`${base}/scope`, params, signal),
    write: (classId, signal) => api.get(`${base}/write`, { params: { classId }, signal }).then(data),
    saveNote: (payload) => api.post(`${base}/notes`, payload).then(data),
    followUp: (classId, signal) => api.get(`${base}/follow-up`, { params: classId ? { classId } : {}, signal }).then(data),
    students: (classId, signal) => api.get(`${base}/students`, { params: { classId }, signal }).then(data),
    student: (studentId, signal) => api.get(`${base}/students/${studentId}`, { signal }).then(data),
    goalLevels: (studentId, classId, signal) =>
        api.get(`${base}/students/${studentId}/goal-levels`, { params: { classId }, signal }).then(data),
    suggestedGoals: (classId, subjectId, signal) =>
        api.get(`${base}/suggested-goals`, { params: { classId, subjectId }, signal }).then(data),
    giveGoal: (payload) => api.post(`${base}/goals`, payload).then(data),
    awards: (params, signal) => api.get(`${base}/awards`, { params, signal }).then(data),
    saveAward: (payload) => api.post(`${base}/awards`, payload).then(data),
    savePlaces: (places) => api.put(`${base}/places`, { places }).then(data),
    traits: (signal) => api.get('/plp/traits', { signal }).then(data),
    seedTraits: () => api.post('/plp/traits/seed').then(data),
    createTrait: (payload) => api.post('/plp/traits', payload).then(data),
    updateTrait: (id, payload) => api.put(`/plp/traits/${id}`, payload).then(data),
    readDraft: (payload) => api.post(`${base}/notes/read`, payload).then(data),
    confirmNote: (noteId, traitId) => api.post(`${base}/notes/${noteId}/confirm`, { traitId }).then(data),
    taskWork: (goalId, signal) => get(`/plp/goals/${goalId}/task-work`, {}, signal),
    addTask: (goalId, payload) => api.post(`/plp/goals/${goalId}/tasks`, payload).then(data),
    reviewTask: (taskId, payload) => api.post(`/plp/tasks/${taskId}/teacher-review`, payload).then(data),
    reviewGoal: (goalId, payload) => api.post(`/plp/goals/${goalId}/review`, payload).then(data),
    updateGoal: (goalId, payload) => put(`/plp/goals/${goalId}`, payload),
    deleteGoal: (goalId) => remove(`/plp/goals/${goalId}`),
    copyTargets: (goalId, signal) => get(`/plp/goals/${goalId}/copy-destinations`, {}, signal),
    copyGoal: (goalId, payload) => post(`/plp/goals/${goalId}/copy`, payload),
    updateTask: (taskId, payload) => put(`/plp/tasks/${taskId}`, payload),
    deleteTask: (taskId) => remove(`/plp/tasks/${taskId}`),
    resendNotice: (taskId) => post(`/plp/tasks/${taskId}/notifications/retry`),
    updateNote: (noteId, payload) => put(`/plp/evidence/${noteId}`, payload),
    deleteNote: (noteId) => remove(`/plp/evidence/${noteId}`),

    recordPlace: (recordId, params, signal) => get(`${base}/records/${recordId}`, params, signal),
    record: (recordId, signal) => get(`/plp/records/${recordId}`, {}, signal),
    timeline: (recordId, signal) => get(`/plp/records/${recordId}/interactions`, {}, signal),
    scores: (recordId, signal) => get(`/plp/records/${recordId}/trait-score-suggestions`, {}, signal),
    startRecord: (payload) => post('/plp/records', payload),
    updateRecord: (recordId, payload) => put(`/plp/records/${recordId}`, payload),
    submitRecord: (recordId) => post(`/plp/records/${recordId}/submit`),
    unlockRecord: (recordId, reason) => post(`/plp/records/${recordId}/unlock`, { reason }),
    deleteRecord: (recordId) => remove(`/plp/records/${recordId}`),
    addSupervisorNote: (recordId, note) => post(`/plp/records/${recordId}/supervisor-note`, { note }),
    recordWord: (recordId) => saveFile(`/plp/records/${recordId}/export-docx`, {}, 'personal-learning-plan.docx'),

    pdfChoices: (studentId, params, signal) => get(`${base}/students/${studentId}/pdf`, params, signal),
    studentPdf: (studentId, payload, signal) => api.post(`${base}/students/${studentId}/pdf`, payload, { signal }).then(data),
    classPdf: (payload) => post(`${base}/pdf/class`, payload),
    saveFamilyWords: (studentId, payload) => put(`${base}/students/${studentId}/family-words`, payload),

    activities: (recordId, signal) => get(`/plp/records/${recordId}/activities`, {}, signal),
    addActivity: (recordId, payload) => post(`/plp/records/${recordId}/activities`, payload),
    updateActivity: (activityId, payload) => put(`/plp/activities/${activityId}`, payload),
    deleteActivity: (activityId) => remove(`/plp/activities/${activityId}`),

    rounds: (academicYear, signal) => get('/plp/cycles', { academicYear }, signal),
    classRecords: allRecords,
    startRound: (payload) => post('/plp/records/initialize-round', payload),
    leaderboard: (params, signal) => get('/plp/leaderboard', params, signal),
    notesFile: (params) => saveFile('/plp/observations/export', params, 'notes.csv'),
    roundFile: (params) => saveFile('/plp/records/export-round', params, 'round-reports.zip')
};
