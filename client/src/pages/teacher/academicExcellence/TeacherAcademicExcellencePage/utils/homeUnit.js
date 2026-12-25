/**
 * The page shows all standards, but a response is saved in a unit. Each
 * standard therefore has a "home unit": the unit its responses are saved in.
 */

const holds = (unit, standardId) => (unit?.standards || [])
  .some((standard) => standard.id && String(standard.id) === String(standardId));

const newestFirst = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

/**
 * In this order: the unit of an open support round for the standard, the
 * current unit, the unit that started last, any unit. '' when no unit has the
 * standard. A round's unit counts only while it still has the standard, because
 * the server refuses any other unit.
 */
export const homeUnitOf = ({ standardId, units = [], currentUnitKey = '', currentWeek = null, cycles = [] }) => {
  const candidates = (units || []).filter((unit) => holds(unit, standardId));
  if (candidates.length === 0) return '';
  const byKey = (key) => candidates.find((unit) => unit.key === key);

  const roundUnit = (cycles || [])
    .filter((cycle) => cycle?.status === 'open' && String(cycle.standardId) === String(standardId))
    .sort(newestFirst)
    .map((cycle) => byKey(cycle.unitKey))
    .find(Boolean);
  if (roundUnit) return roundUnit.key;

  if (byKey(currentUnitKey)) return currentUnitKey;

  const started = candidates
    .filter((unit) => currentWeek !== null && unit.startWeek && unit.startWeek <= currentWeek)
    .sort((a, b) => b.startWeek - a.startWeek);
  return (started[0] || candidates[0]).key;
};

/** The home unit of every standard on the page. */
export const homeUnitsOf = ({ standards = [], ...scope }) => new Map(
  standards.map((standard) => [String(standard.id), homeUnitOf({ ...scope, standardId: standard.id })])
);

const byCode = new Intl.Collator('en', { numeric: true });

/**
 * The class results name only standards with results. The units add the
 * standards nobody has worked on yet, and which ones are a priority. Standards
 * with free practice and no results come apart, and join the list here.
 */
export const withUnitStandards = (results, units = []) => {
  if (!results || !Array.isArray(results.standards)) return results;
  const inUnits = new Map();
  for (const standard of (units || []).flatMap((unit) => unit?.standards || [])) {
    if (!standard.id) continue;
    const id = String(standard.id);
    const known = inUnits.get(id);
    if (!known) inUnits.set(id, { id, code: standard.code, name: standard.name, isPriority: standard.isPriority === true });
    else if (standard.isPriority === true) known.isPriority = true;
  }
  const withResults = new Set(results.standards.map((standard) => String(standard.id)));
  const practiceOnly = results.practiceOnly || { standards: [], cells: [] };
  const withoutResults = new Map([...practiceOnly.standards.map((standard) => [String(standard.id), standard]), ...inUnits]);
  const untouched = [...withoutResults.values()].filter((standard) => !withResults.has(String(standard.id)));
  const studentIds = (results.students || []).map((student) => student.id);

  return {
    ...results,
    standards: [
      ...results.standards.map((standard) => (
        inUnits.get(String(standard.id))?.isPriority ? { ...standard, isPriority: true } : standard
      )),
      ...untouched
    ].sort((a, b) => byCode.compare(a.code || a.name || '', b.code || b.name || '')),
    cells: [...(results.cells || []), ...practiceOnly.cells],
    standardSummaries: [
      ...(results.standardSummaries || []),
      ...untouched.map((standard) => ({
        standardId: standard.id,
        met: 0,
        notYet: 0,
        insufficient: 0,
        noEvidence: studentIds.length,
        decision: 'none',
        notYetStudentIds: [],
        noEvidenceStudentIds: studentIds
      }))
    ]
  };
};
