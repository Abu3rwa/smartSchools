import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import School from '../models/School.js';
import {
    normalizeAcademicExcellenceSettings,
    normalizeEvidence,
    validateEvidenceSettings,
    DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY,
    DEFAULT_ACADEMIC_EXCELLENCE_RETEACH,
    DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE,
    EVIDENCE_TYPE_MODES,
    EVIDENCE_SETTINGS_ERROR
} from '../utils/academicExcellenceSettings.js';
import {
    evidenceModeForType,
    rowFlagsForMode,
    isEvidenceTypeEnabled
} from '../services/curriculumLoop/evidence/evidenceSettings.js';
import {
    updateSchoolAcademicExcellenceSettings,
    getEffectiveEvidenceSettings
} from '../services/academicExcellenceSettingsService.js';

const originalFindById = School.findById;

afterEach(() => {
    School.findById = originalFindById;
});

const stubSchool = (storedSettings = {}) => {
    const school = {
        settings: { academicExcellence: storedSettings },
        saved: 0,
        async save() {
            this.saved += 1;
        }
    };
    School.findById = async () => school;
    return school;
};

test('evidence defaults follow the plan: quiz and test are year level, the rest teaching status only', () => {
    const { evidence } = normalizeAcademicExcellenceSettings({});

    assert.deepEqual(evidence, DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE);
    assert.equal(evidence.assignmentTypes.quiz, 'year_level');
    assert.equal(evidence.assignmentTypes.test, 'year_level');
    assert.equal(evidence.assignmentTypes.homework, 'teaching_only');
    assert.equal(evidence.assignmentTypes.classwork, 'teaching_only');
    assert.equal(evidence.assignmentTypes.project, 'teaching_only');
    assert.equal(evidence.liveLessons, 'teaching_only');
    assert.equal(evidence.gradebookMarks, false);
});

test('legacy booleans map to modes, modes pass through and unknown keys are dropped', () => {
    const { evidence } = normalizeAcademicExcellenceSettings({
        evidence: {
            assignmentTypes: { quiz: false, homework: true, classwork: 'off', essays: true },
            liveLessons: 'off',
            extra: 1
        }
    });

    assert.equal(evidence.assignmentTypes.quiz, 'teaching_only');
    assert.equal(evidence.assignmentTypes.homework, 'year_level');
    assert.equal(evidence.assignmentTypes.classwork, 'off');
    assert.equal(evidence.assignmentTypes.test, 'year_level');
    assert.equal('essays' in evidence.assignmentTypes, false);
    assert.equal('extra' in evidence, false);
    assert.equal(evidence.liveLessons, 'off');
});

test('the three evidence modes are the only stored values', () => {
    assert.deepEqual(EVIDENCE_TYPE_MODES, ['year_level', 'teaching_only', 'off']);
    const stored = normalizeEvidence({ assignmentTypes: { quiz: 'teaching_only', test: 'off' } });
    assert.equal(stored.assignmentTypes.quiz, 'teaching_only');
    assert.equal(stored.assignmentTypes.test, 'off');
});

test('invalid evidence values are rejected with a clear path', () => {
    const cases = [
        { input: { liveLessons: 'weekly' }, path: 'evidence.liveLessons' },
        { input: { assignmentTypes: { quiz: 'yes' } }, path: 'evidence.assignmentTypes.quiz' },
        { input: { assignmentTypes: { test: 'always' } }, path: 'evidence.assignmentTypes.test' },
        { input: { gradebookMarks: 'on' }, path: 'evidence.gradebookMarks' },
        { input: { readingLessons: 'teaching_only' }, path: 'evidence.readingLessons' },
        { input: { assignmentTypes: 'quiz' }, path: 'evidence.assignmentTypes' }
    ];

    for (const { input, path } of cases) {
        assert.throws(
            () => validateEvidenceSettings(input),
            (error) => error.code === EVIDENCE_SETTINGS_ERROR && error.details?.path === path
        );
    }

    assert.throws(() => validateEvidenceSettings(null), (error) => error.code === EVIDENCE_SETTINGS_ERROR);
});

test('legacy booleans are still accepted on update', () => {
    assert.equal(validateEvidenceSettings({ assignmentTypes: { quiz: false, homework: true } }), true);
});

test('a mode decides the purpose and the teaching-only flag', () => {
    const evidence = normalizeAcademicExcellenceSettings({}).evidence;

    assert.equal(evidenceModeForType(evidence, 'quiz'), 'year_level');
    assert.equal(evidenceModeForType(evidence, 'Classwork'), 'teaching_only');
    assert.equal(evidenceModeForType(evidence, 'not_a_type'), null);

    assert.deepEqual(rowFlagsForMode('year_level'), { include: true, purpose: 'summative', teachingOnly: false });
    assert.deepEqual(rowFlagsForMode('teaching_only'), { include: true, purpose: 'formative', teachingOnly: true });
    assert.deepEqual(rowFlagsForMode('off'), { include: false, purpose: null, teachingOnly: false });

    assert.equal(isEvidenceTypeEnabled(evidence, 'classwork'), true);
    assert.equal(isEvidenceTypeEnabled({ assignmentTypes: { classwork: 'off' } }, 'classwork'), false);
});

test('adding evidence settings leaves the policy and reteach settings unchanged', () => {
    const settings = normalizeAcademicExcellenceSettings({});

    assert.deepEqual(settings.assessmentPolicy, DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY);
    assert.deepEqual(settings.reteach, DEFAULT_ACADEMIC_EXCELLENCE_RETEACH);
});

test('a valid evidence update is saved and recorded in the audit history', async () => {
    const school = stubSchool({});

    const updated = await updateSchoolAcademicExcellenceSettings(
        'school-1',
        { evidence: { assignmentTypes: { homework: true }, liveLessons: 'full' } },
        { updatedBy: 'admin-1' }
    );

    assert.equal(school.saved, 1);
    assert.equal(updated.evidence.assignmentTypes.homework, 'year_level');
    assert.equal(updated.evidence.assignmentTypes.quiz, 'year_level');
    assert.equal(updated.evidence.liveLessons, 'full');
    assert.equal(updated.assessmentPolicyHistory.length, 1);
    assert.equal(updated.assessmentPolicyHistory[0].by, 'admin-1');
    const changed = updated.assessmentPolicyHistory[0].changes
        .map((change) => change.path)
        .sort();
    assert.deepEqual(changed, ['assignmentTypes.homework', 'liveLessons']);
    const homeworkChange = updated.assessmentPolicyHistory[0].changes
        .find((change) => change.path === 'assignmentTypes.homework');
    assert.equal(homeworkChange.from, 'teaching_only');
    assert.equal(homeworkChange.to, 'year_level');
});

test('the minimums for whole-class advice are saved, kept in range and recorded in the history', async () => {
    stubSchool({});

    const updated = await updateSchoolAcademicExcellenceSettings(
        'school-1',
        { reteach: { wholeClassMinStudents: 5, wholeClassMinAssessedPercent: 400 } },
        { updatedBy: 'admin-1' }
    );

    assert.deepEqual(updated.reteach, {
        wholeClassPercent: 50, wholeClassMinAssessedPercent: 100, wholeClassMinStudents: 5, individualMaxStudents: 3
    });
    assert.deepEqual(updated.assessmentPolicyHistory[0].changes, [
        { path: 'reteach.wholeClassMinAssessedPercent', from: 50, to: 100 },
        { path: 'reteach.wholeClassMinStudents', from: 3, to: 5 }
    ]);
});

test('an unchanged evidence save adds no audit entry', async () => {
    stubSchool({});

    await updateSchoolAcademicExcellenceSettings('school-1', { evidence: { liveLessons: 'full' } });
    const second = await updateSchoolAcademicExcellenceSettings('school-1', { evidence: { liveLessons: 'full' } });

    assert.equal(second.assessmentPolicyHistory.length, 1);
});

test('an invalid evidence update is rejected before anything is saved', async () => {
    const school = stubSchool({});

    await assert.rejects(
        () => updateSchoolAcademicExcellenceSettings('school-1', { evidence: { liveLessons: 'sometimes' } }),
        (error) => error.code === EVIDENCE_SETTINGS_ERROR
    );
    assert.equal(school.saved, 0);
    assert.deepEqual(school.settings.academicExcellence, {});
});

test('the effective evidence settings come from the school document or defaults', async () => {
    School.findById = () => ({
        select: () => ({
            lean: async () => ({ settings: { academicExcellence: { evidence: { gradebookMarks: true } } } })
        })
    });
    const stored = await getEffectiveEvidenceSettings('school-1');
    assert.equal(stored.gradebookMarks, true);
    assert.equal(stored.liveLessons, 'teaching_only');

    School.findById = () => ({
        select: () => ({ lean: async () => ({ settings: {} }) })
    });
    const fallback = await getEffectiveEvidenceSettings('school-1');
    assert.deepEqual(fallback, DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE);
});

test('reading lessons are on unless the school switched them off', async () => {
    assert.equal(normalizeEvidence({}).readingLessons, true);
    assert.equal(normalizeEvidence({ readingLessons: 'no' }).readingLessons, true);
    assert.equal(normalizeEvidence({ readingLessons: false }).readingLessons, false);
    assert.equal(validateEvidenceSettings({ readingLessons: false }), true);

    stubSchool({});
    const updated = await updateSchoolAcademicExcellenceSettings('school-1', { evidence: { readingLessons: false } });
    assert.equal(updated.evidence.readingLessons, false);
    assert.equal(updated.evidence.liveLessons, 'teaching_only');
    assert.deepEqual(updated.assessmentPolicyHistory[0].changes.map((change) => change.path.replace('evidence.', '')), ['readingLessons']);
});
