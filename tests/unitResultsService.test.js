import assert from 'node:assert/strict';
import test from 'node:test';

import { createUnitResultsService } from '../services/curriculumLoop/unitResultsService.js';
import { resolveTeachingStatusSettings } from '../utils/teachingStatusSettings.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const unit = {
    unitKey: 'u1',
    title: 'Fractions',
    items: [{
        startWeek: 1,
        endWeek: 2,
        standards: [
            { standardId: 'std-1', code: '5.NF.1', title: 'Fractions', isPriority: true },
            { standardId: 'std-2', code: '5.NF.2', title: 'Compare', isPriority: false }
        ]
    }]
};

const map = { academicYear: '2026-2027', sections: [unit] };

const evidenceRow = (studentId, standardId, percent, overrides = {}) => ({
    studentId,
    standardId,
    percent,
    scale4: null,
    date: '2026-11-06T00:00:00.000Z',
    occasionDate: '2026-11-06',
    sourceTitle: 'Test',
    precision: 'question',
    purpose: 'summative',
    scoredPoints: 3,
    questions: [],
    ...overrides
});

const evidence = {
    students: [
        { id: 'stu-1', name: 'Amy' },
        { id: 'stu-2', name: 'Bilal' },
        { id: 'stu-3', name: 'Cara' }
    ],
    rows: [
        evidenceRow('stu-1', 'std-1', 90, { questions: [
            { questionKey: 'Q1', isCorrect: true, chosenOption: null },
            { questionKey: 'Q2', isCorrect: false, chosenOption: 'B' }
        ] }),
        evidenceRow('stu-2', 'std-1', 40, { questions: [
            { questionKey: 'Q1', isCorrect: false, chosenOption: 'A' },
            { questionKey: 'Q2', isCorrect: false, chosenOption: 'A' }
        ] }),
        evidenceRow('stu-3', 'std-1', 30, { questions: [
            { questionKey: 'Q1', isCorrect: true, chosenOption: null }
        ] }),
        evidenceRow('stu-1', 'std-2', 50),
        evidenceRow('stu-2', 'std-2', 85)
    ],
    sources: [{ sourceType: 'standards_test', sourceId: 'sa-1', title: 'Test', date: '2026-11-06', role: 'unit_test', linked: true }]
};

const flags = new Map([['stu-1', { absences: 2, hasSupportCase: true }]]);

const standardDocs = [
    { _id: 'std-1', masteryThreshold: 80 },
    { _id: 'std-2', masteryThreshold: 60 }
];

const buildService = (options = {}) => {
    const serviceOptions = {
        models: { Standard: { find: () => chain(options.standardDocs || standardDocs) } },
        loadUnit: options.loadUnit || (async () => ({ map, unit })),
        evidenceLoader: async (payload) => {
            if (options.onEvidence) options.onEvidence(payload);
            return options.evidencePayload || evidence;
        },
        settingsLoader: async () => ({ wholeClassPercent: 50, individualMaxStudents: 3 }),
        policyLoader: async () => options.policy || {
            levelCount: 4,
            meetsPercent: 80,
            developingPercent: 50,
            aggregation: 'latest',
            latestWeight: 0.65,
            consistencyLevelJump: 2,
            sufficiency: { instructionalMinPoints: 3, reportedMinPoints: 6, reportedMinOccasions: 2 },
            reassessment: { maxPerStandard: 2, scoring: 'latest', correctiveRequired: true }
        },
        overrideLoader: async () => options.overrides || new Map(),
        teachingStatusLoader: async (payload) => {
            if (options.onTeachingStatus) options.onTeachingStatus(payload);
            if (options.teachingStatusError) throw new Error('settings failed');
            return options.teachingStatus || null;
        },
        ...(options.skillpathLoader ? { skillpathLoader: options.skillpathLoader } : {}),
        flagsLoader: async (payload) => {
            if (options.onFlags) options.onFlags(payload);
            return flags;
        }
    };
    if (options.assertAccess !== undefined) serviceOptions.assertAccess = options.assertAccess;
    if (options.resolveTeacher !== undefined) serviceOptions.resolveTeacher = options.resolveTeacher;
    if (options.canTeach !== undefined) serviceOptions.canTeach = options.canTeach;
    return createUnitResultsService(serviceOptions);
};

const scope = {
    req: { schoolId: 'school-1', user: { _id: 'admin-1', role: 'admin' } },
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    unitKey: 'u1'
};

test('composes the unit results payload', async () => {
    const service = buildService();
    const result = await service.getUnitResults(scope);

    assert.equal(result.unit.key, 'u1');
    assert.equal(result.unit.title, 'Fractions');
    assert.equal(result.unit.dateRange.startWeek, 1);
    assert.equal(result.unit.dateRange.endWeek, 2);
    assert.ok(result.unit.dateRange.startDate instanceof Date);

    assert.deepEqual(result.standards.map((standard) => standard.id), ['std-1', 'std-2']);

    assert.deepEqual(result.students, [
        { id: 'stu-1', name: 'Amy', flags: { absences: 2, hasSupportCase: true } },
        { id: 'stu-2', name: 'Bilal', flags: { absences: 0, hasSupportCase: false } },
        { id: 'stu-3', name: 'Cara', flags: { absences: 0, hasSupportCase: false } }
    ]);

    assert.equal(result.cells.length, 6);
    const metCell = result.cells.find((cell) => cell.studentId === 'stu-1' && cell.standardId === 'std-1');
    assert.equal(metCell.level, 'met');
    assert.equal(metCell.latest.percent, 90);
    assert.equal(metCell.evidenceCount, 1);
    assert.equal(metCell.scoredPoints, 3);
    assert.equal(metCell.occasions, 1);
    assert.equal(metCell.reported.level, 3);
    assert.equal(metCell.reported.provisional, false);
    assert.equal(metCell.reported.overridden, false);
    assert.equal(result.policy.levelCount, 4);
    const emptyCell = result.cells.find((cell) => cell.studentId === 'stu-3' && cell.standardId === 'std-2');
    assert.equal(emptyCell.level, 'no_evidence');
    assert.equal(emptyCell.latest, null);

    const summaryOne = result.standardSummaries.find((summary) => summary.standardId === 'std-1');
    assert.equal(summaryOne.met, 1);
    assert.equal(summaryOne.notYet, 2);
    assert.equal(summaryOne.insufficient, 0);
    assert.equal(summaryOne.noEvidence, 0);
    assert.equal(summaryOne.decision, 'whole_class');
    assert.deepEqual(summaryOne.notYetStudentIds, ['stu-2', 'stu-3']);
    assert.deepEqual(summaryOne.noEvidenceStudentIds, []);
    assert.equal(summaryOne.itemAnalysis.length, 1);
    assert.equal(summaryOne.itemAnalysis[0].questionKey, 'Q1');
    assert.equal(summaryOne.itemAnalysis[0].incorrectPercent, 33.33);
    assert.deepEqual(summaryOne.itemAnalysis[0].mostChosenWrong, { chosenOption: 'A', count: 1 });

    // Half of the assessed are not yet, but only 2 of 3 students are assessed.
    const summaryTwo = result.standardSummaries.find((summary) => summary.standardId === 'std-2');
    assert.equal(summaryOne.assessOthersFirst, null);
    assert.equal(summaryTwo.decision, 'individual');
    assert.deepEqual(summaryTwo.assessOthersFirst, { assessed: 2, total: 3 });
    assert.deepEqual(summaryTwo.noEvidenceStudentIds, ['stu-3']);

    assert.deepEqual(result.sources, evidence.sources);
});

test('one skill alone gets the same results as it does with the whole unit', async () => {
    const asked = [];
    const service = buildService({ onEvidence: ({ unit: read }) => asked.push(read.items[0].standards.map((standard) => standard.standardId)) });
    const whole = await service.getUnitResults(scope);
    const alone = await service.getUnitResults({ ...scope, standardIds: ['std-1'], loadedUnit: { map, unit } });

    assert.deepEqual(asked, [['std-1', 'std-2'], ['std-1']]);
    assert.deepEqual(alone.unit, whole.unit);
    assert.deepEqual(alone.standards, whole.standards.filter((standard) => standard.id === 'std-1'));
    assert.deepEqual(alone.cells, whole.cells.filter((cell) => cell.standardId === 'std-1'));
    assert.deepEqual(alone.standardSummaries, whole.standardSummaries.filter((summary) => summary.standardId === 'std-1'));
});

test('exposes the thresholds behind the suggestion so the modal can state the rule', async () => {
    const service = buildService();
    const result = await service.getUnitResults(scope);

    assert.deepEqual(result.reteach, { wholeClassPercent: 50, individualMaxStudents: 3 });
    assert.deepEqual(
        result.standards.map((standard) => [standard.id, standard.masteryThreshold]),
        [['std-1', 80], ['std-2', 60]]
    );
});

test('each standard summary lists the de-duplicated sources behind its met and not_yet counts', async () => {
    const service = buildService({
        evidencePayload: {
            students: [
                { id: 'stu-1', name: 'Amy' },
                { id: 'stu-2', name: 'Bilal' },
                { id: 'stu-3', name: 'Cara' }
            ],
            rows: [
                evidenceRow('stu-1', 'std-1', 90, {
                    sourceType: 'standards_test',
                    sourceId: 'sa-1',
                    sourceTitle: 'Unit 1 test',
                    date: '2026-11-06T00:00:00.000Z'
                }),
                evidenceRow('stu-1', 'std-1', 85, {
                    sourceType: 'standards_test',
                    sourceId: 'sa-1',
                    sourceTitle: 'Unit 1 test (resit)',
                    date: '2026-11-08T00:00:00.000Z'
                }),
                evidenceRow('stu-2', 'std-1', 40, {
                    sourceType: 'gradebook_assessment',
                    sourceId: 'g-1',
                    sourceTitle: 'Quiz',
                    date: '2026-11-10T00:00:00.000Z'
                }),
                evidenceRow('stu-3', 'std-1', 20, {
                    scoredPoints: 1,
                    sourceType: 'live_lesson',
                    sourceId: 'l-1',
                    sourceTitle: 'Live review',
                    date: '2026-11-11T00:00:00.000Z'
                })
            ],
            sources: []
        }
    });
    const result = await service.getUnitResults(scope);

    const summaryOne = result.standardSummaries.find((summary) => summary.standardId === 'std-1');
    assert.deepEqual(
        summaryOne.sources.map((source) => ({
            ...source,
            date: source.date instanceof Date ? source.date.toISOString() : source.date
        })),
        [
            {
                sourceType: 'live_lesson',
                sourceId: 'l-1',
                title: 'Live review',
                date: '2026-11-11T00:00:00.000Z'
            },
            {
                sourceType: 'gradebook_assessment',
                sourceId: 'g-1',
                title: 'Quiz',
                date: '2026-11-10T00:00:00.000Z'
            },
            {
                sourceType: 'standards_test',
                sourceId: 'sa-1',
                title: 'Unit 1 test (resit)',
                date: '2026-11-08T00:00:00.000Z'
            }
        ]
    );

    const summaryTwo = result.standardSummaries.find((summary) => summary.standardId === 'std-2');
    assert.deepEqual(summaryTwo.sources, []);
});

test('a teacher override replaces the reported level and records its reason', async () => {
    const service = buildService({
        overrides: new Map([['stu-1:std-1', { level: 4, reason: 'Portfolio review' }]])
    });
    const result = await service.getUnitResults(scope);

    const cell = result.cells.find((entry) => entry.studentId === 'stu-1' && entry.standardId === 'std-1');
    assert.equal(cell.reported.level, 4);
    assert.equal(cell.reported.overridden, true);
    assert.equal(cell.reported.overrideReason, 'Portfolio review');
    assert.equal(cell.reported.provisional, false);
});

test('a single low-evidence row still counts as met or not_yet', async () => {
    const service = buildService({
        evidencePayload: {
            students: [
                { id: 'stu-1', name: 'Amy' },
                { id: 'stu-2', name: 'Bilal' }
            ],
            rows: [
                evidenceRow('stu-1', 'std-1', 95, { scoredPoints: 1 }),
                evidenceRow('stu-2', 'std-1', 40, { scoredPoints: 4 })
            ],
            sources: []
        }
    });
    const result = await service.getUnitResults(scope);

    const thinCell = result.cells.find((cell) => cell.studentId === 'stu-1' && cell.standardId === 'std-1');
    assert.equal(thinCell.level, 'met');
    assert.equal(thinCell.scoredPoints, 1);

    const summaryOne = result.standardSummaries.find((summary) => summary.standardId === 'std-1');
    assert.equal(summaryOne.insufficient, 0);
    assert.equal(summaryOne.met, 1);
    assert.equal(summaryOne.notYet, 1);
    assert.deepEqual(summaryOne.notYetStudentIds, ['stu-2']);
    assert.deepEqual(summaryOne.noEvidenceStudentIds, []);
});

test('saved sufficiency numbers no longer change the result', async () => {
    const evidencePayload = {
        students: [{ id: 'stu-1', name: 'Amy' }],
        rows: [evidenceRow('stu-1', 'std-1', 30, { scoredPoints: 1 })],
        sources: []
    };

    const defaultService = buildService({ evidencePayload });
    const defaultResult = await defaultService.getUnitResults(scope);
    const defaultCell = defaultResult.cells.find((cell) => cell.studentId === 'stu-1' && cell.standardId === 'std-1');
    assert.equal(defaultCell.level, 'not_yet');
    assert.equal(defaultCell.reported.provisional, false);

    const strictService = buildService({
        evidencePayload,
        policy: {
            levelCount: 4,
            meetsPercent: 80,
            developingPercent: 50,
            aggregation: 'latest',
            latestWeight: 0.65,
            consistencyLevelJump: 2,
            sufficiency: { instructionalMinPoints: 6, reportedMinPoints: 20, reportedMinOccasions: 4 },
            reassessment: { maxPerStandard: 2, scoring: 'latest', correctiveRequired: true }
        }
    });
    const strictResult = await strictService.getUnitResults(scope);
    const strictCell = strictResult.cells.find((cell) => cell.studentId === 'stu-1' && cell.standardId === 'std-1');
    assert.equal(strictCell.level, 'not_yet');
    assert.equal(strictCell.reported.provisional, false);
});

test('a unit with no evidence still lists its standards as no_evidence', async () => {
    const service = buildService({
        evidencePayload: { students: [], rows: [], sources: [] }
    });
    const result = await service.getUnitResults(scope);

    assert.deepEqual(result.cells, []);
    assert.equal(result.standards.length, 2);
    for (const summary of result.standardSummaries) {
        assert.equal(summary.decision, 'none');
        assert.equal(summary.notYet, 0);
    }
});

test('a teacher not assigned to the class and subject is refused before loading the unit', async () => {
    const service = buildService({
        assertAccess: undefined,
        resolveTeacher: async () => ({ _id: 'teacher-1' }),
        canTeach: async () => false,
        loadUnit: async () => {
            throw new Error('loadUnit must not run when access is refused');
        }
    });

    await assert.rejects(
        service.getUnitResults({ ...scope, req: { schoolId: 'school-1', user: { _id: 'user-1', role: 'teacher' } } }),
        (error) => {
            assert.equal(error.statusCode, 403);
            return true;
        }
    );
});

test('an administrator passes the staff check', async () => {
    let loaded = false;
    const service = buildService({
        assertAccess: undefined,
        loadUnit: async () => {
            loaded = true;
            return { map, unit };
        }
    });

    await service.getUnitResults(scope);
    assert.equal(loaded, true);
});

// ── All standards (class-level, no unit) ────────────────────────────────

const classStandardDocs = [
    { _id: 'std-1', code: '5.NF.1', name: 'Fractions', masteryThreshold: 80 },
    { _id: 'std-2', code: '5.NF.2', name: 'Compare', masteryThreshold: null },
    { _id: 'std-3', code: '5.NF.3', name: 'No evidence yet', masteryThreshold: 80 }
];

const classScope = {
    req: { schoolId: 'school-1', user: { _id: 'admin-1', role: 'admin' } },
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027'
};

test('the All standards view keeps only standards that carry evidence and needs no map', async () => {
    const service = buildService({
        standardDocs: classStandardDocs,
        loadUnit: async () => {
            throw new Error('the All standards view must not load a unit');
        }
    });

    const result = await service.getClassResults(classScope);

    assert.equal(result.unit, null);
    assert.deepEqual(result.standards.map((standard) => standard.id), ['std-1', 'std-2']);
    assert.deepEqual(result.standardSummaries.map((summary) => summary.standardId), ['std-1', 'std-2']);
    assert.equal(result.standards.find((standard) => standard.id === 'std-2').code, '5.NF.2');
    const cellStandards = new Set(result.cells.map((cell) => cell.standardId));
    assert.deepEqual([...cellStandards].sort(), ['std-1', 'std-2']);
    assert.equal(result.cells.length, 6);
    assert.deepEqual(result.sources, evidence.sources);
});

test('a standard with report results stays when its work does not count for the current status', async () => {
    const sources = { ...teachingStatusOn.basic.sources, quiz: false };
    const quizOnly = {
        students: [{ id: 'stu-1', name: 'Amy' }],
        rows: [evidenceRow('stu-1', 'std-1', 70, { sourceType: 'gradebook_assessment', purpose: 'summative' })],
        sources: []
    };
    const service = buildService({
        teachingStatus: { ...teachingStatusOn, basic: { ...teachingStatusOn.basic, sources } },
        evidencePayload: quizOnly,
        standardDocs: classStandardDocs
    });
    const result = await service.getClassResults(classScope);

    assert.deepEqual(result.standards.map((standard) => standard.id), ['std-1']);
    const [amy] = result.cells;
    assert.equal(amy.teachingStatus.view.state, 'not_counted');
    assert.equal(amy.reported.level, 2);
});

test('a standard with free practice only is sent apart, so no result, count or level changes', async () => {
    const answers = [{ correct: true, date: new Date() }, { correct: false, date: new Date() }];
    const skillpathLoader = async () => new Map([['stu-1:std-1', answers], ['stu-1:std-3', answers]]);
    const without = await buildService({ standardDocs: classStandardDocs }).getClassResults(classScope);
    const { practiceOnly, ...result } = await buildService({ standardDocs: classStandardDocs, skillpathLoader }).getClassResults(classScope);

    assert.deepEqual(result.standards, without.standards);
    assert.deepEqual(result.standardSummaries, without.standardSummaries);
    result.cells.forEach((cell) => { delete cell.skillpath; });
    assert.deepEqual(result.cells, without.cells);
    assert.deepEqual(practiceOnly.standards.map((standard) => standard.id), ['std-3']);
    assert.deepEqual(practiceOnly.cells.map((cell) => [cell.studentId, cell.level, cell.skillpath.answered, cell.skillpath.right]), [['stu-1', 'no_evidence', 2, 1]]);
    assert.deepEqual(without.practiceOnly, { standards: [], cells: [] });
});

test('the All standards view hands every subject standard to the evidence engine', async () => {
    let enginePayload = null;
    const service = buildService({
        standardDocs: classStandardDocs,
        onEvidence: (payload) => { enginePayload = payload; }
    });

    await service.getClassResults(classScope);

    const handed = enginePayload.unit.items[0].standards.map((standard) => standard.standardId);
    assert.deepEqual(handed, ['std-1', 'std-2', 'std-3']);
    assert.equal(enginePayload.academicYear, '2026-2027');
    assert.equal(enginePayload.classId, 'class-1');
});

test('All standards evidence rows are returned only for internal callers that request them', async () => {
    const service = buildService({ standardDocs: classStandardDocs });
    const normal = await service.getClassResults(classScope);
    const internal = await service.getClassResults({ ...classScope, includeEvidenceRows: true });

    assert.equal(Object.hasOwn(normal, 'evidence'), false);
    assert.deepEqual(internal.evidence.rows, evidence.rows);
});

test('the All standards view refuses a teacher who does not teach the class and subject', async () => {
    let engineRan = false;
    const service = buildService({
        assertAccess: undefined,
        resolveTeacher: async () => ({ _id: 'teacher-1' }),
        canTeach: async () => false,
        onEvidence: () => { engineRan = true; },
        loadUnit: async () => {
            throw new Error('loadUnit must not run when access is refused');
        }
    });

    await assert.rejects(
        service.getClassResults({
            ...classScope,
            req: { schoolId: 'school-1', user: { _id: 'user-1', role: 'teacher' } }
        }),
        (error) => {
            assert.equal(error.statusCode, 403);
            return true;
        }
    );
    assert.equal(engineRan, false);
});

test('the All standards view uses the academic-year range, not a unit range, for student flags', async () => {
    let flagsPayload = null;
    const service = buildService({
        standardDocs: classStandardDocs,
        onFlags: (payload) => { flagsPayload = payload; }
    });

    await service.getClassResults(classScope);

    assert.equal(flagsPayload.dateRange.startWeek, null);
    assert.ok(flagsPayload.dateRange.startDate instanceof Date);
    assert.ok(flagsPayload.dateRange.endDate instanceof Date);
});

test('the latest result carries how many of its questions were correct', async () => {
    const service = buildService({
        evidencePayload: {
            students: [{ id: 'stu-1', name: 'Amy' }],
            rows: [evidenceRow('stu-1', 'std-1', 18, {
                sourceType: 'standards_test',
                questions: [
                    { questionKey: 'q1', isCorrect: true },
                    { questionKey: 'q2', isCorrect: true },
                    ...Array.from({ length: 9 }, (_, index) => ({ questionKey: `m${index}`, isCorrect: false }))
                ]
            })],
            sources: []
        }
    });
    const result = await service.getUnitResults(scope);
    const cell = result.cells.find((entry) => entry.studentId === 'stu-1' && entry.standardId === 'std-1');
    assert.equal(cell.latest.correctCount, 2);
    assert.equal(cell.latest.questionCount, 11);
    assert.equal(cell.latest.sourceType, 'standards_test');

    const noQuestions = await buildService({
        evidencePayload: { students: [{ id: 'stu-1', name: 'Amy' }], rows: [evidenceRow('stu-1', 'std-1', 70)], sources: [] }
    }).getUnitResults(scope);
    const markCell = noQuestions.cells.find((entry) => entry.studentId === 'stu-1' && entry.standardId === 'std-1');
    assert.equal(markCell.latest.correctCount, undefined);
});

// ---- New scoring (Academic Excellence plan, Phase 4 grid) ----

const teachingStatusOn = resolveTeachingStatusSettings({ useNewScoring: true });

const liveRow = (studentId, standardId, correct, total, date, sourceId = 'live-1') => evidenceRow(studentId, standardId, null, {
    sourceType: 'live_lesson',
    sourceId,
    sourceTitle: 'Live lesson',
    date,
    questions: Array.from({ length: total }, (_, index) => ({
        questionKey: `L${index}`,
        isCorrect: index < correct,
        questionType: 'short_answer'
    }))
});

const formRow = (studentId, standardId, correct, total, date, sourceId = 'form-1') => evidenceRow(studentId, standardId, null, {
    sourceType: 'google_form',
    sourceId,
    sourceTitle: 'Form',
    date,
    questions: Array.from({ length: total }, (_, index) => ({
        questionKey: `F${index}`,
        isCorrect: index < correct,
        questionType: 'short_answer'
    }))
});

const newScoringEvidence = {
    students: [
        { id: 'stu-1', name: 'Amy' },
        { id: 'stu-2', name: 'Bilal' },
        { id: 'stu-3', name: 'Cara' }
    ],
    rows: [
        // Amy: 13 of 20 over a live lesson and a form, so 65% and 2.60.
        liveRow('stu-1', 'std-1', 6, 10, '2026-11-10T00:00:00.000Z'),
        formRow('stu-1', 'std-1', 7, 10, '2026-11-08T00:00:00.000Z'),
        // Bilal answered but got nothing right: 0.00 and Not yet.
        liveRow('stu-2', 'std-1', 0, 10, '2026-11-10T00:00:00.000Z'),
        formRow('stu-2', 'std-1', 0, 10, '2026-11-08T00:00:00.000Z')
        // Cara has no answers: not counted.
    ],
    sources: []
};

test('the new score is not sent while the school has it switched off', async () => {
    const service = buildService({ teachingStatus: resolveTeachingStatusSettings({}) });
    const result = await service.getUnitResults(scope);
    assert.deepEqual(result.teachingStatus, { enabled: false });
    assert.ok(result.cells.every((cell) => !('teachingStatus' in cell)));
    assert.ok(result.standardSummaries.every((summary) => !('teachingStatus' in summary)));
});

test('a failure to load the new settings leaves the current grid as it was', async () => {
    const service = buildService({ teachingStatusError: true });
    const result = await service.getUnitResults(scope);
    assert.deepEqual(result.teachingStatus, { enabled: false });
    assert.equal(result.cells.length, 6);
});

test('with the new scoring on, each cell carries its 0-4 score beside the current status', async () => {
    let loaderPayload = null;
    const service = buildService({
        teachingStatus: teachingStatusOn,
        evidencePayload: newScoringEvidence,
        onTeachingStatus: (payload) => { loaderPayload = payload; }
    });
    const result = await service.getUnitResults(scope);

    assert.equal(loaderPayload.schoolId, 'school-1');
    assert.equal(result.teachingStatus.enabled, true);
    assert.equal(result.teachingStatus.viewSources, 2);
    assert.equal(result.teachingStatus.bands.meetsPercent, 75);

    const cellFor = (studentId) => result.cells
        .find((cell) => cell.studentId === studentId && cell.standardId === 'std-1');

    const amy = cellFor('stu-1').teachingStatus;
    assert.equal(amy.rule.state, 'scored');
    assert.equal(amy.rule.percent, 65);
    assert.equal(amy.rule.scale4, 2.6);
    assert.equal(amy.rule.status, 'approaching');
    assert.equal(amy.view.scale4, 2.6);
    assert.equal(amy.rule.sourcesUsed, 2);
    assert.equal(typeof amy.rule.newestDate, 'string');
    assert.equal('sourceIds' in amy.rule, false);

    const bilal = cellFor('stu-2').teachingStatus;
    assert.equal(bilal.rule.scale4, 0);
    assert.equal(bilal.rule.status, 'not_yet');

    const cara = cellFor('stu-3').teachingStatus;
    assert.equal(cara.rule.state, 'not_counted');
    assert.equal(cara.rule.scale4, null);

    // The current status is still worked out the old way.
    assert.ok('level' in cellFor('stu-1'));

    const summary = result.standardSummaries.find((entry) => entry.standardId === 'std-1');
    assert.equal(summary.teachingStatus.scored, 2);
    assert.equal(summary.teachingStatus.notCounted, 1);
    assert.equal(summary.teachingStatus.notYet, 1);
    assert.equal(summary.teachingStatus.approaching, 1);
});

test('the sources dropdown changes the view only, never the school rule', async () => {
    const service = buildService({ teachingStatus: teachingStatusOn, evidencePayload: newScoringEvidence });
    const result = await service.getUnitResults({ ...scope, viewSources: '1' });
    assert.equal(result.teachingStatus.viewSources, 1);

    const amy = result.cells.find((cell) => cell.studentId === 'stu-1' && cell.standardId === 'std-1').teachingStatus;
    // One source holds 10 questions: the live lesson alone, 6 of 10.
    assert.equal(amy.view.sourcesUsed, 1);
    assert.equal(amy.view.percent, 60);
    assert.equal(amy.rule.sourcesUsed, 2);
    assert.equal(amy.rule.percent, 65);
});

test('an out-of-range dropdown value falls back to the school default', async () => {
    const service = buildService({ teachingStatus: teachingStatusOn, evidencePayload: newScoringEvidence });
    const result = await service.getUnitResults({ ...scope, viewSources: '9' });
    assert.equal(result.teachingStatus.viewSources, 2);
});

test('the All standards view carries the new score too', async () => {
    const service = buildService({
        teachingStatus: teachingStatusOn,
        evidencePayload: newScoringEvidence,
        standardDocs: [{ _id: 'std-1', code: '5.NF.1', name: 'Fractions', masteryThreshold: 80 }]
    });
    const result = await service.getClassResults({ ...scope, viewSources: 2 });
    assert.equal(result.teachingStatus.enabled, true);
    const amy = result.cells.find((cell) => cell.studentId === 'stu-1');
    assert.equal(amy.teachingStatus.rule.scale4, 2.6);
});

test('with the new scoring on, the class counts and support round list follow the four statuses', async () => {
    const service = buildService({ teachingStatus: teachingStatusOn, evidencePayload: newScoringEvidence });
    const result = await service.getUnitResults(scope);
    const summary = result.standardSummaries.find((entry) => entry.standardId === 'std-1');

    assert.equal(summary.met, 0);
    assert.equal(summary.notYet, 1);
    assert.equal(summary.approaching, 1);
    assert.equal(summary.noEvidence, 1);
    assert.deepEqual(summary.notYetStudentIds, ['stu-2']);
    assert.deepEqual(summary.approachingStudentIds, ['stu-1']);
    assert.equal(summary.decision, 'individual');
    assert.deepEqual(summary.assessOthersFirst, { assessed: 2, total: 3 });
    // 2 of 3 students scored: 67% clears the default 60%.
    assert.equal(summary.coverage.enough, true);
    assert.equal(summary.coverage.minPercent, 60);
    // Bilal missed every question on both sources.
    assert.equal(summary.mostMissed.length, 5);
    assert.equal(summary.mostMissed[0].missed, 1);
});

test('the coverage share comes from the school settings', async () => {
    const strict = resolveTeachingStatusSettings({ useNewScoring: true, advanced: { coverageMinPercent: 100 } });
    const service = buildService({ teachingStatus: strict, evidencePayload: newScoringEvidence });
    const result = await service.getUnitResults(scope);
    const summary = result.standardSummaries.find((entry) => entry.standardId === 'std-1');
    assert.equal(summary.coverage.enough, false);
    assert.equal(summary.coverage.needed, 1);
});

test('with the new scoring off, the class counts are the current ones', async () => {
    const service = buildService({ teachingStatus: resolveTeachingStatusSettings({}) });
    const result = await service.getUnitResults(scope);
    const summary = result.standardSummaries.find((entry) => entry.standardId === 'std-1');
    assert.equal('approaching' in summary, false);
    assert.equal('coverage' in summary, false);
});
