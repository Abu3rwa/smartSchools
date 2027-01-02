import assert from 'node:assert/strict';
import test from 'node:test';

import { createCollectUnitEvidence } from '../services/curriculumLoop/evidence/collectUnitEvidence.js';
import { reportedLevelFor } from '../services/curriculumLoop/decisions/standardLevelPolicy.js';

const chain = (value) => {
    const wrapper = {
        select: () => wrapper,
        sort: () => wrapper,
        lean: async () => value
    };
    return wrapper;
};

const unit = {
    unitKey: 'u1',
    title: 'Fractions',
    items: [{ standards: [{ standardId: 'std-1', code: '5.NF.1', title: 'Fractions', isPriority: true }] }]
};

const roster = [
    { _id: 'stu-1', firstName: 'Amy', lastName: 'Zed' },
    { _id: 'stu-2', firstName: 'Bilal' }
];

const testRow = {
    studentId: 'stu-1',
    standardId: 'std-1',
    sourceType: 'standards_test',
    sourceId: 'sa-1',
    sourceTitle: 'Fractions test',
    date: new Date('2026-11-06T00:00:00.000Z'),
    percent: 80,
    role: null
};

const quizRow = {
    studentId: 'stu-1',
    standardId: 'std-1',
    sourceType: 'gradebook_assessment',
    sourceId: 'g-1',
    sourceTitle: 'Fractions quiz',
    date: new Date('2026-11-10T00:00:00.000Z'),
    percent: 60,
    role: null
};

const build = ({
    testResult = { rows: [], sources: [] },
    practiceResult = { rows: [], sources: [] },
    quizResult = { rows: [], sources: [] },
    formResult = { rows: [], sources: [] },
    inAppQuizResult = { rows: [], sources: [] },
    liveLessonResult = { rows: [], sources: [] },
    readingLessonResult = { rows: [], sources: [] },
    teacherCheckResult = { rows: [], sources: [] },
    settings = {},
    links = [],
    setAsides = [],
    questionFlags = []
} = {}) => {
    const calls = {};

    return {
        calls,
        testSource: {
            collect: async (scope) => {
                calls.testScope = scope;
                return testResult;
            }
        },
        practiceSource: {
            collect: async (scope) => {
                calls.practiceScope = scope;
                return practiceResult;
            }
        },
        quizSource: {
            collect: async (scope) => {
                calls.quizScope = scope;
                return quizResult;
            }
        },
        formSource: {
            collect: async (scope) => {
                calls.formScope = scope;
                return formResult;
            }
        },
        inAppQuizSource: {
            collect: async (scope) => {
                calls.inAppScope = scope;
                return inAppQuizResult;
            }
        },
        liveLessonSource: {
            collect: async (scope) => {
                calls.liveScope = scope;
                return liveLessonResult;
            }
        },
        readingLessonSource: {
            collect: async (scope) => {
                calls.readingScope = scope;
                return readingLessonResult;
            }
        },
        teacherCheckSource: {
            collect: async (scope) => {
                calls.teacherCheckScope = scope;
                return teacherCheckResult;
            }
        },
        evidenceSettingsLoader: async (schoolId) => {
            calls.settingsSchoolId = schoolId;
            return settings;
        },
        loadRoster: async (args) => {
            calls.rosterArgs = args;
            return roster;
        },
        models: {
            CurriculumUnitAssessment: {
                find: (query) => {
                    calls.linksQuery = query;
                    return chain(links);
                }
            },
            StandardEvidenceSetAside: {
                find: (query) => {
                    calls.setAsideQuery = query;
                    return chain(setAsides);
                }
            },
            StandardQuestionFlag: {
                find: (query) => {
                    calls.questionFlagQuery = query;
                    return chain(questionFlags);
                }
            }
        }
    };
};

const scope = {
    schoolId: 'school-1',
    classId: 'class-1',
    subjectId: 'subject-1',
    academicYear: '2026-2027',
    unit
};

const depsOf = ({
    testSource,
    practiceSource,
    quizSource,
    formSource,
    inAppQuizSource,
    liveLessonSource,
    readingLessonSource,
    teacherCheckSource,
    evidenceSettingsLoader,
    loadRoster,
    models
}) => ({
    testSource,
    practiceSource,
    quizSource,
    formSource,
    inAppQuizSource,
    liveLessonSource,
    readingLessonSource,
    teacherCheckSource,
    evidenceSettingsLoader,
    loadRoster,
    models
});

test('merges both sources, attaches roles and link state, and sorts by date', async () => {
    const { calls, testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource, teacherCheckSource, evidenceSettingsLoader, loadRoster, models } = build({
        testResult: {
            rows: [testRow],
            sources: [{ sourceType: 'standards_test', sourceId: 'sa-1', title: 'Fractions test', date: '2026-11-05T00:00:00.000Z' }]
        },
        quizResult: {
            rows: [quizRow],
            sources: [{ sourceType: 'gradebook_assessment', sourceId: 'g-1', title: 'Fractions quiz', date: '2026-11-09T00:00:00.000Z' }]
        },
        links: [{ role: 'unit_test', sourceType: 'standard_assignment', standardAssignment: 'sa-1', assessmentGroupId: null }]
    });
    const service = createCollectUnitEvidence({
        testSource,
        practiceSource,
        quizSource,
        formSource,
        inAppQuizSource,
        liveLessonSource,
        readingLessonSource,
        teacherCheckSource,
        evidenceSettingsLoader,
        loadRoster,
        models
    });

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.standards.length, 1);
    assert.equal(result.standards[0].id, 'std-1');
    assert.equal(result.standards[0].isPriority, true);

    assert.deepEqual(result.students, [
        { id: 'stu-1', name: 'Amy Zed' },
        { id: 'stu-2', name: 'Bilal' }
    ]);

    assert.deepEqual(calls.testScope.standardIds, ['std-1']);
    assert.deepEqual(calls.testScope.studentIds, ['stu-1', 'stu-2']);
    assert.deepEqual(calls.rosterArgs, { schoolId: 'school-1', classId: 'class-1' });
    assert.equal(calls.linksQuery.unitKey, 'u1');

    assert.equal(result.rows.length, 2);
    assert.equal(result.rows[0].sourceId, 'g-1');
    assert.equal(result.rows[0].role, null);
    assert.equal(result.rows[0].purpose, 'unclassified');
    assert.equal(result.rows[1].sourceId, 'sa-1');
    assert.equal(result.rows[1].role, 'unit_test');
    assert.equal(result.rows[1].purpose, 'summative');

    assert.equal(result.sources.length, 2);
    const linked = result.sources.find((source) => source.sourceId === 'sa-1');
    assert.equal(linked.linked, true);
    assert.equal(linked.role, 'unit_test');
    assert.deepEqual(linked.standardIds, ['std-1']);
    const unlinked = result.sources.find((source) => source.sourceId === 'g-1');
    assert.equal(unlinked.linked, false);
    assert.equal(unlinked.role, null);
    assert.deepEqual(unlinked.standardIds, ['std-1']);
    assert.equal(result.sources[0].sourceId, 'g-1');
});

test('a google form row picks up its link role and source state', async () => {
    const formRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'google_form',
        sourceId: 'form-1',
        sourceTitle: 'Fractions form',
        date: new Date('2026-11-12T00:00:00.000Z'),
        percent: 75,
        role: null
    };
    const { formSource, loadRoster, models, inAppQuizSource, liveLessonSource, readingLessonSource, teacherCheckSource, evidenceSettingsLoader } = build({
        formResult: {
            rows: [formRow],
            sources: [{ sourceType: 'google_form', sourceId: 'form-1', title: 'Fractions form', date: '2026-11-12T00:00:00.000Z' }]
        },
        links: [{ role: 'quick_check', sourceType: 'google_form', googleFormAssignment: 'form-1' }]
    });
    const service = createCollectUnitEvidence({
        testSource: { collect: async () => ({ rows: [], sources: [] }) },
        practiceSource: { collect: async () => ({ rows: [], sources: [] }) },
        quizSource: { collect: async () => ({ rows: [], sources: [] }) },
        formSource,
        inAppQuizSource,
        liveLessonSource,
        readingLessonSource,
        teacherCheckSource,
        evidenceSettingsLoader,
        loadRoster,
        models
    });

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].role, 'quick_check');
    assert.equal(result.rows[0].purpose, 'formative');
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].sourceType, 'google_form');
    assert.equal(result.sources[0].linked, true);
    assert.equal(result.sources[0].role, 'quick_check');
});

test('an unlinked gradebook row keeps the purpose its source derived', async () => {
    const summativeRow = { ...quizRow, sourceId: 'g-test', purpose: 'summative' };
    const formativeRow = { ...quizRow, sourceId: 'g-quiz', purpose: 'formative', date: new Date('2026-11-11T00:00:00.000Z') };
    const {
        testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource,
        teacherCheckSource, evidenceSettingsLoader, loadRoster, models
    } = build({
        quizResult: {
            rows: [summativeRow, formativeRow],
            sources: [
                { sourceType: 'gradebook_assessment', sourceId: 'g-test', title: 'Unit test', date: '2026-11-10T00:00:00.000Z' },
                { sourceType: 'gradebook_assessment', sourceId: 'g-quiz', title: 'Quiz', date: '2026-11-11T00:00:00.000Z' }
            ]
        }
    });
    const service = createCollectUnitEvidence({
        testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource,
        teacherCheckSource, evidenceSettingsLoader, loadRoster, models
    });

    const result = await service.collectUnitEvidence(scope);
    const bySource = (id) => result.rows.find((row) => row.sourceId === id);

    assert.equal(bySource('g-test').purpose, 'summative');
    assert.equal(bySource('g-quiz').purpose, 'formative');
    assert.equal(result.sources.find((source) => source.sourceId === 'g-test').purpose, 'summative');
    assert.equal(result.sources.find((source) => source.sourceId === 'g-quiz').purpose, 'formative');
});

test('a link role still overrides a type-derived purpose', async () => {
    const row = { ...quizRow, sourceId: 'g-1', purpose: 'summative' };
    const {
        testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource,
        teacherCheckSource, evidenceSettingsLoader, loadRoster, models
    } = build({
        quizResult: {
            rows: [row],
            sources: [{ sourceType: 'gradebook_assessment', sourceId: 'g-1', title: 'Fractions quiz', date: '2026-11-10T00:00:00.000Z' }]
        },
        links: [{ role: 'quick_check', sourceType: 'gradebook_assessment', assessmentGroupId: 'g-1' }]
    });
    const service = createCollectUnitEvidence({
        testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource,
        teacherCheckSource, evidenceSettingsLoader, loadRoster, models
    });

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows[0].role, 'quick_check');
    assert.equal(result.rows[0].purpose, 'formative');
});

test('an unlinked google form is formative and its source carries that purpose', async () => {
    const formRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'google_form',
        sourceId: 'form-1',
        sourceTitle: 'Form',
        date: new Date('2026-11-12T00:00:00.000Z'),
        percent: 75,
        role: null,
        purpose: 'formative'
    };
    const {
        testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource,
        teacherCheckSource, evidenceSettingsLoader, loadRoster, models
    } = build({
        formResult: {
            rows: [formRow],
            sources: [{ sourceType: 'google_form', sourceId: 'form-1', title: 'Form', date: '2026-11-12T00:00:00.000Z' }]
        }
    });
    const service = createCollectUnitEvidence({
        testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource,
        teacherCheckSource, evidenceSettingsLoader, loadRoster, models
    });

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows[0].purpose, 'formative');
    assert.equal(result.sources[0].purpose, 'formative');
});

test('a unit without standards returns the roster but collects nothing', async () => {
    const { calls, testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource, teacherCheckSource, evidenceSettingsLoader, loadRoster, models } = build();
    const service = createCollectUnitEvidence({
        testSource,
        practiceSource,
        quizSource,
        formSource,
        inAppQuizSource,
        liveLessonSource,
        readingLessonSource,
        teacherCheckSource,
        evidenceSettingsLoader,
        loadRoster,
        models
    });

    const result = await service.collectUnitEvidence({ ...scope, unit: { unitKey: 'u2', items: [] } });

    assert.deepEqual(result.standards, []);
    assert.equal(result.students.length, 2);
    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.sources, []);
    assert.equal(calls.testScope, undefined);
});

test('an empty roster skips both sources', async () => {
    const { calls, testSource, practiceSource, quizSource, formSource, inAppQuizSource, liveLessonSource, readingLessonSource, teacherCheckSource, evidenceSettingsLoader, models } = build();
    const service = createCollectUnitEvidence({
        testSource,
        practiceSource,
        quizSource,
        formSource,
        inAppQuizSource,
        liveLessonSource,
        readingLessonSource,
        teacherCheckSource,
        evidenceSettingsLoader,
        loadRoster: async () => [],
        models
    });

    const result = await service.collectUnitEvidence(scope);

    assert.deepEqual(result.students, []);
    assert.deepEqual(result.rows, []);
    assert.equal(calls.testScope, undefined);
});

test('evidence settings and the academic-year range reach every source', async () => {
    const settings = { assignmentTypes: { quiz: true, test: true } };
    const built = build({ settings });
    const service = createCollectUnitEvidence(depsOf(built));

    await service.collectUnitEvidence({ ...scope, school: { settings: { academicYearStartMonth: 9 } } });

    for (const sourceScope of [
        built.calls.testScope,
        built.calls.practiceScope,
        built.calls.quizScope,
        built.calls.formScope,
        built.calls.inAppScope,
        built.calls.liveScope,
        built.calls.readingScope,
        built.calls.teacherCheckScope
    ]) {
        assert.deepEqual(sourceScope.evidence, settings);
        assert.ok(sourceScope.academicYearDateRange.startDate instanceof Date);
        assert.ok(sourceScope.academicYearDateRange.endDate instanceof Date);
    }
    assert.equal(built.calls.settingsSchoolId, 'school-1');
});

test('unlinked new-source rows keep their own purpose and teachingOnly flag', async () => {
    const inAppRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'in_app_quiz',
        sourceId: 'as-9',
        sourceTitle: 'In-app quiz',
        date: new Date('2026-11-08T00:00:00.000Z'),
        percent: 70,
        purpose: 'formative'
    };
    const liveRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'live_lesson',
        sourceId: 'sess-1',
        sourceTitle: 'Live',
        date: new Date('2026-11-09T00:00:00.000Z'),
        percent: 80,
        purpose: 'formative',
        teachingOnly: true
    };
    const built = build({
        inAppQuizResult: {
            rows: [inAppRow],
            sources: [{ sourceType: 'in_app_quiz', sourceId: 'as-9', title: 'In-app quiz', date: '2026-11-08T00:00:00.000Z' }]
        },
        liveLessonResult: {
            rows: [liveRow],
            sources: [{ sourceType: 'live_lesson', sourceId: 'sess-1', title: 'Live', date: '2026-11-09T00:00:00.000Z' }]
        }
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    const inApp = result.rows.find((row) => row.sourceType === 'in_app_quiz');
    assert.equal(inApp.role, null);
    assert.equal(inApp.purpose, 'formative');

    const live = result.rows.find((row) => row.sourceType === 'live_lesson');
    assert.equal(live.role, null);
    assert.equal(live.purpose, 'formative');
    assert.equal(live.teachingOnly, true);

    assert.equal(result.sources.length, 2);
});

test('an in-app quiz linked as a standard_assignment picks up the unit role', async () => {
    const inAppRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'in_app_quiz',
        sourceId: 'as-9',
        sourceTitle: 'In-app quiz',
        date: new Date('2026-11-08T00:00:00.000Z'),
        percent: 70,
        purpose: 'formative'
    };
    const built = build({
        inAppQuizResult: {
            rows: [inAppRow],
            sources: [{ sourceType: 'in_app_quiz', sourceId: 'as-9', title: 'In-app quiz', date: '2026-11-08T00:00:00.000Z' }]
        },
        links: [{ role: 'unit_test', sourceType: 'standard_assignment', standardAssignment: 'as-9', assessmentGroupId: null }]
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows[0].role, 'unit_test');
    assert.equal(result.rows[0].purpose, 'summative');
    const source = result.sources.find((item) => item.sourceId === 'as-9');
    assert.equal(source.linked, true);
    assert.equal(source.role, 'unit_test');
});

test('a unit role still overrides the purpose but a teaching-only row never reaches the year level', async () => {
    const teachingOnlyRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'in_app_quiz',
        sourceId: 'as-9',
        sourceTitle: 'Classwork quiz',
        date: new Date('2026-11-08T00:00:00.000Z'),
        percent: 90,
        scoredPoints: 4,
        purpose: 'formative',
        teachingOnly: true
    };
    const built = build({
        inAppQuizResult: {
            rows: [teachingOnlyRow],
            sources: [{ sourceType: 'in_app_quiz', sourceId: 'as-9', title: 'Classwork quiz', date: '2026-11-08T00:00:00.000Z' }]
        },
        links: [{ role: 'unit_test', sourceType: 'standard_assignment', standardAssignment: 'as-9', assessmentGroupId: null }]
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows[0].role, 'unit_test');
    assert.equal(result.rows[0].purpose, 'summative');
    assert.equal(result.rows[0].teachingOnly, true);
    assert.equal(result.sources[0].countsForReport, false);
    assert.equal(
        reportedLevelFor({ evidenceRows: result.rows, standard: { id: 'std-1' } }).level,
        null
    );
});

test('a standards practice row merges with its link role and keeps its teaching-only flag', async () => {
    const practiceRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'standards_practice',
        sourceId: 'pa-1',
        sourceTitle: 'Fractions practice',
        date: new Date('2026-11-07T00:00:00.000Z'),
        percent: 90,
        scoredPoints: 3,
        purpose: 'formative',
        teachingOnly: true
    };
    const built = build({
        practiceResult: {
            rows: [practiceRow],
            sources: [{ sourceType: 'standards_practice', sourceId: 'pa-1', title: 'Fractions practice', date: '2026-11-05T00:00:00.000Z' }]
        },
        links: [{ role: 'unit_test', sourceType: 'standard_assignment', standardAssignment: 'pa-1', assessmentGroupId: null }]
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    const row = result.rows.find((item) => item.sourceType === 'standards_practice');
    assert.equal(row.role, 'unit_test');
    assert.equal(row.purpose, 'summative');
    assert.equal(row.teachingOnly, true);
    assert.equal(
        reportedLevelFor({ evidenceRows: result.rows, standard: { id: 'std-1' } }).level,
        null
    );

    const source = result.sources.find((item) => item.sourceId === 'pa-1');
    assert.equal(source.linked, true);
    assert.equal(source.role, 'unit_test');
    assert.equal(result.sources[0].purpose, 'summative');
});

test('a set-aside answer set never reaches the unit rows', async () => {
    const built = build({
        quizResult: {
            rows: [quizRow],
            sources: [{ sourceType: 'gradebook_assessment', sourceId: 'g-1', title: 'Fractions quiz', date: '2026-11-09T00:00:00.000Z' }]
        },
        setAsides: [{ student: 'stu-1', standard: 'std-1', sourceType: 'gradebook_assessment', sourceId: 'g-1' }]
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    assert.deepEqual(result.rows, []);
    // The query is scoped to this class, subject, year, and active records only.
    assert.equal(built.calls.setAsideQuery.school, 'school-1');
    assert.equal(built.calls.setAsideQuery.class, 'class-1');
    assert.equal(built.calls.setAsideQuery.subject, 'subject-1');
    assert.equal(built.calls.setAsideQuery.academicYear, '2026-2027');
    assert.equal(built.calls.setAsideQuery.restored, false);
});

test('one student set-aside leaves another student\u2019s same assessment in place', async () => {
    const otherRow = { ...quizRow, studentId: 'stu-2' };
    const built = build({
        quizResult: {
            rows: [quizRow, otherRow],
            sources: [{ sourceType: 'gradebook_assessment', sourceId: 'g-1', title: 'Fractions quiz', date: '2026-11-09T00:00:00.000Z' }]
        },
        setAsides: [{ student: 'stu-1', standard: 'std-1', sourceType: 'gradebook_assessment', sourceId: 'g-1' }]
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].studentId, 'stu-2');
});

test('a teacher check row joins the evidence as teaching status only', async () => {
    const checkRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'teacher_check',
        sourceId: 'check-1',
        sourceTitle: 'Teacher check',
        date: new Date('2026-11-13T00:00:00.000Z'),
        percent: 75,
        purpose: 'formative',
        teachingOnly: true,
        scoredPoints: 3
    };
    const built = build({
        teacherCheckResult: {
            rows: [checkRow],
            sources: [{ sourceType: 'teacher_check', sourceId: 'check-1', title: 'Teacher check', date: '2026-11-13T00:00:00.000Z' }]
        }
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].sourceType, 'teacher_check');
    assert.equal(result.rows[0].purpose, 'formative');
    assert.equal(result.rows[0].teachingOnly, true);
    assert.equal(result.rows[0].role, null);
    assert.equal(result.sources[0].sourceType, 'teacher_check');
    assert.equal(result.sources[0].purpose, 'formative');
});

test('a flagged question leaves the scoring row but stays visible in the analysis row', async () => {
    const quizRowWithQuestions = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'in_app_quiz',
        sourceId: 'quiz-1',
        sourceTitle: 'Fractions quiz',
        date: new Date('2026-11-08T00:00:00.000Z'),
        earned: 1,
        possible: 3,
        percent: 33.33,
        precision: 'question',
        purpose: 'summative',
        teachingOnly: false,
        scoredPoints: 3,
        questions: [
            { questionKey: 'q1', isCorrect: true, chosenOption: 'A', earned: 1, possible: 1 },
            { questionKey: 'q2', isCorrect: false, chosenOption: 'B', earned: 0, possible: 1 },
            { questionKey: 'q3', isCorrect: false, chosenOption: 'C', earned: 0, possible: 1 }
        ]
    };
    const built = build({
        inAppQuizResult: {
            rows: [quizRowWithQuestions],
            sources: [{ sourceType: 'in_app_quiz', sourceId: 'quiz-1', title: 'Fractions quiz', date: '2026-11-08T00:00:00.000Z' }]
        },
        questionFlags: [{
            _id: 'flag-1',
            standard: 'std-1',
            questionKey: 'q2',
            questionText: 'Which is correct?',
            reason: 'Two options are defensible',
            flaggedByName: 'Nadia Saleh',
            flaggedAt: new Date('2026-12-01T10:00:00.000Z')
        }]
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    assert.equal(built.calls.questionFlagQuery.school, 'school-1');
    assert.equal(built.calls.questionFlagQuery.restored, false);
    assert.equal(built.calls.questionFlagQuery.standard.$in[0], 'std-1');

    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].earned, 1);
    assert.equal(result.rows[0].possible, 2);
    assert.equal(result.rows[0].percent, 50);
    assert.equal(result.rows[0].scale4, null);
    assert.equal(result.rows[0].scoredPoints, 2);
    assert.deepEqual(result.rows[0].questions.map((question) => question.questionKey), ['q1', 'q3']);

    assert.equal(result.analysisRows.length, 1);
    assert.equal(result.analysisRows[0].questions.length, 3);
    const flagged = result.analysisRows[0].questions.find((question) => question.questionKey === 'q2');
    assert.equal(flagged.flagged, true);
    assert.equal(flagged.flagId, 'flag-1');

    assert.deepEqual(result.questionFlags, [{
        id: 'flag-1',
        standardId: 'std-1',
        questionKey: 'q2',
        questionText: 'Which is correct?',
        reason: 'Two options are defensible',
        flaggedByName: 'Nadia Saleh',
        flaggedAt: new Date('2026-12-01T10:00:00.000Z')
    }]);
});

test('a row whose questions are all flagged is dropped from scoring but kept for analysis', async () => {
    const fullRow = {
        studentId: 'stu-1',
        standardId: 'std-1',
        sourceType: 'in_app_quiz',
        sourceId: 'quiz-1',
        sourceTitle: 'Fractions quiz',
        date: new Date('2026-11-08T00:00:00.000Z'),
        earned: 0,
        possible: 2,
        percent: 0,
        precision: 'question',
        purpose: 'summative',
        teachingOnly: false,
        scoredPoints: 2,
        questions: [
            { questionKey: 'q1', isCorrect: false, chosenOption: 'A', earned: 0, possible: 1 },
            { questionKey: 'q2', isCorrect: false, chosenOption: 'B', earned: 0, possible: 1 }
        ]
    };
    const built = build({
        inAppQuizResult: {
            rows: [fullRow],
            sources: [{ sourceType: 'in_app_quiz', sourceId: 'quiz-1', title: 'Fractions quiz', date: '2026-11-08T00:00:00.000Z' }]
        },
        questionFlags: [
            { _id: 'flag-1', standard: 'std-1', questionKey: 'q1' },
            { _id: 'flag-2', standard: 'std-1', questionKey: 'q2' }
        ]
    });
    const service = createCollectUnitEvidence(depsOf(built));

    const result = await service.collectUnitEvidence(scope);

    assert.deepEqual(result.rows, []);
    assert.equal(result.analysisRows.length, 1);
    assert.equal(result.analysisRows[0].questions.length, 2);
    assert.ok(result.analysisRows[0].questions.every((question) => question.flagged === true));
});

test('each source says whether any of its scores count on the report card', async () => {
    const source = (sourceType, sourceId) => ({ sourceType, sourceId, title: sourceId, date: '2026-11-08T00:00:00.000Z' });
    const built = build({
        testResult: {
            rows: [
                { ...testRow, purpose: 'formative' },
                { ...testRow, studentId: 'stu-2', purpose: 'summative' }
            ],
            sources: [source('standards_test', 'sa-1')]
        },
        quizResult: {
            rows: [{ ...quizRow, purpose: 'formative' }],
            sources: [{ ...source('gradebook_assessment', 'g-1'), workType: 'classwork' }]
        }
    });
    const { sources } = await createCollectUnitEvidence(depsOf(built)).collectUnitEvidence(scope);
    const byId = Object.fromEntries(sources.map((entry) => [entry.sourceId, entry]));
    assert.equal(byId['sa-1'].countsForReport, true);
    assert.equal(byId['g-1'].countsForReport, false);
    assert.equal(byId['g-1'].workType, 'classwork');
});
