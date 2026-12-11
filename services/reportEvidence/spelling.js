import SpellingSession from '../../models/SpellingSession.js';
import SpellingRetestItem from '../../models/SpellingRetestItem.js';
import { startOfDay, endOfDay, startOfDayInTimeZone, endOfDayInTimeZone } from './dateRange.js';

const wordKey = (attempt) => String(attempt.wordId);

const accuracyOf = (attempts) => {
    const scored = attempts.filter(a => !a.skipped);
    if (scored.length === 0) return null;
    const correct = scored.filter(a => a.correct).length;
    return Math.round((correct / scored.length) * 100);
};

const inRange = (value, rangeStart, rangeEnd) => {
    if (!value) return false;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return false;
    if (rangeStart && date < rangeStart) return false;
    if (rangeEnd && date > rangeEnd) return false;
    return true;
};

/**
 * Evidence collector for spelling.
 * Queries SpellingSession and SpellingRetestItem directly.
 */
export async function collect({ schoolId, studentId, startDate, endDate, timeZone }) {
    const sessionQuery = {
        school: schoolId,
        student: studentId,
        status: { $ne: 'abandoned' },
        'attempts.0': { $exists: true }
    };

    const dateFilter = {};
    if (startDate) dateFilter.$gte = timeZone ? startOfDayInTimeZone(startDate, timeZone) : startOfDay(startDate);
    if (endDate) dateFilter.$lte = timeZone ? endOfDayInTimeZone(endDate, timeZone) : endOfDay(endDate);
    if (Object.keys(dateFilter).length > 0) sessionQuery.startedAt = dateFilter;

    const [sessions, retestItems] = await Promise.all([
        SpellingSession.find(sessionQuery).sort({ startedAt: 1 }).lean(),
        SpellingRetestItem.find({
            school: schoolId,
            student: studentId
        }).lean()
    ]);

    if (sessions.length === 0) {
        return {
            source: 'spelling',
            available: false,
            recordCount: 0,
            metrics: {},
            facts: [],
            trend: 'insufficient_data'
        };
    }

    // A retest belongs to the period when it was flagged or resolved in it; an
    // old pending word is not evidence about this window.
    const rangeStart = startOfDay(startDate);
    const rangeEnd = endOfDay(endDate);
    const scopedRetests = retestItems.filter(item =>
        inRange(item.createdAt, rangeStart, rangeEnd) ||
        inRange(item.resolvedAt, rangeStart, rangeEnd)
    );

    const completedSessions = sessions.filter(s => s.status === 'completed');
    const allAttempts = sessions.flatMap(s => s.attempts || []);
    const correctCount = allAttempts.filter(a => a.correct && !a.skipped).length;
    const incorrectCount = allAttempts.filter(a => !a.correct && !a.skipped).length;
    const skippedCount = allAttempts.filter(a => a.skipped).length;
    const accuracy = accuracyOf(allAttempts);

    const pendingRetests = scopedRetests.filter(r => r.status === 'pending');
    const resolvedRetests = scopedRetests.filter(r =>
        r.status === 'resolved' || r.status === 'practice-mastered'
    );

    // Recovery uses the same word key on both sides: a word missed in a session
    // and later answered correctly on a retest.
    const missedAt = new Map();
    for (const attempt of allAttempts) {
        if (attempt.correct || attempt.skipped) continue;
        const key = wordKey(attempt);
        const at = new Date(attempt.answeredAt || 0).getTime();
        if (!missedAt.has(key) || at < missedAt.get(key)) missedAt.set(key, at);
    }
    const recoveredWords = new Set();
    for (const attempt of allAttempts) {
        if (!attempt.correct || !attempt.isRetest) continue;
        const key = wordKey(attempt);
        if (!missedAt.has(key)) continue;
        const at = new Date(attempt.answeredAt || 0).getTime();
        if (at >= missedAt.get(key)) recoveredWords.add(key);
    }

    const recoveryRate = missedAt.size > 0
        ? Math.round((recoveredWords.size / missedAt.size) * 100)
        : 0;

    const half = Math.floor(sessions.length / 2);
    const firstPct = accuracyOf(sessions.slice(0, half).flatMap(s => s.attempts || []));
    const secondPct = accuracyOf(sessions.slice(half).flatMap(s => s.attempts || []));

    let trend = 'insufficient_data';
    if (sessions.length >= 4 && firstPct !== null && secondPct !== null) {
        const diff = secondPct - firstPct;
        if (diff > 5) trend = 'improving';
        else if (diff < -5) trend = 'declining';
        else trend = 'stable';
    }

    const facts = [];
    facts.push(`Spelling sessions: ${sessions.length} total, ${completedSessions.length} completed.`);
    if (accuracy !== null) {
        facts.push(`Overall accuracy: ${accuracy}% (${correctCount} correct, ${incorrectCount} incorrect, ${skippedCount} skipped).`);
    }
    facts.push(`Unique words missed: ${missedAt.size}. Recovery rate: ${recoveryRate}%.`);
    facts.push(`Pending retests: ${pendingRetests.length}. Resolved: ${resolvedRetests.length}.`);

    return {
        source: 'spelling',
        available: true,
        recordCount: sessions.length,
        metrics: {
            totalSessions: sessions.length,
            completedSessions: completedSessions.length,
            accuracy,
            correctCount,
            incorrectCount,
            skippedCount,
            uniqueMissedWords: missedAt.size,
            pendingRetests: pendingRetests.length,
            resolvedRetests: resolvedRetests.length,
            recoveryRate
        },
        facts,
        trend
    };
}
