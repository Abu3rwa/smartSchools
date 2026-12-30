const DEFAULT_MASTERY_THRESHOLD = 80;
const MASTERY_SCALE4 = 3;
const RUBRIC_TOP = 4;

const POLICY_DEFAULTS = {
    levelCount: 4,
    meetsPercent: 80,
    developingPercent: 50,
    aggregation: 'latest',
    latestWeight: 0.65,
    consistencyLevelJump: 2
};

const rowTime = (row) => {
    const time = new Date(row?.date || 0).getTime();
    return Number.isNaN(time) ? 0 : time;
};

const toFinite = (value, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
};

const thresholdFor = (standard = {}) => toFinite(standard.masteryThreshold, DEFAULT_MASTERY_THRESHOLD);

const pointsOf = (row) => {
    const points = Number(row?.scoredPoints);
    return Number.isFinite(points) && points >= 1 ? points : 1;
};

const occasionKeyOf = (row) => {
    if (row?.occasionDate) return String(row.occasionDate);
    const time = rowTime(row);
    return time > 0 ? new Date(time).toISOString().slice(0, 10) : 'unknown';
};

const rowsForStandard = (evidenceRows, standard) => {
    const standardId = String(standard?.id || standard?.standardId || '');
    return (Array.isArray(evidenceRows) ? evidenceRows : [])
        .filter((row) => !standardId || String(row?.standardId) === standardId)
        .sort((a, b) => rowTime(b) - rowTime(a));
};

const countOccasions = (rows) => new Set(rows.map(occasionKeyOf)).size;

/**
 * Current status for teaching (A4). Uses evidence of every purpose; the latest
 * row against the standard's own threshold decides. Any scored evidence is
 * enough, so a low score always reads as not_yet. The stored sufficiency
 * settings are no longer read.
 *
 * `passedAt` is the date of the result that finished this student's support.
 * That result already met the school's own cut, so nothing up to it can say
 * "not yet"; newer work is judged as usual.
 */
export const currentStatusFor = ({ evidenceRows = [], standard = {}, passedAt = null } = {}) => {
    const rows = rowsForStandard(evidenceRows, standard);

    if (rows.length === 0) {
        return { status: 'no_evidence', basis: null, scoredPoints: 0, occasions: 0, evidenceCount: 0 };
    }

    const latest = rows[0];
    const scoredPoints = rows.reduce((sum, row) => sum + pointsOf(row), 0);
    const occasions = countOccasions(rows);

    const scale4 = latest.scale4 === null || latest.scale4 === undefined ? null : Number(latest.scale4);
    const percent = Number(latest.percent);
    // Only a teacher quick score is a 0–4 judgement. A standards test's 0–4
    // value is its percent ÷ 25, so a 75% test must not read as Met while its
    // reported level is Developing.
    const judgedOnScale = latest.sourceType !== 'standards_test' || !Number.isFinite(percent);
    const passed = passedAt !== null && rowTime(latest) <= new Date(passedAt).getTime();
    const met = passed || (judgedOnScale && scale4 !== null && scale4 >= MASTERY_SCALE4)
        || (Number.isFinite(percent) && percent >= thresholdFor(standard));

    const status = met ? 'met' : 'not_yet';

    return {
        status,
        basis: latest,
        scoredPoints,
        occasions,
        evidenceCount: rows.length,
        latestMet: met
    };
};

const policyValue = (policy) => {
    const base = POLICY_DEFAULTS;
    const count = toFinite(policy?.levelCount, base.levelCount);
    const meets = toFinite(policy?.meetsPercent, base.meetsPercent);
    let developing = toFinite(policy?.developingPercent, base.developingPercent);
    if (developing >= meets) developing = meets - 1;

    return {
        levelCount: Math.max(3, Math.min(5, Math.round(count))),
        meetsPercent: meets,
        developingPercent: developing,
        aggregation: ['latest', 'decaying_average', 'median_last_3'].includes(policy?.aggregation)
            ? policy.aggregation
            : base.aggregation,
        latestWeight: Math.max(0.5, Math.min(0.8, toFinite(policy?.latestWeight, base.latestWeight))),
        consistencyLevelJump: Math.max(1, toFinite(policy?.consistencyLevelJump, base.consistencyLevelJump)),
        reassessmentScoring: ['latest', 'highest_of_last_two'].includes(policy?.reassessment?.scoring)
            ? policy.reassessment.scoring
            : 'latest'
    };
};

// The "Meets" anchor: 3 on a 3- or 4-level scale, 4 on a 5-level scale.
export const meetsAnchor = (levelCount) => (levelCount === 5 ? 4 : 3);

/**
 * Map a percent (and optional rubric score) to a level on the configured scale.
 * Level 1 below the developing cut; the developing band split evenly up to the
 * Meets anchor; the top level only with rubric level 4 / extension evidence.
 * Computed from unrounded values, so 79.6 % is never rounded up to Meets.
 */
export const levelForPercent = (percent, { scale4 = null, policy } = {}) => {
    const resolved = policyValue(policy);
    const anchor = meetsAnchor(resolved.levelCount);
    const top = resolved.levelCount;

    if (!Number.isFinite(percent)) return null;
    if (percent < resolved.developingPercent) return 1;
    if (percent >= resolved.meetsPercent) {
        const rubricTop = scale4 !== null && Number(scale4) >= RUBRIC_TOP;
        return rubricTop && top > anchor ? top : anchor;
    }

    // Developing band [developingPercent, meetsPercent) into anchor-2 sub-bands.
    const bands = Math.max(1, anchor - 2);
    const span = resolved.meetsPercent - resolved.developingPercent;
    const within = span > 0 ? (percent - resolved.developingPercent) / span : 0;
    const sub = Math.min(bands - 1, Math.floor(within * bands));
    return 2 + sub;
};

/** Is this level at Meets or above on the school's own scale? */
export const isMeetsLevel = (level, policy) => (
    Number.isFinite(level) && level >= meetsAnchor(policyValue(policy).levelCount)
);

const percentOf = (row) => {
    const value = Number(row?.percent);
    return Number.isFinite(value) ? value : null;
};

const scale4Of = (rows) => {
    const values = rows
        .map((row) => (row?.scale4 === null || row?.scale4 === undefined ? null : Number(row.scale4)))
        .filter((value) => value !== null && Number.isFinite(value));
    return values.length > 0 ? Math.max(...values) : null;
};

// One occasion = one calendar day; its percent weights items by scored points.
const buildOccasions = (rows) => {
    const groups = new Map();
    for (const row of rows) {
        const key = occasionKeyOf(row);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    }

    return [...groups.entries()]
        .map(([key, occasionRows]) => {
            const weighted = occasionRows.reduce((acc, row) => {
                const percent = percentOf(row);
                if (percent === null) return acc;
                const points = pointsOf(row);
                return { weighted: acc.weighted + percent * points, points: acc.points + points };
            }, { weighted: 0, points: 0 });
            const percent = weighted.points > 0 ? weighted.weighted / weighted.points : null;
            return {
                key,
                percent,
                scale4: scale4Of(occasionRows),
                points: occasionRows.reduce((sum, row) => sum + pointsOf(row), 0),
                rows: occasionRows,
                latestRow: occasionRows.slice().sort((a, b) => rowTime(b) - rowTime(a))[0]
            };
        })
        .filter((occasion) => occasion.percent !== null)
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
};

const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};

const aggregatePercent = (occasions, resolved) => {
    const percents = occasions.map((occasion) => occasion.percent);
    if (resolved.aggregation === 'median_last_3') {
        return median(percents.slice(-3));
    }
    if (resolved.aggregation === 'decaying_average') {
        const weight = resolved.latestWeight;
        return percents.reduce((acc, percent) => (acc === null ? percent : acc * (1 - weight) + percent * weight), null);
    }
    // Latest occasion, or the better of the last two when reassessment scoring
    // is set to highest_of_last_two.
    if (resolved.reassessmentScoring === 'highest_of_last_two' && percents.length >= 2) {
        return Math.max(percents[percents.length - 1], percents[percents.length - 2]);
    }
    return percents[percents.length - 1];
};

// Which occasions aggregatePercent() read, so the teacher sees the same work.
const occasionsUsed = (occasions, resolved) => {
    if (resolved.aggregation === 'median_last_3') return { method: 'median_last_3', used: occasions.slice(-3) };
    if (resolved.aggregation === 'decaying_average') return { method: 'decaying_average', used: occasions };
    const latest = occasions[occasions.length - 1];
    if (resolved.reassessmentScoring === 'highest_of_last_two' && occasions.length >= 2) {
        const previous = occasions[occasions.length - 2];
        return { method: 'highest_of_last_two', used: [previous.percent > latest.percent ? previous : latest] };
    }
    return { method: 'latest', used: [latest] };
};

const reportDetail = (rows) => {
    let correct = 0;
    let total = 0;
    let unitemised = false;
    const sources = new Map();
    for (const row of [...rows].sort((a, b) => rowTime(b) - rowTime(a))) {
        const questions = Array.isArray(row.questions) ? row.questions : [];
        if (questions.length === 0) unitemised = true;
        correct += questions.filter((question) => question?.isCorrect === true).length;
        total += questions.length;
        const key = `${row.sourceType || ''}:${row.sourceId || row.sourceTitle || ''}`;
        if (!sources.has(key)) {
            sources.set(key, { title: row.sourceTitle || '', sourceType: row.sourceType || null, date: row.date || null });
        }
    }
    const teacherScores = rows.filter((row) => row.sourceType === 'teacher_check').length;
    return {
        correct,
        total,
        unitemised,
        sources: [...sources.values()],
        teacherScoreOnly: teacherScores === rows.length,
        includesTeacherScore: teacherScores > 0
    };
};

// A teacher quick score is a 0–4 level judgement, not an accuracy. Its stored
// percent (score × 25) would put a 3 below the Meets cut, so the reported level
// places it on the school's own cuts: 2 is Developing, 3 Meets, 4 the top
// level. Below 2 the stored percent is already under every Developing cut.
const reportingRow = (row, resolved) => {
    if (row?.sourceType !== 'teacher_check') return row;
    if (row.scale4 === null || row.scale4 === undefined) return row;
    const scale4 = Number(row.scale4);
    if (!Number.isFinite(scale4) || scale4 < 2) return row;
    if (scale4 >= RUBRIC_TOP) return { ...row, percent: 100 };
    if (scale4 >= MASTERY_SCALE4) return { ...row, percent: resolved.meetsPercent };
    return { ...row, percent: resolved.developingPercent };
};

/**
 * Year-level evidence: the only rows that may set a reported level. Live
 * answers marked "teaching status only" count toward the current status but
 * must never feed the reported level (Q10).
 */
export const countsForReport = (row) => row?.purpose === 'summative' && row?.teachingOnly !== true;

/**
 * Reported level for a student × standard from summative evidence only.
 * Returns level null when there is no summative evidence. One summative
 * assessment is enough, so `provisional` is always false; the field stays for
 * existing consumers. `needsConfirmation` marks a jump of the configured size
 * from the previous summative occasion.
 */
export const reportedLevelFor = ({ evidenceRows = [], standard = {}, policy = {} } = {}) => {
    const resolved = policyValue(policy);
    const rows = rowsForStandard(evidenceRows, standard)
        .filter(countsForReport)
        .map((row) => reportingRow(row, resolved));

    if (rows.length === 0) {
        return {
            level: null,
            provisional: false,
            needsConfirmation: false,
            scoredPoints: 0,
            occasions: 0,
            basis: null
        };
    }

    const occasions = buildOccasions(rows);
    if (occasions.length === 0) {
        return {
            level: null,
            provisional: false,
            needsConfirmation: false,
            scoredPoints: 0,
            occasions: 0,
            basis: null
        };
    }

    const scoredPoints = rows.reduce((sum, row) => sum + pointsOf(row), 0);
    const latest = occasions[occasions.length - 1];
    const aggregate = aggregatePercent(occasions, resolved);
    const level = levelForPercent(aggregate, { scale4: latest.scale4, policy });

    let needsConfirmation = false;
    if (occasions.length >= 2) {
        const previous = occasions[occasions.length - 2];
        const previousLevel = levelForPercent(previous.percent, { scale4: previous.scale4, policy });
        if (previousLevel !== null && level !== null && Math.abs(level - previousLevel) >= resolved.consistencyLevelJump) {
            needsConfirmation = true;
        }
    }

    const { method, used } = occasionsUsed(occasions, resolved);

    return {
        level,
        provisional: false,
        needsConfirmation,
        scoredPoints,
        occasions: occasions.length,
        basis: {
            // Cut, not rounded: 79.996 must not read as 80 beside a level below Meets.
            percent: Math.floor(aggregate * 100 + 1e-6) / 100,
            scale4: latest.scale4,
            date: latest.latestRow?.date || null,
            sourceTitle: latest.latestRow?.sourceTitle || '',
            precision: latest.latestRow?.precision || null,
            aggregation: resolved.aggregation,
            method,
            ...reportDetail(used.flatMap((occasion) => occasion.rows))
        }
    };
};

export default currentStatusFor;
