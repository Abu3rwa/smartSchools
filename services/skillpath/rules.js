// Every number SkillPath uses, in one place.
export const DAILY_QUESTIONS = 10;
export const DAILY_MIX = Object.freeze({ missed: 4, focus: 4, review: 2 });
// At most this many skills carry the words "Let's practise this more".
export const SKILLS_TO_SUGGEST = 3;
// A question answered right rests this long before it can come back.
export const REST_DAYS = 3;
// A standard has enough questions for practice that does not repeat itself.
export const ENOUGH_QUESTIONS = 10;
// Fewer first tries than this say too little for a percent.
export const MIN_ANSWERS_FOR_PERCENT = 5;
// The class goal: this many questions a week for each student in the class.
export const CLASS_GOAL_PER_STUDENT = 25;

// A skill word looks at the newest first tries on one standard.
export const NEWEST_ANSWERS = 10;
export const GETTING_STRONGER = Object.freeze({ answers: 5, right: 0.5 });
export const STRONG = Object.freeze({ differentQuestions: 8, right: 0.8 });

export const SKILL_WORDS = Object.freeze({
    NOT_STARTED: 'not_started',
    JUST_STARTED: 'just_started',
    GETTING_STRONGER: 'getting_stronger',
    STRONG: 'strong'
});
const RANK = [SKILL_WORDS.NOT_STARTED, SKILL_WORDS.JUST_STARTED, SKILL_WORDS.GETTING_STRONGER, SKILL_WORDS.STRONG];
export const skillWordRank = (word) => Math.max(0, RANK.indexOf(word));

/** recent: first tries on one standard, oldest first, as { questionKey, correct }. */
export const skillWordFor = (recent = []) => {
    const newest = recent.slice(-NEWEST_ANSWERS);
    if (newest.length === 0) return SKILL_WORDS.NOT_STARTED;
    const share = newest.filter((answer) => answer.correct).length / newest.length;
    const different = new Set(newest.map((answer) => answer.questionKey)).size;
    if (different >= STRONG.differentQuestions && share >= STRONG.right) return SKILL_WORDS.STRONG;
    if (newest.length >= GETTING_STRONGER.answers && share >= GETTING_STRONGER.right) return SKILL_WORDS.GETTING_STRONGER;
    return SKILL_WORDS.JUST_STARTED;
};

export const percentRight = (right, answered) => (
    answered >= MIN_ANSWERS_FOR_PERCENT ? Math.round((right / answered) * 100) : null
);
