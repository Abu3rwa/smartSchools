import { resolveUnitSelection } from './unitResultsPresentation.js';

/** The server sends one example for all cells without any work; this puts them back in grid order. */
export const unpackCells = (results) => {
  if (!results?.emptyCell) return results;
  const { emptyCell, ...rest } = results;
  const sent = new Map(results.cells.map((cell) => [`${cell.studentId}:${cell.standardId}`, cell]));
  return {
    ...rest,
    cells: results.students.flatMap((student) => results.standards.map((standard) => (
      sent.get(`${student.id}:${standard.id}`) || { studentId: student.id, standardId: standard.id, ...emptyCell }
    )))
  };
};

/**
 * Units and results for opening the page, in one request. When that fails they
 * are asked for one after the other, so a class whose results cannot load still
 * shows its units and the reason. `resultsError` is set only in that case.
 */
export const openResults = async ({ service, classId, subjectId, academicYear, unitKey, allStandards, sources, period }) => {
  const scope = { classId, subjectId, academicYear };
  try {
    const { results, ...units } = await service.openWorkspace({ ...scope, unitKey, allStandards, sources, period });
    return { ...units, results: unpackCells(results), resultsError: null };
  } catch {
    const found = await service.listUnits(scope);
    const units = Array.isArray(found?.units) ? found.units : [];
    const showAll = allStandards || units.length === 0;
    const key = showAll
      ? ''
      : resolveUnitSelection({ requestedKey: unitKey, currentUnitKey: String(found.currentUnitKey || ''), units });
    try {
      const results = showAll
        ? await service.getClassResults({ ...scope, sources, period })
        : await service.getUnitResults({ ...scope, unitKey: key, sources, period });
      return { ...found, units, unitKey: key, results, resultsError: null };
    } catch (resultsError) {
      return { ...found, units, unitKey: key, results: null, resultsError };
    }
  }
};
