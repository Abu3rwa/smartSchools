import { unitResultsService } from './unitResultsService.js';
import { reteachCycleService } from './reteachCycleService.js';
import { loadResultsWithRounds } from './resultsWithRounds.js';
import { describeUnits, findUnit, loadCurrentMapForRequest } from './unitLookup.js';

const isUntouched = (cell) => cell.evidenceCount === 0 && !cell.reported?.overridden && !cell.skillpath;

/**
 * Cells of students who have done no work and no practice on a standard are all alike, so one
 * example stands for them. The page puts them back in the same order.
 */
export const packCells = (results) => {
    const example = results.cells.find(isUntouched);
    if (!example) return results;
    const { studentId: _studentId, standardId: _standardId, ...emptyCell } = example;
    return { ...results, cells: results.cells.filter((cell) => !isUntouched(cell)), emptyCell };
};

/** The unit asked for, else the class's current unit, else the first one. */
const pickUnit = (map, unitKey) => (
    findUnit(map, unitKey) || findUnit(map, map.currentUnitKey) || map.sections?.[0] || null
);

/**
 * Everything Academic Excellence needs to open: the unit list and the results
 * of one unit with its support rounds, or of all standards with the rounds of
 * every unit when the class has no units or the teacher asked for them all.
 */
export const createUnitWorkspaceService = ({
    results = unitResultsService,
    cycles = reteachCycleService,
    loadMap = loadCurrentMapForRequest
} = {}) => {
    // The grid still opens when its rounds cannot be read; the page then asks for them itself.
    const rounds = { listCycles: (options) => cycles.listCycles(options).catch(() => ({ cycles: null })) };

    const open = async ({ req, classId, subjectId, academicYear, unitKey, allStandards, viewSources, viewPeriod }) => {
        const map = await loadMap({ req, classId, subjectId, academicYear });
        const unit = map && !allStandards ? pickUnit(map, unitKey) : null;
        const scope = { req, classId, subjectId, academicYear, viewSources, viewPeriod };

        if (!unit) {
            const { unitResults, cycles: list, recheckUsage } = await loadResultsWithRounds({ results, cycles: rounds, scope });
            return { ...describeUnits(map, academicYear, req.school), unitKey: '', results: { ...packCells(unitResults), cycles: list, recheckUsage } };
        }

        const key = String(unit.unitKey || '');
        const { unitResults, cycles: list, recheckUsage } = await loadResultsWithRounds({
            results,
            cycles: rounds,
            scope: { ...scope, unitKey: key, loadedUnit: { map, unit } }
        });
        return { ...describeUnits(map, academicYear, req.school), unitKey: key, results: { ...packCells(unitResults), cycles: list, recheckUsage } };
    };

    return { open };
};

export const unitWorkspaceService = createUnitWorkspaceService();
