import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import School from '../models/School.js';
import {
    DEFAULT_TEACHING_STATUS_ADVANCED,
    DEFAULT_TEACHING_STATUS_BASIC,
    TEACHING_STATUS_SETTINGS_ERROR,
    mergeTeachingStatusUpdate,
    normalizeTeachingStatusSettings,
    resolveTeachingStatusSettings,
    validateTeachingStatusUpdate
} from '../utils/teachingStatusSettings.js';
import { normalizeAcademicExcellenceSettings } from '../utils/academicExcellenceSettings.js';
import {
    getEffectiveTeachingStatusSettings,
    updateSchoolAcademicExcellenceSettings
} from '../services/academicExcellenceSettingsService.js';

const originalFindById = School.findById;

afterEach(() => {
    School.findById = originalFindById;
});

const stubSchool = (storedSettings = {}) => {
    const school = {
        settings: { academicExcellence: storedSettings },
        saved: 0,
        async save() { this.saved += 1; }
    };
    School.findById = async () => school;
    return school;
};

test('defaults follow the plan and keep the current engine in charge', () => {
    const settings = normalizeTeachingStatusSettings({});

    assert.equal(settings.useNewScoring, false);
    assert.deepEqual(settings.overrides, []);
    assert.equal(settings.basic.evidenceRule, 'live_plus_assignment');
    assert.equal(settings.basic.minQuestions, 10);
    assert.equal(settings.basic.minSources, 2);
    assert.deepEqual(settings.basic.teacherViewDropdown, { enabled: true, defaultSources: 2 });
    assert.equal(settings.basic.staleWeeks, 4);
    assert.equal(settings.basic.scoreDisplay, 'scale_0_4');
    assert.deepEqual(settings.basic.sources, {
        live_lesson: true, in_app: true, google_form: true, homework: true, classwork: true, quiz: true, skillpath: false
    });
    assert.equal(settings.basic.absentFromLive, 'last_two_assignments');
    assert.deepEqual(settings.basic.reportSources, {
        live_lesson: false, in_app: false, google_form: false, homework: false, classwork: false, quiz: true
    });
    assert.equal(settings.basic.reportPeriod, 'semester');
    assert.equal(settings.basic.meetsPercent, 75);
    assert.equal(settings.basic.standardsPeriod, 'full_year');

    assert.equal(settings.advanced.notYetPercent, 50);
    assert.equal(settings.advanced.exceedsPercent, 90);
    assert.equal(settings.advanced.weightQuestionTypes, true);
    assert.equal(settings.advanced.requireProducedAnswer, true);
    assert.equal(settings.advanced.preChecks, 'ignore');
    assert.equal(settings.advanced.roundCloseRule, 'everyone_meets');
    assert.equal(settings.advanced.roundsBeforeFlag, 2);
    assert.equal(settings.advanced.flagReminderDays, 3);
    assert.equal(settings.advanced.escalateToCoordinator, false);
    assert.equal(settings.advanced.escalateAfterDays, 7);
    assert.equal(settings.advanced.aiPracticeReviewRequired, true);
    assert.equal(settings.advanced.reportMissingWork, 'left_out');
    assert.equal(settings.advanced.reportNewerQuizzesWeighMore, false);
});

test('the academic excellence settings carry teaching status without touching the old policy', () => {
    const settings = normalizeAcademicExcellenceSettings({});
    assert.equal(settings.teachingStatus.basic.meetsPercent, 75);
    assert.equal(settings.assessmentPolicy.meetsPercent, 80);
});

test('reading is lenient: bad values fall back, numbers are clamped, out-of-order bands are repaired', () => {
    const settings = normalizeTeachingStatusSettings({
        basic: {
            minQuestions: 'lots',
            minSources: 99,
            scoreDisplay: 'stars',
            sources: { quiz: false, essays: true },
            teacherViewDropdown: { defaultSources: 9 }
        },
        advanced: { notYetPercent: 80, exceedsPercent: 60 }
    });

    assert.equal(settings.basic.minQuestions, DEFAULT_TEACHING_STATUS_BASIC.minQuestions);
    assert.equal(settings.basic.minSources, 5);
    assert.equal(settings.basic.scoreDisplay, 'scale_0_4');
    assert.equal(settings.basic.sources.quiz, false);
    assert.equal(settings.basic.sources.homework, true);
    assert.equal('essays' in settings.basic.sources, false);
    assert.equal(settings.basic.teacherViewDropdown.defaultSources, 5);
    assert.ok(settings.advanced.notYetPercent < settings.basic.meetsPercent);
    assert.ok(settings.advanced.exceedsPercent > settings.basic.meetsPercent);
});

test('updates are strict and name the bad path', () => {
    const rejects = (update, path) => assert.throws(
        () => validateTeachingStatusUpdate(update),
        (error) => error.code === TEACHING_STATUS_SETTINGS_ERROR && error.statusCode === 400 && error.details.path === path
    );

    rejects({ basic: { minQuestions: 0 } }, 'teachingStatus.basic.minQuestions');
    rejects({ basic: { minQuestions: 2.5 } }, 'teachingStatus.basic.minQuestions');
    rejects({ basic: { scoreDisplay: 'stars' } }, 'teachingStatus.basic.scoreDisplay');
    rejects({ basic: { sources: { essays: true } } }, 'teachingStatus.basic.sources.essays');
    rejects({ basic: { teacherViewDropdown: { defaultSources: 6 } } }, 'teachingStatus.basic.teacherViewDropdown.defaultSources');
    rejects({ advanced: { roundCloseRule: 'sometimes' } }, 'teachingStatus.advanced.roundCloseRule');
    rejects({ advanced: { unknownThing: 1 } }, 'teachingStatus.advanced.unknownThing');
    rejects({ advanced: { notYetPercent: 80 } }, 'teachingStatus.advanced.notYetPercent');
    rejects({ overrides: [{ basic: { minQuestions: 5 } }] }, 'teachingStatus.overrides.0');
    rejects({ useNewScoring: 'yes' }, 'teachingStatus.useNewScoring');

    assert.equal(validateTeachingStatusUpdate(normalizeTeachingStatusSettings({})), true);
    assert.equal(validateTeachingStatusUpdate({ basic: { meetsPercent: 80 }, advanced: { exceedsPercent: 95 } }), true);
});

test('a merge keeps fields the update leaves out', () => {
    const merged = mergeTeachingStatusUpdate(
        { basic: { minQuestions: 12 } },
        { basic: { sources: { homework: false } }, advanced: { roundsBeforeFlag: 3 } }
    );

    assert.equal(merged.basic.minQuestions, 12);
    assert.equal(merged.basic.sources.homework, false);
    assert.equal(merged.basic.sources.quiz, true);
    assert.equal(merged.advanced.roundsBeforeFlag, 3);
    assert.equal(merged.advanced.flagReminderDays, DEFAULT_TEACHING_STATUS_ADVANCED.flagReminderDays);
});

test('overrides resolve from the school default to grade, subject, then grade + subject', () => {
    const stored = {
        basic: { minQuestions: 10, staleWeeks: 4 },
        overrides: [
            { gradeLevel: '5', subjectId: 'math', basic: { minQuestions: 14 } },
            { subjectId: 'math', basic: { minQuestions: 8, staleWeeks: 6 } },
            { gradeLevel: '5', basic: { minQuestions: 12 }, advanced: { roundsBeforeFlag: 3 } }
        ]
    };

    const school = resolveTeachingStatusSettings(stored, { gradeLevel: '4', subjectId: 'ela' });
    assert.equal(school.basic.minQuestions, 10);
    assert.deepEqual(school.appliedOverrides, []);

    const gradeOnly = resolveTeachingStatusSettings(stored, { gradeLevel: '5', subjectId: 'ela' });
    assert.equal(gradeOnly.basic.minQuestions, 12);
    assert.equal(gradeOnly.advanced.roundsBeforeFlag, 3);

    const subjectOnly = resolveTeachingStatusSettings(stored, { gradeLevel: '4', subjectId: 'math' });
    assert.equal(subjectOnly.basic.minQuestions, 8);
    assert.equal(subjectOnly.basic.staleWeeks, 6);

    const both = resolveTeachingStatusSettings(stored, { gradeLevel: '5', subjectId: 'math' });
    assert.equal(both.basic.minQuestions, 14);
    assert.equal(both.basic.staleWeeks, 6);
    assert.equal(both.advanced.roundsBeforeFlag, 3);
    assert.equal(both.appliedOverrides.length, 3);
});

test('the settings service saves teaching status, records the change and reads it back resolved', async () => {
    const school = stubSchool({});

    const updated = await updateSchoolAcademicExcellenceSettings('school-1', {
        teachingStatus: { basic: { minQuestions: 12 } }
    }, { updatedBy: 'admin-1' });

    assert.equal(school.saved, 1);
    assert.equal(updated.teachingStatus.basic.minQuestions, 12);
    const change = updated.assessmentPolicyHistory.at(-1).changes
        .find((entry) => entry.path === 'teachingStatus.basic.minQuestions');
    assert.deepEqual({ from: change.from, to: change.to }, { from: 10, to: 12 });

    const again = await updateSchoolAcademicExcellenceSettings('school-1', {
        teachingStatus: { basic: { minQuestions: 12 } }
    });
    assert.equal(again.assessmentPolicyHistory.length, 1);

    School.findById = () => ({
        select: () => ({ lean: async () => ({ settings: { academicExcellence: school.settings.academicExcellence } }) })
    });
    const effective = await getEffectiveTeachingStatusSettings('school-1', { gradeLevel: '5' });
    assert.equal(effective.basic.minQuestions, 12);
});

test('an invalid teaching status update is rejected before anything is saved', async () => {
    const school = stubSchool({});
    await assert.rejects(
        () => updateSchoolAcademicExcellenceSettings('school-1', { teachingStatus: { basic: { minSources: 9 } } }),
        (error) => error.code === TEACHING_STATUS_SETTINGS_ERROR
    );
    assert.equal(school.saved, 0);
});

test('saving other settings leaves teaching status as it was', async () => {
    stubSchool({ teachingStatus: { basic: { minQuestions: 15 } } });
    const updated = await updateSchoolAcademicExcellenceSettings('school-1', { evidence: { liveLessons: 'full' } });
    assert.equal(updated.teachingStatus.basic.minQuestions, 15);
    assert.ok(!updated.assessmentPolicyHistory.at(-1).changes.some((entry) => entry.path.startsWith('teachingStatus')));
});

test('coverage share defaults to 60% and stays between 1 and 100', () => {
    assert.equal(normalizeTeachingStatusSettings({}).advanced.coverageMinPercent, 60);
    assert.throws(
        () => validateTeachingStatusUpdate({ advanced: { coverageMinPercent: 0 } }),
        (error) => error.code === 'TEACHING_STATUS_SETTINGS_INVALID'
    );
});

test('an override whose cut-offs go out of order is refused', () => {
    assert.throws(
        () => validateTeachingStatusUpdate({
            overrides: [{ gradeLevel: '5', basic: { meetsPercent: 60 }, advanced: { notYetPercent: 70 } }]
        }),
        (error) => error.details?.path === 'teachingStatus.overrides.0.advanced.notYetPercent'
    );
    assert.doesNotThrow(() => validateTeachingStatusUpdate({
        overrides: [{ gradeLevel: '5', basic: { meetsPercent: 80 } }]
    }));
});
