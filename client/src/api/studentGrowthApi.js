import api from '../config/api';

// Thin transport for the Student growth page. Goals, tasks, traits and the
// behaviour log keep the endpoints they already have.
const base = '/student-growth';
const data = (response) => response.data.data;

export const studentGrowthApi = {
    scope: (academicYear, signal) => api.get(`${base}/scope`, { params: { academicYear }, signal }).then(data),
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
    addTask: (goalId, payload) => api.post(`/plp/goals/${goalId}/tasks`, payload).then(data),
    reviewTask: (taskId, payload) => api.post(`/plp/tasks/${taskId}/teacher-review`, payload).then(data),
    reviewGoal: (goalId, payload) => api.post(`/plp/goals/${goalId}/review`, payload).then(data)
};
