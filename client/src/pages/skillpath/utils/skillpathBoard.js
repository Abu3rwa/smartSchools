export const PODIUM_SIZE = 3;

export const buildBoardParams = ({ scope, period, subjectKey, classId, limit }) => {
  const params = { scope, window: period };
  if (scope === "class" && classId) params.classId = classId;
  if (subjectKey !== "all") params.subjectId = subjectKey;
  if (limit) params.limit = limit;
  return params;
};

export const splitPodium = (rows = []) => {
  const podium = rows.filter((row) => row.xp > 0).slice(0, PODIUM_SIZE);
  const podiumIds = new Set(podium.map((row) => String(row.studentId)));
  return {
    podium,
    rest: rows.filter((row) => !podiumIds.has(String(row.studentId)))
  };
};
