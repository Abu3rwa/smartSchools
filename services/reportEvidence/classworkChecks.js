import ClassworkSelfCheck from '../../models/ClassworkSelfCheck.js';
import ClassworkSelfCheckResponse from '../../models/ClassworkSelfCheckResponse.js';
import { computeClassworkScore } from '../classworkSelfCheckScore.js';
import { endOfDay, endOfDayInTimeZone, startOfDay, startOfDayInTimeZone } from './dateRange.js';

const MAX_LABELS = 3;

const rankLabels = (counts) =>
    [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_LABELS)
        .map(([label]) => label);

/**
 * Evidence collector for lesson checks (the classwork self-checks a teacher
 * opens during teaching). Only rule labels and marks leave the module; no
 * student text or names reach the prompt.
 */
export async function collect({ schoolId, studentId, startDate, endDate, classId, subjectId, timeZone }) {
    // Checks belong to a class; without one the query would mix classes.
    if (!classId) {
        throw new Error("Lesson checks need a class. Choose the student's class and try again.");
    }

    const checkQuery = {
        school: schoolId,
        class: classId
    };
    if (subjectId) checkQuery.subject = subjectId;

    const dateFilter = {};
    if (startDate) dateFilter.$gte = timeZone ? startOfDayInTimeZone(startDate, timeZone) : startOfDay(startDate);
    if (endDate) dateFilter.$lte = timeZone ? endOfDayInTimeZone(endDate, timeZone) : endOfDay(endDate);
    if (Object.keys(dateFilter).length > 0) checkQuery.date = dateFilter;

    const checks = await ClassworkSelfCheck.find(checkQuery).sort({ date: 1 }).lean();

    if (checks.length === 0) {
        return {
            source: 'classwork',
            available: false,
            recordCount: 0,
            metrics: {},
            facts: [],
            trend: 'insufficient_data'
        };
    }

    const responses = await ClassworkSelfCheckResponse.find({
        school: schoolId,
        student: studentId,
        check: { $in: checks.map(check => check._id) }
    }).lean();

    const responseByCheck = new Map(responses.map(response => [String(response.check), response]));

    const positiveCounts = new Map();
    const negativeCounts = new Map();
    const percentages = [];
    let scoreTotal = 0;
    let maxTotal = 0;

    for (const check of checks) {
        const response = responseByCheck.get(String(check._id));
        if (!response) continue;

        const { score, maxMarks, selectedRules } = computeClassworkScore({
            maxMarks: check.maxMarks,
            selectedRuleIds: response.selectedRuleIds,
            rules: check.rules
        });

        scoreTotal += score;
        maxTotal += maxMarks;
        if (maxMarks > 0) percentages.push((score / maxMarks) * 100);

        for (const rule of selectedRules) {
            const counts = rule.value > 0 ? positiveCounts : negativeCounts;
            counts.set(rule.label, (counts.get(rule.label) || 0) + 1);
        }
    }

    const submitted = percentages.length;
    const participationRate = Math.round((submitted / checks.length) * 100);
    const averageScorePct = maxTotal > 0 ? Math.round((scoreTotal / maxTotal) * 100) : null;

    let trend = 'insufficient_data';
    if (percentages.length >= 4) {
        const half = Math.floor(percentages.length / 2);
        const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
        const diff = mean(percentages.slice(half)) - mean(percentages.slice(0, half));
        if (diff > 5) trend = 'improving';
        else if (diff < -5) trend = 'declining';
        else trend = 'stable';
    }

    const facts = [];
    facts.push(`Completed lesson checks: ${submitted} of ${checks.length} (${participationRate}%).`);
    if (averageScorePct !== null) {
        facts.push(`Average lesson check score: ${averageScorePct}%.`);
    }
    const strengths = rankLabels(positiveCounts);
    if (strengths.length > 0) {
        facts.push(`Most often met: ${strengths.join('; ')}.`);
    }
    const focusAreas = rankLabels(negativeCounts);
    if (focusAreas.length > 0) {
        facts.push(`Most often marked for attention: ${focusAreas.join('; ')}.`);
    }

    return {
        source: 'classwork',
        available: true,
        recordCount: submitted,
        metrics: {
            checksRun: checks.length,
            checksSubmitted: submitted,
            participationRate,
            averageScorePct
        },
        facts,
        trend
    };
}
