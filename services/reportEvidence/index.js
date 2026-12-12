import * as gradesCollector from './grades.js';
import * as spellingCollector from './spelling.js';
import * as liveLessonsCollector from './liveLessons.js';
import * as standardsCollector from './standards.js';
import * as attendanceCollector from './attendance.js';
import * as homeworkCollector from './homework.js';
import * as behaviorCollector from './behavior.js';
import * as classworkChecksCollector from './classworkChecks.js';

const COLLECTORS = {
    grades: gradesCollector,
    spelling: spellingCollector,
    liveLessons: liveLessonsCollector,
    standards: standardsCollector,
    attendance: attendanceCollector,
    homework: homeworkCollector,
    behavior: behaviorCollector,
    classwork: classworkChecksCollector
};

const ALL_SOURCES = Object.keys(COLLECTORS);

// Sources that describe the whole child: they carry no subject dimension, so a
// subject-filtered report still shows them unscoped and the prompt has to say so.
const WHOLE_CHILD_SOURCES = ['attendance', 'behavior', 'spelling', 'liveLessons'];

// One slow collection must not hold the whole report hostage. After this the
// source is reported as failed, which the teacher can see and acknowledge.
export const COLLECTOR_TIMEOUT_MS = 10000;

export const withCollectorTimeout = (promise, source, timeoutMs = COLLECTOR_TIMEOUT_MS) => {
    let timer;
    const timeout = new Promise((resolve, reject) => {
        timer = setTimeout(() => {
            reject(new Error(`The ${source} source did not answer within ${Math.round(timeoutMs / 1000)} s.`));
        }, timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/**
 * Build the evidence pack for a student report.
 *
 * @param {object} params
 * @param {string} params.schoolId
 * @param {string} params.studentId
 * @param {string|Date} params.startDate
 * @param {string|Date} params.endDate
 * @param {string} [params.classId]
 * @param {string} [params.academicYear] — the school year the standards engine reads
 * @param {object} [params.school] — school settings (academic-year start month)
 * @param {string[]} [params.sources] — subset of ALL_SOURCES to run; omitted means all, an empty array means none
 * @returns {Promise<{
 *   results: Record<string, object>,
 *   availableSources: string[],
 *   noDataSources: string[],
 *   failedSources: string[],
 *   totalRecordCount: number,
 *   allFacts: string[],
 *   promptContext: string,
 *   durations: Record<string, number>
 * }>}
 */
export async function buildEvidencePack({
    schoolId,
    studentId,
    startDate,
    endDate,
    classId,
    subjectId,
    academicYear,
    school,
    sources,
    timeZone
}) {
    // Omitted sources mean "all"; an explicit empty selection means "none" and
    // must never silently re-enable data the teacher deliberately turned off.
    const requestedSources = sources === undefined ? ALL_SOURCES : sources;
    const sourcesToRun = (Array.isArray(requestedSources) ? requestedSources : [])
        .filter(s => COLLECTORS[s]);

    const results = {};
    const durations = {};
    const settled = await Promise.allSettled(
        sourcesToRun.map(async (source) => {
            const collector = COLLECTORS[source];
            const startedAt = Date.now();
            try {
                const result = await withCollectorTimeout(
                    collector.collect({
                        schoolId,
                        studentId,
                        startDate,
                        endDate,
                        classId,
                        subjectId,
                        academicYear,
                        school,
                        timeZone
                    }),
                    source
                );
                durations[source] = Date.now() - startedAt;
                return { source, result };
            } catch (error) {
                durations[source] = Date.now() - startedAt;
                throw error;
            }
        })
    );

    for (const outcome of settled) {
        if (outcome.status === 'fulfilled' && outcome.value) {
            const { source, result } = outcome.value;
            results[source] = {
                ...result,
                // A collector that ran but found nothing is a different fact from
                // one that could not run; the teacher needs to tell them apart.
                status: result.available ? 'ok' : 'no_data'
            };
        } else if (outcome.status === 'rejected') {
            const failedSource = sourcesToRun[settled.indexOf(outcome)];
            results[failedSource] = {
                source: failedSource,
                available: false,
                status: 'failed',
                recordCount: 0,
                metrics: {},
                facts: [],
                trend: 'insufficient_data',
                error: outcome.reason?.message || 'Unknown error'
            };
        }
    }

    const availableSources = Object.entries(results)
        .filter(([, r]) => r.status === 'ok')
        .map(([name]) => name);

    const noDataSources = Object.entries(results)
        .filter(([, r]) => r.status === 'no_data')
        .map(([name]) => name);

    const failedSources = Object.entries(results)
        .filter(([, r]) => r.status === 'failed')
        .map(([name]) => name);

    const totalRecordCount = Object.values(results)
        .reduce((sum, r) => sum + (r.recordCount || 0), 0);

    const allFacts = [];
    for (const source of sourcesToRun) {
        const result = results[source];
        if (!result || !result.available) continue;
        const label = sourceLabel(source);
        allFacts.push(`--- ${label} ---`);
        for (const fact of result.facts) {
            allFacts.push(fact);
        }
    }

    const promptContext = buildPromptContext(results, availableSources, {
        subjectScoped: Boolean(subjectId),
        wholeChildSources: WHOLE_CHILD_SOURCES.filter(s => sourcesToRun.includes(s))
    });

    return {
        results,
        availableSources,
        noDataSources,
        failedSources,
        totalRecordCount,
        allFacts,
        promptContext,
        // Server-side only: feeds the structured generation log, never the
        // response or the draft snapshot.
        durations
    };
}

function sourceLabel(source) {
    const labels = {
        grades: 'Academic Grades',
        spelling: 'Spelling Practice',
        liveLessons: 'Live Session Participation',
        classwork: 'Lesson Checks',
        standards: 'Standards Mastery',
        attendance: 'Attendance',
        homework: 'Homework Completion',
        behavior: 'Behavior'
    };
    return labels[source] || source;
}

function buildPromptContext(results, availableSources, { subjectScoped = false, wholeChildSources = [] } = {}) {
    if (availableSources.length === 0) return '';

    const lines = [];
    lines.push('EVIDENCE PACK — verified data from the school system:');
    if (subjectScoped && wholeChildSources.length > 0) {
        lines.push(
            `This report is scoped to one subject. ${wholeChildSources.map(sourceLabel).join(', ')} ` +
            'cover the whole child and are NOT limited to that subject — never present them as subject results.'
        );
    }
    lines.push('');

    for (const source of availableSources) {
        const r = results[source];
        if (!r) continue;
        lines.push(`[${sourceLabel(source)}]`);
        lines.push(`Records: ${r.recordCount} | Trend: ${r.trend}`);
        if (r.metrics && Object.keys(r.metrics).length > 0) {
            const metricLines = formatMetrics(r.metrics);
            if (metricLines) lines.push(metricLines);
        }
        for (const fact of r.facts) {
            lines.push(`- ${fact}`);
        }
        lines.push('');
    }

    return lines.join('\n');
}

function formatMetrics(metrics) {
    const skip = new Set(['bySubject', 'byType', 'byStandard', 'byStatus']);
    const parts = [];
    for (const [key, value] of Object.entries(metrics)) {
        if (skip.has(key)) continue;
        if (typeof value === 'number') {
            parts.push(`${key}: ${value}`);
        } else if (typeof value === 'boolean') {
            parts.push(`${key}: ${value ? 'yes' : 'no'}`);
        }
    }
    return parts.length > 0 ? parts.join(' | ') : '';
}

export { ALL_SOURCES, COLLECTORS };
