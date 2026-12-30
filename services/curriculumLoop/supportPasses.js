import ReteachCycle from '../../models/ReteachCycle.js';
import logger from '../../utils/logger.js';
import { passDates } from './decisions/supportOutcome.js';

/** The rounds of a class that can say a student passed after support. */
const loadRoundsWithPasses = ({ schoolId, classId, subjectId, academicYear, studentId }) => ReteachCycle.find({
    school: schoolId,
    class: classId,
    subject: subjectId,
    academicYear,
    status: { $ne: 'undone' },
    ...(studentId ? { students: studentId } : {}),
    $or: [{ status: 'open' }, { 'completed.0': { $exists: true } }]
}).select('standard students status completed baseline.at baseline.students createdAt').lean();

/**
 * When each student passed each skill after support, keyed
 * "studentId:standardId". `canUse` can leave a pass out, for example one from
 * another semester. When the rounds cannot be read, the results still show.
 */
export const loadPassDates = async ({ scope, rowsFor, policy, canUse, loadRounds = loadRoundsWithPasses }) => {
    try {
        return passDates({ cycles: await loadRounds(scope), rowsFor, policy, canUse });
    } catch (error) {
        logger.warn('support_passes_not_loaded', { classId: String(scope.classId), error: error?.message || String(error) });
        return new Map();
    }
};
