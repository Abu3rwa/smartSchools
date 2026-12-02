import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import School from '../models/School.js';
import {
    normalizeAcademicExcellenceSettings,
    validateEvidenceSettings,
    DEFAULT_ACADEMIC_EXCELLENCE_ASSESSMENT_POLICY,
    DEFAULT_ACADEMIC_EXCELLENCE_RETEACH,
    DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE,
    EVIDENCE_SETTINGS_ERROR
} from '../utils/academicExcellenceSettings.js';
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

test('evidence defaults follow the plan: quiz and test on, the rest off', () => {
    const { evidence } = normalizeAcademicExcellenceSettings({});

    assert.deepEqual(evidence, DEFAULT_ACADEMIC_EXCELLENCE_EVIDENCE);
    assert.equal(evidence.assignmentTypes.quiz, true);
    assert.equal(evidence.assignmentTypes.test, true);
    assert.equal(evidence.assignmentTypes.homework, false);
    assert.equal(evidence.assignmentTypes.classwork, false);
    assert.equal(evidence.assignmentTypes.project, false);
    assert.equal(evidence.liveLessons, 'teaching_only');
    assert.equal(evidence.gradebookMarks, false);
});

test('unknown evidence keys are dropped and known switches keep their value', () => {
    const { evidence } = normalizeAcademicExcellenceSettings({
        evidence: {
            assignmentTypes: { quiz: false, essays: true },
            liveLessons: 'off',
            extra: 1
        }
    });

    assert.equal(evidence.assignmentTypes.quiz, false);
    assert.equal(evidence.assignmentTypes.test, true);
    assert.equal('essays' in evidence.assignmentTypes, false);
    assert.equal('extra' in evidence, false);
    assert.equal(evidence.liveLessons, 'off');
});

test('invalid evidence values are rejected with a clear path', () => {
    const cases = [
        { input: { liveLessons: 'weekly' }, path: 'evidence.liveLessons' },
        { input: { assignmentTypes: { quiz: 'yes' } }, path: 'evidence.assignmentTypes.quiz' },
        { input: { gradebookMarks: 'on' }, path: 'evidence.gradebookMarks' },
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
    assert.equal(updated.evidence.assignmentTypes.homework, true);
    assert.equal(updated.evidence.assignmentTypes.quiz, true);
    assert.equal(updated.evidence.liveLessons, 'full');
    assert.equal(updated.assessmentPolicyHistory.length, 1);
    assert.equal(updated.assessmentPolicyHistory[0].by, 'admin-1');
    const changed = updated.assessmentPolicyHistory[0].changes
        .map((change) => change.path)
        .sort();
    assert.deepEqual(changed, ['assignmentTypes.homework', 'liveLessons']);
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
