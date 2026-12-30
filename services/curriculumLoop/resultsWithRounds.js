/**
 * Results and their support rounds from one calculation: those of one unit, or
 * of all standards with the rounds of every unit when `scope` names no unit.
 * Rounds compare full-year evidence, so when the results cover one semester the
 * rounds calculate their own.
 */
export const loadResultsWithRounds = async ({ results, cycles, scope }) => {
    const options = { ...scope, evidenceRowsIfFullYear: true };
    const calculation = scope.unitKey ? results.getUnitResults(options) : results.getClassResults(options);
    const [{ evidence: _rows, ...unitResults }, list] = await Promise.all([
        calculation,
        cycles.listCycles({
            req: scope.req,
            classId: scope.classId,
            subjectId: scope.subjectId,
            academicYear: scope.academicYear,
            unitKey: scope.unitKey,
            unitResults: calculation
        })
    ]);
    return { unitResults, cycles: list.cycles, recheckUsage: list.recheckUsage || [] };
};
