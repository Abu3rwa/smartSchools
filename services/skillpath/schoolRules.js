import GameSchoolSetting from '../../models/GameSchoolSetting.js';

export const loadSchoolRules = async (schoolId) => {
    const saved = await GameSchoolSetting.findOne({ school: schoolId }).lean();
    return {
        ownGradeOnly: saved?.ownGradeOnly !== false,
        classGoal: saved?.classGoal !== false,
        leaderboard: typeof saved?.leaderboard === 'boolean' ? saved.leaderboard : null
    };
};

// The leaderboard used to be on for every class unless its teacher turned it
// off. New classes start with it off; classes that had it keep it until the
// school or the class teacher decides.
export const LEADERBOARD_OFF_SINCE = new Date('2026-12-26T00:00:00Z');

export const leaderboardIsOn = ({ rules, classSetting = null, classDoc = null }) => {
    if (rules.leaderboard === false) return false;
    if (classSetting) return classSetting.leaderboardEnabled !== false;
    if (rules.leaderboard === true) return true;
    const createdAt = classDoc?.createdAt ? new Date(classDoc.createdAt) : null;
    return Boolean(createdAt) && createdAt < LEADERBOARD_OFF_SINCE;
};
