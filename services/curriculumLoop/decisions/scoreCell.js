/**
 * Score cell engine (Academic Excellence plan, Dec 2026, section 3).
 *
 * Pure: one student, one standard, the evidence rows the caller already
 * collected, and the resolved teaching status settings. Each standard keeps
 * its own most recent evidence with no time window; the cell shows the age
 * of the newest work used instead.
 *
 * Steps:
 *   1. Rows for this standard only, newest first, with no time limit.
 *   2. A passed, valid re-check is a reset point: older rows are dropped.
 *   3. Whole assessments are taken newest first (never cut in half) until
 *      there are at least `minQuestions` questions and `minSources` sources.
 *      With the default rule the last live lesson and the last assignment are
 *      taken first.
 *   4. Questions are pooled: sum(correct x weight) / sum(possible x weight).
 *   5. The percentage becomes a 0-4 score that follows the band cut-offs, so
 *      the number and the status always agree (65% -> 2.60).
 *   6. Below the floor with all the work there is, the cell is an early read.
 *   7. No answers at all: the cell is blank and not counted.
 *
 * Free SkillPath practice is different from all of this. When a school counts
 * it, it is added with its weight after the real evidence is chosen. It never
 * makes a status by itself, fills a missing question or piece of work, or
 * takes the place of a quiz or a lesson.
 */

import {
    DEFAULT_TEACHING_STATUS_ADVANCED,
    DEFAULT_TEACHING_STATUS_BASIC,
    EVIDENCE_SOURCE_KEYS,
    SKILLPATH_SOURCE_KEY
} from '../../../utils/teachingStatusSettings.js';

export const CELL_STATES = Object.freeze({
    SCORED: 'scored',
    EARLY_READ: 'early_read',
    NOT_COUNTED: 'not_counted'
});

export const TEACHING_STATUSES = Object.freeze({
    NOT_YET: 'not_yet',
    APPROACHING: 'approaching',
    MEETS: 'meets',
    EXCEEDS: 'exceeds'
});

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

// Multiple choice and true/false are easier to guess, so they count for half
// a question when question-type weights are on.
const LOW_WEIGHT_QUESTION_TYPES = new Set([
    'multiple_choice',
    'mcq',
    'mc',
    'true_false',
    'truefalse',
    'boolean',
    'choice',
    'single_choice',
    'radio'
]);
const LOW_WEIGHT = 0.5;

const toId = (value) => (value === null || value === undefined ? '' : String(value));

const timeOf = (value) => {
    const time = value ? new Date(value).getTime() : NaN;
    return Number.isFinite(time) ? time : null;
};

const finite = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const ASSIGNMENT_CATEGORY_KEYS = {
    quiz: 'quiz',
    test: 'quiz',
    exam: 'quiz',
    homework: 'homework',
    classwork: 'classwork',
    class_work: 'classwork',
    practice: 'classwork'
};

/**
 * Which of the six evidence sources a row belongs to. Gradebook and in-app
 * assignments follow their category (quiz, homework, classwork); anything
 * without one counts as an in-app assessment.
 */
export const evidenceSourceKey = (row = {}) => {
    const type = String(row.sourceType || '');
    if (type === 'live_lesson') return 'live_lesson';
    if (type === 'google_form') return 'google_form';
    if (type === 'teacher_check') return 'classwork';
    if (type === 'reading_lesson') return row.teachingOnly ? 'classwork' : 'in_app';
    if (type === SKILLPATH_SOURCE_KEY) return SKILLPATH_SOURCE_KEY;
    const category = String(row.category || row.gradeType || row.assignmentType || '').trim().toLowerCase();
    if (ASSIGNMENT_CATEGORY_KEYS[category]) return ASSIGNMENT_CATEGORY_KEYS[category];
    if (type === 'gradebook_assessment') return 'quiz';
    return 'in_app';
};

const isLowWeightType = (questionType) => LOW_WEIGHT_QUESTION_TYPES.has(
    String(questionType || '').trim().toLowerCase().replace(/[\s-]+/g, '_')
);

/**
 * Correct and possible points for one row, with question-type weights
 * applied. Uses per-question marks when the source has them, then the row's
 * earned/possible, then its percent over its question count.
 */
export const rowPoints = (row = {}, { weightQuestionTypes = true } = {}) => {
    const questions = Array.isArray(row.questions) ? row.questions : [];
    if (questions.length > 0) {
        let correct = 0;
        let possible = 0;
        for (const question of questions) {
            const weight = weightQuestionTypes && isLowWeightType(question?.questionType) ? LOW_WEIGHT : 1;
            const questionPossible = finite(question?.possible) ?? 1;
            const questionEarned = finite(question?.earned)
                ?? (question?.isCorrect ? questionPossible : 0);
            correct += Math.max(0, Math.min(questionEarned, questionPossible)) * weight;
            possible += questionPossible * weight;
        }
        return { correct, possible, questionCount: questions.length };
    }

    const earned = finite(row.earned);
    const total = finite(row.possible);
    const count = Math.max(1, Math.round(finite(row.scoredPoints) ?? 1));
    if (earned !== null && total !== null && total > 0) {
        return { correct: Math.max(0, Math.min(earned, total)), possible: total, questionCount: count };
    }

    const percent = finite(row.percent);
    if (percent === null) return { correct: 0, possible: 0, questionCount: 0 };
    return {
        correct: (Math.max(0, Math.min(100, percent)) / 100) * count,
        possible: count,
        questionCount: count
    };
};

/**
 * 0-4 score from a percentage, following the band cut-offs:
 * 0 to Not yet -> 0.00-2.00, Not yet to Meets -> 2.00-3.00,
 * Meets to Exceeds -> 3.00-4.00, Exceeds and up -> 4.00.
 * Rounded down to two decimals so the score never crosses into the next band.
 */
export const percentToScale4 = (percent, { notYetPercent = 50, meetsPercent = 75, exceedsPercent = 90 } = {}) => {
    const p = Math.max(0, Math.min(100, Number(percent) || 0));
    let value;
    if (p >= exceedsPercent) value = 4;
    else if (p >= meetsPercent) value = 3 + (p - meetsPercent) / (exceedsPercent - meetsPercent);
    else if (p >= notYetPercent) value = 2 + (p - notYetPercent) / (meetsPercent - notYetPercent);
    else value = 2 * (p / notYetPercent);
    return Math.floor(value * 100 + 1e-9) / 100;
};

export const statusForPercent = (percent, { notYetPercent = 50, meetsPercent = 75, exceedsPercent = 90 } = {}) => {
    const p = Number(percent) || 0;
    if (p < notYetPercent) return TEACHING_STATUSES.NOT_YET;
    if (p < meetsPercent) return TEACHING_STATUSES.APPROACHING;
    if (p < exceedsPercent) return TEACHING_STATUSES.MEETS;
    return TEACHING_STATUSES.EXCEEDS;
};

const bandsOf = (settings) => ({
    notYetPercent: settings.advanced.notYetPercent,
    meetsPercent: settings.basic.meetsPercent,
    exceedsPercent: settings.advanced.exceedsPercent
});

const withDefaults = (settings = {}) => (settings.pointsByRow ? settings : {
    basic: { ...DEFAULT_TEACHING_STATUS_BASIC, ...(settings.basic || {}) },
    advanced: { ...DEFAULT_TEACHING_STATUS_ADVANCED, ...(settings.advanced || {}) }
});

/**
 * Settings for scoring many cells in one calculation: the defaults are filled
 * in once, and each row's points are counted once. Make a new one for every
 * calculation; the rows must not change while it is used.
 */
export const prepareScoreSettings = (settings = {}) => ({
    ...withDefaults(settings),
    pointsByRow: new WeakMap()
});

const pointsFor = (row, settings) => {
    const known = settings.pointsByRow?.get(row);
    if (known) return known;
    const points = rowPoints(row, { weightQuestionTypes: settings.advanced.weightQuestionTypes !== false });
    settings.pointsByRow?.set(row, points);
    return points;
};

const assessmentKey = (row) => `${toId(row.sourceType)}:${toId(row.sourceId)}`;

/**
 * Rows that may count for teaching status: this standard only, a usable date,
 * not pending, not a pre-check (unless counted), from a source that is on and
 * weighted above zero.
 */
const countableRows = (rows, standardId, settings) => {
    const { basic, advanced } = settings;
    return (Array.isArray(rows) ? rows : []).filter((row) => {
        // Practice is never chosen as evidence; see practiceTotals.
        if (!row || row.sourceType === SKILLPATH_SOURCE_KEY) return false;
        if (standardId && toId(row.standardId) !== toId(standardId)) return false;
        if (timeOf(row.date) === null) return false;
        if (row.pending === true || row.status === 'pending') return false;
        if (row.setAside === true) return false;
        if (row.role === 'pre_check' && advanced.preChecks !== 'count') return false;
        const key = evidenceSourceKey(row);
        if (basic.sources?.[key] === false) return false;
        const weight = finite(advanced.sourceWeights?.[key]) ?? 1;
        return weight > 0;
    });
};

// One assessment may give several rows for the same standard (for example a
// form split across sections); they stay together and are never cut in half.
const groupAssessments = (rows, settings) => {
    const groups = new Map();
    for (const row of rows) {
        const key = assessmentKey(row);
        if (!groups.has(key)) {
            groups.set(key, {
                key,
                sourceType: row.sourceType,
                sourceId: toId(row.sourceId),
                sourceKey: evidenceSourceKey(row),
                time: timeOf(row.date),
                rows: []
            });
        }
        const group = groups.get(key);
        group.rows.push(row);
        group.time = Math.max(group.time, timeOf(row.date));
    }
    return [...groups.values()]
        .map((group) => {
            const totals = group.rows.reduce((sum, row) => {
                const points = pointsFor(row, settings);
                return {
                    correct: sum.correct + points.correct,
                    possible: sum.possible + points.possible,
                    questionCount: sum.questionCount + points.questionCount
                };
            }, { correct: 0, possible: 0, questionCount: 0 });
            return { ...group, ...totals };
        })
        .filter((group) => group.possible > 0)
        .sort((a, b) => b.time - a.time);
};

const isLive = (group) => group.sourceKey === 'live_lesson';

/**
 * Order the assessments are taken in. Default rule: the newest live lesson
 * and the newest assignment first, then everything else newest first. When
 * the student missed the class's latest live lesson and the school says so,
 * assignments come first.
 */
const selectionOrder = (groups, settings, { absentFromLatestLive }) => {
    const { basic } = settings;
    if (basic.evidenceRule === 'last_n_questions') return groups;
    if (absentFromLatestLive && basic.absentFromLive === 'last_two_assignments') {
        const assignments = groups.filter((group) => !isLive(group));
        return [...assignments, ...groups.filter(isLive)];
    }
    const firstLive = groups.find(isLive);
    const firstAssignment = groups.find((group) => !isLive(group));
    const lead = [firstLive, firstAssignment].filter(Boolean).sort((a, b) => b.time - a.time);
    const leadKeys = new Set(lead.map((group) => group.key));
    return [...lead, ...groups.filter((group) => !leadKeys.has(group.key))];
};

const totalsOf = (groups) => groups.reduce((sum, group) => ({
    correct: sum.correct + group.correct,
    possible: sum.possible + group.possible,
    questionCount: sum.questionCount + group.questionCount
}), { correct: 0, possible: 0, questionCount: 0 });

const weightedTotals = (groups, settings) => groups.reduce((sum, group) => {
    const weight = finite(settings.advanced.sourceWeights?.[group.sourceKey]) ?? 1;
    return {
        correct: sum.correct + group.correct * weight,
        possible: sum.possible + group.possible * weight
    };
}, { correct: 0, possible: 0 });

/** Does this school count free SkillPath practice in the teaching status? */
export const countsSkillpath = (settings = {}) => settings.basic?.sources?.[SKILLPATH_SOURCE_KEY] === true
    && (finite(settings.advanced?.sourceWeights?.[SKILLPATH_SOURCE_KEY]) ?? 0) > 0;

/**
 * What free practice adds to the points: the newest first tries, never more
 * of them than the questions of the real evidence, times the weight. That
 * keeps the weight the only way practice can move a status, however much of
 * it a student does.
 */
const practiceTotals = (practice, settings, { questionCount, resetTime }) => {
    const none = { correct: 0, possible: 0, answered: 0, right: 0 };
    if (!countsSkillpath(settings) || questionCount <= 0) return none;
    const weight = finite(settings.advanced.sourceWeights[SKILLPATH_SOURCE_KEY]);
    const answers = (Array.isArray(practice) ? practice : [])
        .filter((answer) => timeOf(answer?.date) !== null && (resetTime === null || timeOf(answer.date) >= resetTime))
        .sort((a, b) => timeOf(b.date) - timeOf(a.date))
        .slice(0, Math.floor(questionCount));
    if (answers.length === 0) return none;
    const { correct, possible } = rowPoints({
        questions: answers.map((answer) => ({ isCorrect: answer.correct === true, questionType: answer.questionType }))
    }, { weightQuestionTypes: settings.advanced.weightQuestionTypes !== false });
    return {
        correct: correct * weight,
        possible: possible * weight,
        answered: answers.length,
        right: answers.filter((answer) => answer.correct === true).length
    };
};

/**
 * Score one student's cell for one standard.
 *
 * options:
 *   standardId          - only rows for this standard count (optional when
 *                         the caller already filtered)
 *   now                 - for the age and the stale fade
 *   viewSources         - the teacher's dropdown (1-5). Filters what is shown
 *                         only; leave it out for support rounds and alerts.
 *   resetAt             - date of a passed, valid re-check. Older rows drop.
 *   classLatestLiveAt   - date of the class's latest live lesson on this
 *                         standard, used for the absence rule.
 *   skillpath           - the student's free practice on this standard, as
 *                         { correct, date, questionType }. Counted only when
 *                         the school's settings say so.
 */
export const scoreCell = (rows = [], resolvedSettings = {}, options = {}) => {
    const settings = withDefaults(resolvedSettings);
    const { basic } = settings;
    const bands = bandsOf(settings);
    const now = timeOf(options.now) ?? Date.now();
    const minQuestions = Math.max(1, Number(basic.minQuestions) || 10);
    const minSources = Math.max(1, Number(basic.minSources) || 2);
    const viewSources = finite(options.viewSources);
    const targetSources = viewSources !== null
        ? Math.max(1, Math.min(5, Math.round(viewSources)))
        : minSources;

    let candidates = countableRows(rows, options.standardId, settings);
    const resetTime = timeOf(options.resetAt);
    if (resetTime !== null) {
        candidates = candidates.filter((row) => timeOf(row.date) >= resetTime);
    }

    const groups = groupAssessments(candidates, settings);
    if (groups.length === 0) {
        return {
            state: CELL_STATES.NOT_COUNTED,
            status: null,
            percent: null,
            scale4: null,
            questionsUsed: 0,
            questionsNeeded: minQuestions,
            sourcesUsed: 0,
            sourcesRequested: targetSources,
            sourcesAvailable: 0,
            sourceIds: [],
            newestDate: null,
            ageDays: null,
            ageWeeks: null,
            stale: false,
            resetAt: resetTime !== null ? new Date(resetTime) : null
        };
    }

    const newestStudentLive = groups.find(isLive)?.time ?? null;
    const classLiveTime = timeOf(options.classLatestLiveAt);
    const absentFromLatestLive = classLiveTime !== null
        && (newestStudentLive === null || newestStudentLive < classLiveTime);

    const ordered = selectionOrder(groups, settings, { absentFromLatestLive });
    const chosen = [];
    for (const group of ordered) {
        if (viewSources !== null) {
            if (chosen.length >= targetSources) break;
        } else {
            const { questionCount } = totalsOf(chosen);
            const sourcesMet = basic.evidenceRule === 'last_n_questions' || chosen.length >= targetSources;
            if (chosen.length > 0 && questionCount >= minQuestions && sourcesMet) break;
        }
        chosen.push(group);
    }

    const { questionCount } = totalsOf(chosen);
    const evidence = weightedTotals(chosen, settings);
    const practice = practiceTotals(options.skillpath, settings, { questionCount, resetTime });
    const weighted = { correct: evidence.correct + practice.correct, possible: evidence.possible + practice.possible };
    const percent = weighted.possible > 0
        ? Math.round((weighted.correct / weighted.possible) * 10000) / 100
        : 0;
    const status = statusForPercent(percent, bands);
    const sourcesShort = basic.evidenceRule !== 'last_n_questions' && viewSources === null
        && chosen.length < minSources;
    const belowFloor = questionCount < minQuestions || sourcesShort;
    const absentEarlyRead = absentFromLatestLive && basic.absentFromLive === 'early_read';
    const earlyRead = belowFloor || absentEarlyRead;

    const newestTime = Math.max(...chosen.map((group) => group.time));
    const ageMs = Math.max(0, now - newestTime);
    const ageDays = Math.floor(ageMs / DAY_MS);
    const ageWeeks = Math.floor(ageMs / WEEK_MS);
    const staleWeeks = Math.max(1, Number(basic.staleWeeks) || 4);

    return {
        state: earlyRead ? CELL_STATES.EARLY_READ : CELL_STATES.SCORED,
        // An early read is a hint: it leans toward a status but never starts
        // a support round on its own.
        status: earlyRead ? null : status,
        leaning: earlyRead ? status : null,
        percent,
        scale4: percentToScale4(percent, bands),
        questionsUsed: questionCount,
        questionsNeeded: Math.max(0, minQuestions - questionCount),
        sourcesUsed: chosen.length,
        sourcesRequested: targetSources,
        sourcesAvailable: groups.length,
        sourceIds: chosen.map((group) => ({ sourceType: group.sourceType, sourceId: group.sourceId })),
        ...(practice.answered > 0 ? { skillpath: { answered: practice.answered, right: practice.right } } : {}),
        absentFromLatestLive,
        newestDate: new Date(newestTime),
        ageDays,
        ageWeeks,
        stale: ageMs > staleWeeks * WEEK_MS,
        resetAt: resetTime !== null ? new Date(resetTime) : null
    };
};

/**
 * May this cell start a support round? Only a full score (not an early read)
 * at Not yet, worked out with the school's own source count, never the
 * teacher's view dropdown.
 */
export const canStartSupportRound = (cell) => (
    cell?.state === CELL_STATES.SCORED && cell.status === TEACHING_STATUSES.NOT_YET
);

/**
 * Class summary for one standard: "13 scored, 2 not counted", band counts and
 * the average 0-4 score of the scored students only.
 */
export const summarizeStandardCells = (cells = []) => {
    const list = Array.isArray(cells) ? cells : [];
    const scored = list.filter((cell) => cell?.state === CELL_STATES.SCORED);
    const counts = {
        scored: scored.length,
        earlyRead: list.filter((cell) => cell?.state === CELL_STATES.EARLY_READ).length,
        notCounted: list.filter((cell) => !cell || cell.state === CELL_STATES.NOT_COUNTED).length,
        notYet: 0,
        approaching: 0,
        meets: 0,
        exceeds: 0
    };
    for (const cell of scored) {
        if (cell.status === TEACHING_STATUSES.NOT_YET) counts.notYet += 1;
        if (cell.status === TEACHING_STATUSES.APPROACHING) counts.approaching += 1;
        if (cell.status === TEACHING_STATUSES.MEETS) counts.meets += 1;
        if (cell.status === TEACHING_STATUSES.EXCEEDS) counts.exceeds += 1;
    }
    const averageScale4 = scored.length > 0
        ? Math.floor((scored.reduce((sum, cell) => sum + cell.scale4, 0) / scored.length) * 100 + 1e-9) / 100
        : null;
    return { ...counts, averageScale4 };
};

export { EVIDENCE_SOURCE_KEYS };

// Why one row of evidence was left out before any choosing, in the same order
// countableRows checks it. null means the row can count.
const exclusionReason = (row, settings, resetTime) => {
    const { basic, advanced } = settings;
    if (timeOf(row.date) === null) return 'no_date';
    if (row.pending === true || row.status === 'pending') return 'pending';
    if (row.setAside === true) return 'set_aside';
    if (row.role === 'pre_check' && advanced.preChecks !== 'count') return 'pre_check';
    const key = evidenceSourceKey(row);
    if (basic.sources?.[key] === false) return 'source_off';
    const weight = finite(advanced.sourceWeights?.[key]) ?? 1;
    if (!(weight > 0)) return 'source_off';
    if (resetTime !== null && timeOf(row.date) < resetTime) return 'before_reset';
    return null;
};

const roundPercent = (correct, possible) => (possible > 0
    ? Math.round((correct / possible) * 10000) / 100
    : null);

/**
 * Every piece of evidence behind one student's cell, newest first: what it
 * was, when, how many it got right, and whether the score used it (and why
 * not when it did not). Takes the same arguments as scoreCell and returns
 * { cell, sources }. Display only: it never changes the score.
 */
export const explainScoreCell = (rows = [], resolvedSettings = {}, options = {}) => {
    const settings = withDefaults(resolvedSettings);
    const cell = scoreCell(rows, settings, options);
    const usedKeys = new Set((cell.sourceIds || []).map((source) => `${toId(source.sourceType)}:${toId(source.sourceId)}`));
    const resetTime = timeOf(options.resetAt);

    const groups = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        if (!row || row.sourceType === SKILLPATH_SOURCE_KEY) continue;
        if (options.standardId && toId(row.standardId) !== toId(options.standardId)) continue;
        const excluded = exclusionReason(row, settings, resetTime);
        const key = `${assessmentKey(row)}|${excluded || ''}`;
        if (!groups.has(key)) {
            groups.set(key, {
                sourceType: String(row.sourceType || ''),
                sourceId: toId(row.sourceId),
                sourceTitle: String(row.sourceTitle || ''),
                sourceKey: evidenceSourceKey(row),
                time: timeOf(row.date),
                excluded,
                correct: 0,
                possible: 0,
                questionCount: 0
            });
        }
        const group = groups.get(key);
        const time = timeOf(row.date);
        if (time !== null && (group.time === null || time > group.time)) group.time = time;
        if (!group.sourceTitle && row.sourceTitle) group.sourceTitle = String(row.sourceTitle);
        const points = pointsFor(row, settings);
        group.correct += points.correct;
        group.possible += points.possible;
        group.questionCount += points.questionCount;
    }

    const sources = [...groups.values()].map((group) => {
        const counted = !group.excluded
            && usedKeys.has(`${group.sourceType}:${group.sourceId}`);
        let reason = group.excluded;
        if (!reason && !counted) reason = group.possible > 0 ? 'beyond_sources' : 'no_points';
        return {
            sourceType: group.sourceType,
            sourceId: group.sourceId,
            sourceTitle: group.sourceTitle,
            sourceKey: group.sourceKey,
            date: group.time !== null ? new Date(group.time) : null,
            correct: Math.round(group.correct * 100) / 100,
            possible: Math.round(group.possible * 100) / 100,
            questionCount: group.questionCount,
            percent: roundPercent(group.correct, group.possible),
            counted,
            reason: counted ? null : reason
        };
    }).sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));

    return { cell, sources };
};
