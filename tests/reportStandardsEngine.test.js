import test from 'node:test';
import assert from 'node:assert/strict';

import { createStandardsCollector } from '../services/reportEvidence/standards.js';
import { summarizeEvidence } from '../services/advancedReportEvidenceStage.js';
import { createCollectUnitEvidence } from '../services/curriculumLoop/evidence/collectUnitEvidence.js';
import { currentStatusFor } from '../services/curriculumLoop/decisions/standardLevelPolicy.js';

const SCHOOL = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const STUDENT = 'eeeeeeeeeeeeeeeeeeeeeeee';
const CLASS = 'ffffffffffffffffffffffff';
const SUBJECT = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const SUBJECT_ARTS = 'cccccccccccccccccccccccc';
const STANDARD_1 = '111111111111111111111111';
const STANDARD_2 = '222222222222222222222222';

const baseParams = {
    schoolId: SCHOOL,
    studentId: STUDENT,
    classId: CLASS,
    academicYear: '2026-2027',
    startDate: new Date('2026-11-01'),
    endDate: new Date('2026-11-30')
};

const policy = {
    sufficiency: { instructionalMinPoints: 3, reportedMinPoints: 6, reportedMinOccasions: 2 }
};

const standardsOf = (subject = SUBJECT) => [
    { _id: STANDARD_1, id: STANDARD_1, code: '5.RL.1', name: 'Quote accurately', masteryThreshold: 80, subject },
    { _id: STANDARD_2, id: STANDARD_2, code: '5.RL.2', name: 'Determine theme', masteryThreshold: 80, subject }
];

const row = (standardId, percent, date, overrides = {}) => ({
    studentId: STUDENT,
    standardId,
    percent,
    scale4: 4,
    date,
    scoredPoints: 1,
    occasionDate: date ? new Date(date).toISOString().slice(0, 10) : null,
    sourceType: 'standards_test',
    sourceId: 'source-1',
    ...overrides
});

const subjectNames = async ({ subjectIds }) => subjectIds.map((id) => ({
    _id: id,
    name: String(id) === SUBJECT_ARTS ? 'Social Studies' : 'Reading'
}));

const collectorWith = ({ standards = standardsOf(), rows = [], subjectIds = [SUBJECT] } = {}) => {
    const loads = [];
    const collector = createStandardsCollector({
        standardsLoader: async ({ subjectId }) => standards.filter((standard) => String(standard.subject) === String(subjectId)),
        subjectResolver: async () => subjectIds,
        subjectNameLoader: subjectNames,
        evidenceLoader: async (payload) => {
            loads.push(payload);
            return { rows, students: [] };
        },
        policyLoader: async () => policy
    });
    return { collector, loads };
};

/* ------------------------------------------------------------------ */
/* D4 — levels and counts are the engine's own numbers                 */
/* ------------------------------------------------------------------ */

test('report standards counts equal the level policy run on the same evidence rows', async () => {
    const standards = standardsOf();
    const rows = [
        row(STANDARD_1, 90, new Date('2026-11-03')),
        row(STANDARD_1, 90, new Date('2026-11-04')),
        row(STANDARD_1, 90, new Date('2026-11-05')),
        row(STANDARD_2, 40, new Date('2026-11-06'), { scale4: 2 }),
        row(STANDARD_2, 40, new Date('2026-11-07'), { scale4: 2 }),
        row(STANDARD_2, 40, new Date('2026-11-08'), { scale4: 2 })
    ];
    const { collector } = collectorWith({ standards, rows });

    const result = await collector.collect(baseParams);

    const expected = standards.map((standard) => currentStatusFor({
        evidenceRows: rows,
        standard: { id: String(standard.id), masteryThreshold: standard.masteryThreshold },
        policy
    }));
    const expectedMastered = expected.filter((entry) => entry.status === 'met').length;
    const expectedNotYet = expected.filter((entry) => entry.status === 'not_yet').length;

    assert.equal(result.metrics.totalStandards, 2);
    assert.equal(result.metrics.masteredCount, expectedMastered);
    assert.equal(result.metrics.needsReviewCount, expectedNotYet);
    assert.equal(result.metrics.masteredCount, 1);
    assert.equal(result.metrics.needsReviewCount, 1);
    assert.match(result.facts.join(' '), /Mastered: 1/);
    assert.match(result.facts.join(' '), /Still working on: 1/);
});

test('one scored answer counts toward mastery and the report has no not-enough line', async () => {
    const standards = standardsOf();
    const rows = [row(STANDARD_1, 100, new Date('2026-11-03'), { scoredPoints: 1 })];
    const { collector } = collectorWith({ standards, rows });

    const result = await collector.collect(baseParams);

    const expected = currentStatusFor({
        evidenceRows: rows,
        standard: { id: STANDARD_1, masteryThreshold: 80 },
        policy
    });
    assert.equal(expected.status, 'met');
    assert.equal(result.metrics.totalStandards, 1);
    assert.equal(result.metrics.masteredCount, 1);
    assert.equal(result.metrics.needsReviewCount, 0);
    assert.equal(result.metrics.insufficientCount, 0);
    assert.doesNotMatch(result.facts.join(' '), /Not enough answers/);
});

/* ------------------------------------------------------------------ */
/* D4 — period figures and honest disclosures                          */
/* ------------------------------------------------------------------ */

test('undated answers stay out of the period average and are disclosed', async () => {
    const rows = [
        row(STANDARD_1, 80, new Date('2026-11-04')),
        row(STANDARD_1, 60, new Date('2026-11-06')),
        row(STANDARD_1, 10, null, { scoredPoints: 1, occasionDate: null })
    ];
    const { collector } = collectorWith({ rows });

    const result = await collector.collect(baseParams);

    assert.equal(result.metrics.overallPct, 70);
    assert.equal(result.metrics.undatedEntries, 1);
    assert.equal(result.metrics.practiceEntries, 2);
    assert.ok(result.facts.some((fact) => /undated/i.test(fact)), 'the excluded answer must be stated');
});

test('answers outside the report period are not counted as period work', async () => {
    const rows = [
        row(STANDARD_1, 90, new Date('2026-10-01'), { scoredPoints: 3 }),
        row(STANDARD_1, 80, new Date('2026-11-04'), { scoredPoints: 3 })
    ];
    const { collector } = collectorWith({ rows });

    const result = await collector.collect(baseParams);

    assert.equal(result.metrics.practiceEntries, 1);
    assert.equal(result.metrics.overallPct, 80);
    // The level itself is all-time, exactly like the Academic Excellence screen.
    assert.equal(result.metrics.masteredCount, 1);
});

/* ------------------------------------------------------------------ */
/* D4 — the engine's filtering (set-aside) applies to the report       */
/* ------------------------------------------------------------------ */

test('an answer set aside by the teacher is excluded from the report numbers', async () => {
    const answerRow = row(STANDARD_1, 100, new Date('2026-11-03'));
    const engine = createCollectUnitEvidence({
        testSource: { collect: async () => ({ rows: [answerRow], sources: [] }) },
        practiceSource: { collect: async () => ({ rows: [], sources: [] }) },
        quizSource: { collect: async () => ({ rows: [], sources: [] }) },
        formSource: { collect: async () => ({ rows: [], sources: [] }) },
        inAppQuizSource: { collect: async () => ({ rows: [], sources: [] }) },
        liveLessonSource: { collect: async () => ({ rows: [], sources: [] }) },
        readingLessonSource: { collect: async () => ({ rows: [], sources: [] }) },
        teacherCheckSource: { collect: async () => ({ rows: [], sources: [] }) },
        loadRoster: async () => [{ _id: STUDENT, firstName: 'Pupil', lastName: 'One' }],
        evidenceSettingsLoader: async () => ({}),
        models: {
            CurriculumUnitAssessment: { find: () => ({ select: () => ({ lean: async () => [] }) }) },
            StandardEvidenceSetAside: {
                find: () => ({
                    select: () => ({
                        lean: async () => [{
                            student: STUDENT,
                            standard: STANDARD_1,
                            sourceType: answerRow.sourceType,
                            sourceId: answerRow.sourceId
                        }]
                    })
                })
            }
        }
    });
    const collector = createStandardsCollector({
        standardsLoader: async () => standardsOf(),
        subjectResolver: async () => [SUBJECT],
        subjectNameLoader: subjectNames,
        evidenceLoader: engine.collectUnitEvidence,
        policyLoader: async () => policy
    });

    const result = await collector.collect(baseParams);

    assert.equal(result.available, false, 'the only answer was set aside, so no standard carries evidence');
    assert.equal(result.metrics.practiceEntries, undefined);
});

test('a teacher quick check is ordinary evidence in the report, like on the screen', async () => {
    const checkRow = row(STANDARD_1, 100, new Date('2026-11-03'), {
        scale4: 4,
        scoredPoints: 3,
        sourceType: 'teacher_check',
        sourceId: 'check-1'
    });
    const engine = createCollectUnitEvidence({
        testSource: { collect: async () => ({ rows: [], sources: [] }) },
        practiceSource: { collect: async () => ({ rows: [], sources: [] }) },
        quizSource: { collect: async () => ({ rows: [], sources: [] }) },
        formSource: { collect: async () => ({ rows: [], sources: [] }) },
        inAppQuizSource: { collect: async () => ({ rows: [], sources: [] }) },
        liveLessonSource: { collect: async () => ({ rows: [], sources: [] }) },
        readingLessonSource: { collect: async () => ({ rows: [], sources: [] }) },
        teacherCheckSource: { collect: async () => ({ rows: [checkRow], sources: [] }) },
        loadRoster: async () => [{ _id: STUDENT, firstName: 'Pupil', lastName: 'One' }],
        evidenceSettingsLoader: async () => ({}),
        models: {
            CurriculumUnitAssessment: { find: () => ({ select: () => ({ lean: async () => [] }) }) },
            StandardEvidenceSetAside: { find: () => ({ select: () => ({ lean: async () => [] }) }) }
        }
    });
    const collector = createStandardsCollector({
        standardsLoader: async () => standardsOf(),
        subjectResolver: async () => [SUBJECT],
        subjectNameLoader: subjectNames,
        evidenceLoader: engine.collectUnitEvidence,
        policyLoader: async () => policy
    });

    const result = await collector.collect(baseParams);

    assert.equal(result.available, true);
    assert.equal(result.metrics.masteredCount, 1);
});

/* ------------------------------------------------------------------ */
/* D4 — subject-less reports read every mapped subject                 */
/* ------------------------------------------------------------------ */

test('a report with no subject reads each mapped subject and merges the standards', async () => {
    const standards = [
        ...standardsOf(SUBJECT),
        { _id: '333333333333333333333333', id: '333333333333333333333333', code: '5.RI.1', name: 'Explain', masteryThreshold: 80, subject: SUBJECT_ARTS }
    ];
    const rows = [
        row(STANDARD_1, 90, new Date('2026-11-03')),
        row('333333333333333333333333', 90, new Date('2026-11-04'), { sourceId: 'source-arts' })
    ];
    const { collector, loads } = collectorWith({
        standards,
        rows,
        subjectIds: [SUBJECT, SUBJECT_ARTS]
    });

    const result = await collector.collect({ ...baseParams, subjectId: undefined });

    assert.equal(loads.length, 2, 'one evidence read per mapped subject');
    assert.equal(result.metrics.totalStandards, 2);
    assert.match(result.facts.join(' '), /Subjects covered: Reading/);
});

/* ------------------------------------------------------------------ */
/* D4 — the sources check keeps the same readable state                */
/* ------------------------------------------------------------------ */

test('the report sources check still reports the standards count and measured figures', () => {
    const summary = summarizeEvidence({
        availableSources: ['standards'],
        noDataSources: [],
        failedSources: [],
        totalRecordCount: 5,
        results: {
            standards: {
                available: true,
                status: 'ok',
                recordCount: 5,
                trend: 'stable',
                metrics: {
                    totalStandards: 2,
                    masteredCount: 1,
                    needsReviewCount: 1,
                    overallPct: 70,
                    byStandard: {}
                }
            }
        }
    });

    assert.deepEqual(summary.sources.standards.metrics, {
        overallPct: 70,
        masteredCount: 1,
        totalStandards: 2
    });
    assert.equal(summary.sources.standards.status, 'ok');
    assert.equal(summary.sources.standards.error, null);
});
