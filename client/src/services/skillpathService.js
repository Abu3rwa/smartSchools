import api from "../config/api";

const BASE = "/language-games";
const read = async (request) => (await request).data.data;

const skillpathService = {
  // Teachers
  getTeachingClasses: () => read(api.get(`${BASE}/teach/classes`)),
  getTeacherHome: (params) => read(api.get(`${BASE}/teach/home`, { params })),
  getPrompt: (params) => read(api.get(`${BASE}/teach/prompt`, { params })),
  downloadTemplate: async (params) => (
    await api.get(`${BASE}/teach/template`, { params, responseType: "blob" })
  ).data,
  addCsv: (payload) => read(api.post(`${BASE}/teach/drafts`, payload)),
  getFinishedWork: (params) => read(api.get(`${BASE}/teach/finished-work`, { params })),
  addFinishedWork: (payload) => read(api.post(`${BASE}/teach/finished-work`, payload)),
  getDraft: (id) => read(api.get(`${BASE}/teach/drafts/${id}`)),
  discardDraft: (id) => read(api.delete(`${BASE}/teach/drafts/${id}`)),
  changeDraftRow: (id, rowId, payload) => read(api.patch(`${BASE}/teach/drafts/${id}/rows/${rowId}`, payload)),
  acceptSuggestions: (id) => read(api.post(`${BASE}/teach/drafts/${id}/accept-suggestions`)),
  publishDraft: (id, expected) => read(api.post(`${BASE}/teach/drafts/${id}/publish`, { expected })),
  getQuestions: (params) => read(api.get(`${BASE}/teach/questions`, { params })),
  changeQuestion: (packId, itemId, payload) => read(api.patch(`${BASE}/teach/questions/${packId}/${itemId}`, payload)),
  removeQuestion: (packId, itemId) => read(api.delete(`${BASE}/teach/questions/${packId}/${itemId}`)),

  // Admins
  getSchoolOverview: () => read(api.get(`${BASE}/school/overview`)),
  updateSchoolRules: (payload) => read(api.patch(`${BASE}/school/rules`, payload)),

  // Students
  getToday: () => read(api.get(`${BASE}/student/today`)),
  startToday: (payload) => read(api.post(`${BASE}/student/today`, payload)),
  getSession: (id) => read(api.get(`${BASE}/student/sessions/${id}`)),
  answerSession: (id, payload) => read(api.post(`${BASE}/student/sessions/${id}/answer`, payload)),
  completeSession: (id) => read(api.post(`${BASE}/student/sessions/${id}/complete`)),
  // Work assigned before the redesign is still done to the end.
  getAssignedWork: () => read(api.get(`${BASE}/student/home`)),
  startAssigned: (assignmentId) => read(api.post(`${BASE}/student/sessions`, { assignmentId })),

  // Leaderboard
  getMyClasses: () => read(api.get(`${BASE}/student/classes`)),
  getLeaderboard: (params = {}) => read(api.get(`${BASE}/leaderboard`, { params })),
  setClassLeaderboard: (classId, enabled) => read(api.put(`${BASE}/classes/${classId}/leaderboard-setting`, { enabled })),
  giveReward: (classId, payload) => read(api.post(`${BASE}/classes/${classId}/rewards`, payload)),
  getClassRewards: (classId) => read(api.get(`${BASE}/classes/${classId}/rewards`)),
  getMyRewards: () => read(api.get(`${BASE}/rewards/mine`))
};

export default skillpathService;
