import { DEFAULT_ACADEMIC_EXCELLENCE_RETEACH } from '../../../utils/academicExcellenceSettings.js';

const toCount = (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
};

const threshold = (thresholds, key) => (
    Number.isFinite(Number(thresholds?.[key])) ? Number(thresholds[key]) : DEFAULT_ACADEMIC_EXCELLENCE_RETEACH[key]
);

const mostAreNotYet = ({ notYet, assessed, thresholds }) => (
    (notYet / assessed) * 100 >= threshold(thresholds, 'wholeClassPercent')
);

// Enough of the class for whole-class advice: a share of it and a number of
// students. A class smaller than that number needs every student assessed.
const enoughAssessed = ({ assessed, classSize, thresholds }) => (
    assessed >= Math.min(threshold(thresholds, 'wholeClassMinStudents'), classSize)
    && (assessed / classSize) * 100 >= threshold(thresholds, 'wholeClassMinAssessedPercent')
);

const readCounts = ({ notYetCount = 0, assessedCount = 0, classSize }) => {
    const assessed = toCount(assessedCount);
    return { notYet: toCount(notYetCount), assessed, classSize: Math.max(assessed, toCount(classSize)) };
};

/** Most assessed students are not there yet, but too few are assessed to say so for the class. */
export const shouldAssessOthersFirst = ({ thresholds = {}, ...input } = {}) => {
    const { notYet, assessed, classSize } = readCounts(input);
    if (assessed === 0 || notYet === 0) return false;
    return mostAreNotYet({ notYet, assessed, thresholds }) && !enoughAssessed({ assessed, classSize, thresholds });
};

/**
 * Suggested response for a standard from how many assessed students are not
 * yet there (design §6 / A2):
 * - at or above `wholeClassPercent` of assessed, with enough of the class
 *   assessed → whole class
 * - up to `individualMaxStudents` → individual
 * - otherwise → small group
 */
export const decide = ({ thresholds = {}, ...input } = {}) => {
    const { notYet, assessed, classSize } = readCounts(input);
    if (assessed === 0 || notYet === 0) return 'none';

    if (mostAreNotYet({ notYet, assessed, thresholds }) && enoughAssessed({ assessed, classSize, thresholds })) {
        return 'whole_class';
    }
    if (notYet <= threshold(thresholds, 'individualMaxStudents')) return 'individual';
    return 'small_group';
};

export default decide;
