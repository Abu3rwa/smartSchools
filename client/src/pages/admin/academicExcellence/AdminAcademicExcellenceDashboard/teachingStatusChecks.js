// Mirrors the band check in utils/teachingStatusSettings.js on the server, so
// the admin sees the problem before saving: Not yet < Meets < Exceeds, for the
// school default and for every grade or subject override.
const numberOr = (value, fallback) => {
  const number = Number(value);
  return value === null || value === undefined || value === "" || !Number.isFinite(number) ? fallback : number;
};

const inOrder = (notYet, meets, exceeds) => notYet < meets && meets < exceeds;

export const teachingStatusBandsProblem = (teachingStatus = {}) => {
  const basic = teachingStatus?.basic || {};
  const advanced = teachingStatus?.advanced || {};
  const meets = numberOr(basic.meetsPercent, 75);
  const notYet = numberOr(advanced.notYetPercent, 50);
  const exceeds = numberOr(advanced.exceedsPercent, 90);
  if (!inOrder(notYet, meets, exceeds)) return { scope: "school", notYet, meets, exceeds };
  const overrides = Array.isArray(teachingStatus?.overrides) ? teachingStatus.overrides : [];
  for (let index = 0; index < overrides.length; index += 1) {
    const entry = overrides[index] || {};
    const overrideNotYet = numberOr(entry.advanced?.notYetPercent, notYet);
    const overrideMeets = numberOr(entry.basic?.meetsPercent, meets);
    const overrideExceeds = numberOr(entry.advanced?.exceedsPercent, exceeds);
    if (!inOrder(overrideNotYet, overrideMeets, overrideExceeds)) {
      return { scope: "override", index, notYet: overrideNotYet, meets: overrideMeets, exceeds: overrideExceeds };
    }
  }
  return null;
};

export default teachingStatusBandsProblem;
