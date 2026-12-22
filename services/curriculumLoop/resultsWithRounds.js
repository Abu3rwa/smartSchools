/**
 * A unit's results and its support rounds from one calculation. Rounds compare
 * full-year evidence, so when the results cover one semester the rounds
 * calculate their own.
 */
export const loadResultsWithRounds = async ({ results, cycles, scope }) => {
    const calculation = results.getUnitResults({ ...scope, evidenceRowsIfFullYear: true });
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
    return { unitResults, cycles: list.cycles };
};
