import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';

import { createUnitResultsService } from '../services/curriculumLoop/unitResultsService.js';
import { createCollectUnitEvidence } from '../services/curriculumLoop/evidence/collectUnitEvidence.js';

const STUDENT_COUNT = 30;
const STANDARD_COUNT = 3;
const ASSESSMENT_COUNT = 12;
const TIME_BUDGET_MS = 1000;

const students = Array.from({ length: STUDENT_COUNT }, (_, index) => ({
    id: `student-${String(index + 1).padStart(2, '0')}`,
    name: `Student ${index + 1}`
}));

const standards = Array.from({ length: STANDARD_COUNT }, (_, index) => ({
    id: `standard-${index + 1}`,
    code: `5.NF.${index + 1}`,
    name: `Standard ${index + 1}`,
    isPriority: index === 0
}));

const dayFor = (assessment) => {
    const date = new Date('2026-09-07T00:00:00.000Z');
    date.setUTCDate(date.getUTCDate() + assessment * 7);
    return date;
};

const evidenceRows = [];
for (const student of students) {
    for (const standard of standards) {
        for (let assessment = 0; assessment < ASSESSMENT_COUNT; assessment += 1) {
            const percent = 40 + ((student.id.charCodeAt(9) * 7 + assessment * 13 + standard.id.charCodeAt(9)) % 60);
            const date = dayFor(assessment);
            evidenceRows.push({
                studentId: student.id,
                standardId: standard.id,
                percent,
                scale4: null,
                date: date.toISOString(),
                occasionDate: date.toISOString().slice(0, 10),
                sourceTitle: `Assessment ${assessment + 1}`,
                precision: 'question',
                purpose: 'summative',
                scoredPoints: 2,
                questions: [
                    { questionKey: `Q1-${assessment}`, isCorrect: percent >= 80, chosenOption: 'A' },
                    { questionKey: `Q2-${assessment}`, isCorrect: percent >= 60, chosenOption: 'B' }
                ]
            });
        }
    }
}

const unit = {
    unitKey: 'unit-perf',
    title: 'Performance unit',
    items: standards.map((standard, index) => ({
        startWeek: 1 + index,
        endWeek: 2 + index,
        standards: [{
            standardId: standard.id,
            code: standard.code,
            title: standard.name,
            isPriority: standard.isPriority
        }]
    }))
};

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

test('unit results keep 30 students x 3 standards x 12 assessments under one second', async () => {
    const calls = {
        loadUnit: 0,
        standards: 0,
        evidence: 0,
        settings: 0,
        policy: 0,
        overrides: 0,
        flags: 0
    };

    const service = createUnitResultsService({
        teachingStatusLoader: async () => null,
        models: {
            Standard: {
                find: () => {
                    calls.standards += 1;
                    return chain(standards.map((standard) => ({ _id: standard.id, masteryThreshold: 80 })));
                }
            }
        },
        loadUnit: async () => {
            calls.loadUnit += 1;
            return { map: { academicYear: '2026-2027' }, unit };
        },
        evidenceLoader: async () => {
            calls.evidence += 1;
            return { students, rows: evidenceRows, sources: [] };
        },
        settingsLoader: async () => {
            calls.settings += 1;
            return { wholeClassPercent: 50, individualMaxStudents: 3 };
        },
        policyLoader: async () => {
            calls.policy += 1;
            return {};
        },
        overrideLoader: async () => {
            calls.overrides += 1;
            return new Map();
        },
        flagsLoader: async () => {
            calls.flags += 1;
            return new Map();
        }
    });

    const started = performance.now();
    const result = await service.getUnitResults({
        req: { schoolId: 'school-1', user: { _id: 'admin-1', role: 'admin' } },
        classId: 'class-1',
        subjectId: 'subject-1',
        academicYear: '2026-2027',
        unitKey: 'unit-perf'
    });
    const duration = performance.now() - started;

    assert.equal(result.cells.length, STUDENT_COUNT * STANDARD_COUNT);
    assert.equal(result.standardSummaries.length, STANDARD_COUNT);
    assert.equal(result.students.length, STUDENT_COUNT);
    assert.deepEqual(calls, {
        loadUnit: 1,
        standards: 1,
        evidence: 1,
        settings: 1,
        policy: 1,
        overrides: 1,
        flags: 1
    });
    assert.ok(duration < TIME_BUDGET_MS, `results took ${duration.toFixed(1)} ms`);
});

test('evidence collection merges a full year of rows under one second', async () => {
    const rows = evidenceRows.map((row) => ({ ...row, sourceType: 'standards_test', sourceId: 'sa-1', sourceTitle: 'Unit test' }));
    const callCounts = { loadRoster: 0, test: 0, practice: 0, quiz: 0, form: 0, inApp: 0, live: 0, reading: 0, teacherCheck: 0, settings: 0 };
    const empty = { rows: [], sources: [] };
    const source = (name, payload) => ({
        collect: async () => {
            callCounts[name] += 1;
            return payload;
        }
    });

    const { collectUnitEvidence } = createCollectUnitEvidence({
        testSource: source('test', {
            rows,
            sources: [{ sourceType: 'standards_test', sourceId: 'sa-1', title: 'Unit test', date: dayFor(ASSESSMENT_COUNT - 1) }]
        }),
        practiceSource: source('practice', empty),
        quizSource: source('quiz', empty),
        formSource: source('form', empty),
        inAppQuizSource: source('inApp', empty),
        liveLessonSource: source('live', empty),
        readingLessonSource: source('reading', empty),
        teacherCheckSource: source('teacherCheck', empty),
        evidenceSettingsLoader: async () => {
            callCounts.settings += 1;
            return {};
        },        loadRoster: async () => {
            callCounts.loadRoster += 1;
            return students.map((student, index) => ({
                _id: student.id,
                firstName: 'Student',
                lastName: String(index + 1)
            }));
        },
        models: {
            CurriculumUnitAssessment: {
                find: () => ({
                    select: () => ({
                        lean: async () => [{
                            role: 'unit_test',
                            sourceType: 'standard_assignment',
                            standardAssignment: 'sa-1',
                            assessmentGroupId: null,
                            googleFormAssignment: null
                        }]
                    })
                })
            },
            StandardEvidenceSetAside: {
                find: () => ({
                    select: () => ({ lean: async () => [] })
                })
            }
        }
    });

    const started = performance.now();
    const collected = await collectUnitEvidence({
        schoolId: 'school-1',
        classId: 'class-1',
        subjectId: 'subject-1',
        academicYear: '2026-2027',
        unit
    });
    const duration = performance.now() - started;

    assert.equal(collected.students.length, STUDENT_COUNT);
    assert.equal(collected.rows.length, rows.length);
    assert.equal(collected.sources.length, 1);
    assert.equal(collected.rows[0].purpose, 'summative');
    assert.deepEqual(callCounts, { loadRoster: 1, test: 1, practice: 1, quiz: 1, form: 1, inApp: 1, live: 1, reading: 1, teacherCheck: 1, settings: 1 });
    assert.ok(duration < TIME_BUDGET_MS, `evidence merge took ${duration.toFixed(1)} ms`);
});

test('tests, practice and quizzes share one read of the class assignments', async () => {
    const reads = { assignments: 0, categories: 0 };
    const noRows = { find: () => chain([]) };
    const { collectUnitEvidence } = createCollectUnitEvidence({
        formSource: { collect: async () => ({ rows: [], sources: [] }) },
        quizSource: { collect: async () => ({ rows: [], sources: [] }) },
        liveLessonSource: { collect: async () => ({ rows: [], sources: [] }) },
        readingLessonSource: { collect: async () => ({ rows: [], sources: [] }) },
        teacherCheckSource: { collect: async () => ({ rows: [], sources: [] }) },
        evidenceSettingsLoader: async () => ({}),
        loadRoster: async () => [{ _id: 'student-01', firstName: 'Student', lastName: 'One' }],
        models: {
            StandardAssignment: {
                find: () => {
                    reads.assignments += 1;
                    return chain([{ _id: 'other', standard: 'standard-of-another-unit', practiceConfig: { sessionType: 'assessment' } }]);
                }
            },
            Standard: {
                find: () => {
                    reads.categories += 1;
                    return chain([{ _id: 'standard-of-another-unit', category: null }]);
                }
            },
            StandardEvidenceSetAside: noRows,
            CurriculumUnitAssessment: noRows,
            StandardQuestionFlag: noRows
        }
    });

    const collected = await collectUnitEvidence({
        schoolId: 'school-1', classId: 'class-1', subjectId: 'subject-1', academicYear: '2026-2027', unit
    });

    assert.deepEqual(reads, { assignments: 1, categories: 1 });
    assert.deepEqual(collected.rows, [], 'work on another unit stays out');
});

test('student flags load beside the evidence, for the same students', async () => {
    let flaggedStudents = null;
    const service = createUnitResultsService({
        teachingStatusLoader: async () => null,
        periodLoader: async () => ({ key: 'full_year', includes: null }),
        models: { Standard: { find: () => chain([]) } },
        loadUnit: async () => ({ map: { academicYear: '2026-2027' }, unit }),
        evidenceLoader: async ({ onStudents }) => {
            onStudents(students);
            assert.deepEqual(flaggedStudents, students.map((student) => student.id));
            return { students, rows: evidenceRows, sources: [] };
        },
        settingsLoader: async () => ({ wholeClassPercent: 50, individualMaxStudents: 3 }),
        policyLoader: async () => ({}),
        overrideLoader: async () => new Map(),
        flagsLoader: async ({ studentIds }) => {
            flaggedStudents = studentIds;
            return new Map();
        }
    });
    const scope = {
        req: { schoolId: 'school-1', user: { _id: 'admin-1', role: 'admin' } },
        classId: 'class-1', subjectId: 'subject-1', academicYear: '2026-2027', unitKey: 'unit-perf'
    };
    await service.getUnitResults(scope);
    assert.equal(flaggedStudents.length, STUDENT_COUNT);
});
