import api from "../config/api.js";

const unwrap = (response) => response?.data?.data ?? response?.data;

/**
 * School side of the Interactive Games Library: catalog, game file, attempts
 * and (for teachers) class results. Super-admin catalog calls live at the end.
 */
export const learningGamesService = {
  listGames: () => api.get("/learning-games").then(unwrap),
  getGameFile: (slug) =>
    api.get(`/learning-games/${slug}/file`).then(unwrap),
  startAttempt: (slug, body = {}) =>
    api.post(`/learning-games/${slug}/attempts`, body).then(unwrap),
  saveProgress: (attemptId, body) =>
    api.patch(`/learning-games/attempts/${attemptId}/progress`, body).then(unwrap),
  completeAttempt: (attemptId, body) =>
    api.post(`/learning-games/attempts/${attemptId}/complete`, body).then(unwrap),
  getMyProgress: () => api.get("/learning-games/mine/progress").then(unwrap),
  getTeacherResults: (slug) =>
    api.get(`/learning-games/teacher/${slug}/results`).then(unwrap),

  // Platform catalog (super admin only)
  getAdminCatalog: () => api.get("/learning-games/admin").then(unwrap),
  getAdminGameSource: (slug, version) =>
    api
      .get(`/learning-games/admin/${slug}/source`, {
        params: version ? { version } : undefined,
      })
      .then(unwrap),
  uploadGame: (html) =>
    api.post("/learning-games/admin/upload", html, {
      headers: { "Content-Type": "text/html" },
    }).then(unwrap),
  updateCatalogEntry: (slug, body) =>
    api.patch(`/learning-games/admin/${slug}`, body).then(unwrap),
  listSchoolAccess: () =>
    api.get("/learning-games/admin/schools").then(unwrap),
  updateSchoolAccess: (schoolId, body) =>
    api.patch(`/learning-games/admin/schools/${schoolId}`, body).then(unwrap),
};

export default learningGamesService;
