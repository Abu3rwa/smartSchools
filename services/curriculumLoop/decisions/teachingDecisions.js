/**
 * Class decisions from the new scoring (Academic Excellence plan, Phase 5).
 *
 * Pure: takes the school-rule score cells for one standard (one per student)
 * and works out the class summary the decision queue and support rounds read.
 *
 * - Not yet (a full score, never an early read) -> support.
 * - Approaching -> extra practice; the next assessment picks them up.
 * - Meets and Exceeds -> move on.
 * - "On track" needs enough of the class scored: `coverageMinPercent` of the
 *   students, with no fixed student count so small classes are not blocked.
 * - The questions a Not yet group missed most are listed for display only;
 *   they never change who gets support.
 */

import { CELL_STATES, TEACHING_STATUSES } from './scoreCell.js';

const toId = (value) => (value === null || value === undefined ? '' : String(value));

export const DEFAULT_COVERAGE_MIN_PERCENT = 60;
export const MOST_MISSED_LIMIT = 5;

/**
 * Is enough of the class scored to call a standard on track?
 * `needed` is how many more students need a score.
 */
export const classCoverage = ({ scored = 0, total = 0, minPercent = DEFAULT_COVERAGE_MIN_PERCENT } = {}) => {
    const scoredCount = Math.max(0, Number(scored) || 0);
    const totalCount = Math.max(0, Number(total) || 0);
    const percent = Number.isFinite(Number(minPercent))
        ? Math.min(100, Math.max(1, Number(minPercent)))
        : DEFAULT_COVERAGE_MIN_PERCENT;
    const required = totalCount > 0 ? Math.ceil((totalCount * percent) / 100 - 1e-9) : 0;
    const needed = Math.max(0, required - scoredCount);
    return {
        scored: scoredCount,
        total: totalCount,
        minPercent: percent,
        required,
        needed,
        enough: totalCount > 0 && needed === 0
    };
};

/**
 * The questions the Not yet group missed most on this standard, from the
 * work each student's score actually used. Display only.
 *
 * entries: [{ studentId, cell, rows }] where cell is the internal score cell
 * (with sourceIds) and rows are that student's rows for the standard.
 */
export const groupMostMissed = (entries = [], { limit = MOST_MISSED_LIMIT } = {}) => {
    const stats = new Map();
    for (const entry of Array.isArray(entries) ? entries : []) {
        const used = new Set((entry?.cell?.sourceIds || [])
            .map((source) => `${source.sourceType}:${toId(source.sourceId)}`));
        if (used.size === 0) continue;
        for (const row of Array.isArray(entry.rows) ? entry.rows : []) {
            const sourceKey = `${row.sourceType}:${toId(row.sourceId)}`;
            if (!used.has(sourceKey)) continue;
            for (const question of Array.isArray(row.questions) ? row.questions : []) {
                const questionKey = toId(question?.questionKey).trim();
                if (!questionKey) continue;
                const key = `${sourceKey}:${questionKey}`;
                if (!stats.has(key)) {
                    stats.set(key, {
                        sourceType: row.sourceType,
                        sourceId: toId(row.sourceId),
                        sourceTitle: String(row.sourceTitle || ''),
                        questionKey,
                        questionNumber: Number.isFinite(Number(question.questionNumber))
                            ? Number(question.questionNumber)
                            : null,
                        questionText: String(question.questionText || '').slice(0, 200),
                        missedBy: new Set(),
                        answeredBy: new Set()
                    });
                }
                const stat = stats.get(key);
                stat.answeredBy.add(toId(entry.studentId));
                if (question.isCorrect !== true) stat.missedBy.add(toId(entry.studentId));
            }
        }
    }
    return [...stats.values()]
        .filter((stat) => stat.missedBy.size > 0)
        .map((stat) => ({
            sourceType: stat.sourceType,
            sourceId: stat.sourceId,
            sourceTitle: stat.sourceTitle,
            questionKey: stat.questionKey,
            questionNumber: stat.questionNumber,
            questionText: stat.questionText,
            missed: stat.missedBy.size,
            answered: stat.answeredBy.size
        }))
        .sort((a, b) => (
            (b.missed - a.missed)
            || ((b.missed / b.answered) - (a.missed / a.answered))
            || a.questionKey.localeCompare(b.questionKey)
        ))
        .slice(0, Math.max(0, limit));
};

/**
 * The class summary for one standard from the school-rule cells.
 * entries: [{ studentId, cell, rows }]
 */
export const teachingStandardSummary = (entries = [], { coverageMinPercent = DEFAULT_COVERAGE_MIN_PERCENT } = {}) => {
    const list = Array.isArray(entries) ? entries : [];
    const ids = {
        notYet: [],
        approaching: [],
        meets: [],
        exceeds: [],
        earlyRead: [],
        notCounted: []
    };
    for (const entry of list) {
        const studentId = toId(entry?.studentId);
        const cell = entry?.cell;
        if (!cell || cell.state === CELL_STATES.NOT_COUNTED) ids.notCounted.push(studentId);
        else if (cell.state === CELL_STATES.EARLY_READ) ids.earlyRead.push(studentId);
        else if (cell.status === TEACHING_STATUSES.NOT_YET) ids.notYet.push(studentId);
        else if (cell.status === TEACHING_STATUSES.APPROACHING) ids.approaching.push(studentId);
        else if (cell.status === TEACHING_STATUSES.EXCEEDS) ids.exceeds.push(studentId);
        else ids.meets.push(studentId);
    }
    const scored = ids.notYet.length + ids.approaching.length + ids.meets.length + ids.exceeds.length;
    const notYetSet = new Set(ids.notYet);
    const approachingSet = new Set(ids.approaching);
    return {
        counts: {
            notYet: ids.notYet.length,
            approaching: ids.approaching.length,
            meets: ids.meets.length,
            exceeds: ids.exceeds.length,
            earlyRead: ids.earlyRead.length,
            notCounted: ids.notCounted.length,
            scored
        },
        studentIds: ids,
        coverage: classCoverage({ scored, total: list.length, minPercent: coverageMinPercent }),
        mostMissed: groupMostMissed(list.filter((entry) => notYetSet.has(toId(entry?.studentId)))),
        approachingMostMissed: groupMostMissed(list.filter((entry) => approachingSet.has(toId(entry?.studentId))))
    };
};

export default teachingStandardSummary;
