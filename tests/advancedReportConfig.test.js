import test from 'node:test';
import assert from 'node:assert/strict';

import Student from '../models/Student.js';
import Teacher from '../models/Teacher.js';
import Class from '../models/Class.js';
import TeacherPeriodAssignment from '../models/TeacherPeriodAssignment.js';
import StudentBehavior from '../models/StudentBehavior.js';
import { ReportProfile } from '../models/ReportProfile.js';
import { ReportDraft } from '../models/ReportDraft.js';
import { ReportTemplate } from '../models/ReportTemplate.js';
import * as AITokenUsageModule from '../models/AITokenUsage.js';
import gradeService from '../services/gradeService.js';
import aiService from '../services/aiservice.js';
import { buildEvidencePack } from '../services/reportEvidence/index.js';
import { generateAdvancedReport } from '../controllers/advancedReportingController.js';
import {
    REPORT_SOURCE_DEFINITIONS,
    REPORT_SECTION_DEFINITIONS,
    REPORT_SOURCE_KEYS,
    SECTION_MAX_WORDS,
    buildSectionsPromptContext,
    planSections,
    validateReportConfig
} from '../config/reportGeneratorConfig.js';
import {
    REPORT_SOURCES,
    REPORT_SECTIONS,
    SECTION_MAX_WORDS as CLIENT_SECTION_MAX_WORDS
} from '../client/src/pages/reports/AdvancedReportGenerator/reportGeneratorConfig.js';

const SCHOOL = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const STUDENT = 'eeeeeeeeeeeeeeeeeeeeeeee';
const CLASS = 'ffffffffffffffffffffffff';
const TEACHER = 'cccccccccccccccccccccccc';
const DRAFT = '111111111111111111111111';

const chain = (value) => {
    const q = {
        select: () => q,
        sort: () => q,
        limit: () => q,
        skip: () => q,
        populate: () => q,
        setOptions: () => q,
        lean: async () => value,
        distinct: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
    };
    return q;
};

const makeRes = () => ({
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
});

const invoke = async (handler, req, res) => {
    handler(req, res, (err) => { res.error = err; });
    await new Promise((resolve) => setImmediate(resolve));
};

/* ------------------------------------------------------------------ */
/* One configuration, two copies                                       */
/* ------------------------------------------------------------------ */

test('the client mirrors the server source and section configuration', () => {
    assert.deepEqual(
        REPORT_SOURCES.map((source) => ({
            key: source.key,
            defaultEnabled: source.defaultEnabled
        })),
        REPORT_SOURCE_DEFINITIONS.map((source) => ({
            key: source.key,
            defaultEnabled: source.defaultEnabled
        }))
    );

    assert.deepEqual(
        REPORT_SECTIONS.map((section) => ({
            key: section.key,
            defaultMaxWords: section.defaultMaxWords,
            sources: section.sources
        })),
        REPORT_SECTION_DEFINITIONS.map((section) => ({
            key: section.key,
            defaultMaxWords: section.defaultMaxWords,
            sources: section.sources
        }))
    );

    assert.deepEqual(CLIENT_SECTION_MAX_WORDS, SECTION_MAX_WORDS);
});

test('an unknown source is named instead of silently skipped', () => {
    const result = validateReportConfig({ sources: ['grades', 'behaviors'] });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'UNKNOWN_SOURCE');
    assert.match(result.message, /behaviors/);
});

test('sections must be known, unique and bounded at 50-500 words', () => {
    assert.equal(validateReportConfig({ sections: [{ key: 'attendance', maxWords: 100 }] }).code, 'UNKNOWN_SECTION');

    const duplicate = validateReportConfig({
        sections: [{ key: 'overview' }, { key: 'overview' }]
    });
    assert.equal(duplicate.code, 'DUPLICATE_SECTION');

    const tooShort = validateReportConfig({ sections: [{ key: 'overview', maxWords: 20 }] });
    assert.equal(tooShort.code, 'INVALID_SECTION_WORDS');
    const tooLong = validateReportConfig({ sections: [{ key: 'overview', maxWords: 900 }] });
    assert.equal(tooLong.code, 'INVALID_SECTION_WORDS');

    assert.equal(validateReportConfig({ sections: [{ key: 'overview', maxWords: 150 }] }).ok, true);
});

test('recipient flags must be booleans', () => {
    const result = validateReportConfig({ recipients: { mother: 'yes' } });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'INVALID_RECIPIENTS');
    assert.equal(validateReportConfig({ recipients: { mother: true } }).ok, true);
});

/* ------------------------------------------------------------------ */
/* Sections follow the evidence                                        */
/* ------------------------------------------------------------------ */

const okGrades = { grades: { status: 'ok', available: true, recordCount: 3 } };
const noData = { status: 'no_data', available: false, recordCount: 0 };

test('an excluded source drops its section and is not requested', () => {
    const requested = [
        { key: 'overview', enabled: true, maxWords: 150 },
        { key: 'academic', enabled: true, maxWords: 200 },
        { key: 'behavior', enabled: true, maxWords: 150 }
    ];
    const plan = planSections({
        requestedSections: requested,
        enabledSources: ['grades'],
        results: okGrades
    });

    assert.deepEqual(plan.sections.map((section) => section.key), ['overview', 'academic']);
    assert.deepEqual(plan.dropped.map((section) => section.key), ['behavior']);
});

test('a selected source with no data still drops its section', () => {
    const plan = planSections({
        requestedSections: [{ key: 'behavior', enabled: true, maxWords: 150 }],
        enabledSources: ['behavior'],
        results: { behavior: noData }
    });
    assert.equal(plan.sections.length, 0);
});

test('overview and next steps survive as long as any evidence has data', () => {
    const plan = planSections({
        requestedSections: [
            { key: 'overview', enabled: true, maxWords: 150 },
            { key: 'nextSteps', enabled: true, maxWords: 200 }
        ],
        enabledSources: ['grades'],
        results: okGrades
    });
    assert.deepEqual(plan.sections.map((section) => section.key), ['overview', 'nextSteps']);
});

test('the section prompt names the plan, empty sources and dropped sections', () => {
    const prompt = buildSectionsPromptContext({
        sections: [{ key: 'academic', label: 'Academic Progress', maxWords: 200 }],
        dropped: [{ key: 'behavior', label: 'Behavior', maxWords: 150 }],
        results: { grades: { status: 'ok' }, behavior: { status: 'no_data' } }
    });

    assert.match(prompt, /Academic Progress \(academic\): max 200 words/);
    assert.match(prompt, /No evidence was available for: behavior/);
    assert.match(prompt, /Do not include sections for: Behavior/);
});

/* ------------------------------------------------------------------ */
/* Determinism                                                         */
/* ------------------------------------------------------------------ */

const mockEmptyCollectors = () => {
    gradeService.getStudentGradesByDateRange = async () => [
        { marks: 8, maxMarks: 10, subject: { name: 'Math' }, gradeType: 'quiz', date: new Date('2026-11-05') }
    ];
    // Every other collector stays empty; none of these tests reads a database.
    return import('../models/SpellingSession.js').then(async ({ default: SpellingSession }) => {
        SpellingSession.find = () => chain([]);
        const [{ default: SpellingRetestItem }, { default: LiveSession }, { default: LiveResponse }] =
            await Promise.all([
                import('../models/SpellingRetestItem.js'),
                import('../models/LiveSession.js'),
                import('../models/LiveResponse.js')
            ]);
        SpellingRetestItem.find = () => chain([]);
        LiveSession.find = () => chain([]);
        LiveResponse.find = () => chain([]);
    });
};

test('the same configuration gives the same evidence pack and prompt skeleton', async () => {
    await mockEmptyCollectors();
    StudentBehavior.aggregate = async () => [];

    const params = {
        schoolId: SCHOOL,
        studentId: STUDENT,
        classId: CLASS,
        startDate: new Date('2026-11-01T00:00:00.000Z'),
        endDate: new Date('2026-11-30T23:59:59.999Z'),
        sources: ['grades'],
        // Fixed zone so the check is independent of the machine.
        timeZone: 'UTC'
    };

    const first = await buildEvidencePack(params);
    const second = await buildEvidencePack(params);
    const { durations: firstDurations, ...firstContent } = first;
    const { durations: secondDurations, ...secondContent } = second;
    // Content is deterministic; timings are measured per run.
    assert.deepEqual(secondContent, firstContent);
    assert.deepEqual(Object.keys(firstDurations), ['grades']);
    assert.deepEqual(Object.keys(secondDurations), ['grades']);
    assert.ok(firstDurations.grades >= 0);

    const promptInput = {
        studentData: { firstName: 'X', currentClass: { grade: '5' }, academicYear: '2026-2027' },
        grades: [],
        period: 'November 2026',
        language: 'english',
        requestedLanguages: ['en'],
        reportType: 'monthly',
        hasSections: true
    };
    const sectionsPrompt = buildSectionsPromptContext({
        sections: [{ key: 'academic', label: 'Academic Progress', maxWords: 200 }],
        dropped: [],
        results: { grades: { status: 'ok' } }
    });
    const promptOne = aiService.constructAdvancedPrompt(promptInput) + sectionsPrompt;
    const promptTwo = aiService.constructAdvancedPrompt(promptInput) + sectionsPrompt;
    assert.equal(promptTwo, promptOne);
    assert.doesNotMatch(promptOne, /300-450 words/);
    assert.doesNotMatch(promptOne, /Required structure for each language section/);
});

test('excluding behavior runs no behavior query', async () => {
    await mockEmptyCollectors();
    let behaviorQueries = 0;
    StudentBehavior.aggregate = async () => {
        behaviorQueries += 1;
        return [];
    };

    await buildEvidencePack({
        schoolId: SCHOOL,
        studentId: STUDENT,
        classId: CLASS,
        startDate: new Date('2026-11-01T00:00:00.000Z'),
        endDate: new Date('2026-11-30T23:59:59.999Z'),
        sources: ['grades'],
        timeZone: 'UTC'
    });

    assert.equal(behaviorQueries, 0, 'an excluded source must not be queried');
});

/* ------------------------------------------------------------------ */
/* Draft snapshot                                                      */
/* ------------------------------------------------------------------ */

const studentDoc = () => ({
    _id: STUDENT,
    firstName: 'Test',
    lastName: 'Student',
    school: { _id: SCHOOL, name: 'School A' },
    currentClass: { _id: CLASS, name: 'Grade 5' },
    enrolledClasses: [CLASS],
    user: { email: 'student@family.test' }
});

test('a generated draft records the configuration it used', async () => {
    Student.findById = () => chain(studentDoc());
    Student.findOne = () => chain({ currentClass: CLASS, enrolledClasses: [CLASS] });
    Teacher.findOne = () => chain({ _id: '999999999999999999999999', user: TEACHER });
    Teacher.findById = () => chain({ user: TEACHER, assignedClasses: [] });
    Class.find = () => chain([CLASS]);
    TeacherPeriodAssignment.find = () => chain([]);
    ReportProfile.resolveEffective = async () => null;
    await mockEmptyCollectors();
    StudentBehavior.aggregate = async () => [];

    aiService.generateAdvancedReport = async () => ({
        text: '<p>Generated</p>',
        language: 'english',
        requestedLanguages: ['en'],
        tokenUsage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }
    });

    let created = null;
    ReportDraft.create = async (doc) => {
        created = doc;
        return { _id: DRAFT, status: 'draft', createdAt: new Date(), ...doc };
    };

    const sections = [
        { key: 'overview', enabled: true, maxWords: 150 },
        { key: 'academic', enabled: true, maxWords: 220 }
    ];
    const req = {
        user: {
            _id: TEACHER,
            role: 'teacher',
            roles: ['teacher'],
            school: { _id: SCHOOL },
            firstName: 'Test',
            lastName: 'Teacher'
        },
        schoolId: SCHOOL,
        body: {
            studentId: STUDENT,
            reportType: 'monthly',
            sources: ['grades'],
            sections,
            customPrompt: 'Keep it short and concrete.'
        }
    };
    const res = makeRes();
    await invoke(generateAdvancedReport, req, res);

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.ok(
        created,
        JSON.stringify({ body: res.body, error: res.error?.stack || res.error?.message || null })
    );
    assert.deepEqual(created.config.sources, ['grades']);
    assert.deepEqual(created.config.sections, sections);
    assert.equal(created.config.reportType, 'monthly');
    assert.equal(created.config.classId, CLASS);
    assert.match(created.config.customPromptHash, /^[a-f0-9]{64}$/);
    assert.equal(created.config.profileId, null);
});

test('a draft is refused when its unknown source is the only problem', async () => {
    Student.findById = () => chain(studentDoc());
    const req = {
        user: {
            _id: TEACHER,
            role: 'teacher',
            roles: ['teacher'],
            school: { _id: SCHOOL }
        },
        schoolId: SCHOOL,
        body: { studentId: STUDENT, sources: ['grades', 'nonsense'] }
    };
    const res = makeRes();
    await invoke(generateAdvancedReport, req, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'UNKNOWN_SOURCE');
    assert.match(res.body.message, /nonsense/);
});

// Keep the import used: the token usage model is part of the controller's
// dependency graph and must still load.
test('token usage model still loads', () => {
    assert.ok(AITokenUsageModule.AITokenUsage);
});
