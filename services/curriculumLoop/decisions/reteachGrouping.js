import { DEFAULT_ACADEMIC_EXCELLENCE_RETEACH } from '../../../utils/academicExcellenceSettings.js';

const toCount = (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
};

/**
 * Suggested response for a standard from how many assessed students are not
 * yet there (design §6 / A2):
 * - at or above `wholeClassPercent` of assessed → whole class
 * - up to `individualMaxStudents` → individual
 * - otherwise → small group
 */
export const decide = ({ notYetCount = 0, assessedCount = 0, thresholds = {} } = {}) => {
    const notYet = toCount(notYetCount);
    const assessed = toCount(assessedCount);
    if (assessed === 0 || notYet === 0) return 'none';

    const wholeClassPercent = Number.isFinite(Number(thresholds.wholeClassPercent))
        ? Number(thresholds.wholeClassPercent)
        : DEFAULT_ACADEMIC_EXCELLENCE_RETEACH.wholeClassPercent;
    const individualMaxStudents = Number.isFinite(Number(thresholds.individualMaxStudents))
        ? Number(thresholds.individualMaxStudents)
        : DEFAULT_ACADEMIC_EXCELLENCE_RETEACH.individualMaxStudents;

    if ((notYet / assessed) * 100 >= wholeClassPercent) return 'whole_class';
    if (notYet <= individualMaxStudents) return 'individual';
    return 'small_group';
};

export default decide;
