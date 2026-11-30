import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import { getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import StandardLevelOverride from '../../models/StandardLevelOverride.js';

const toId = (value) => (value ? String(value) : '');

const serializeOverride = (override = {}) => ({
    standardId: toId(override.standard),
    studentId: toId(override.student),
    level: Number(override.level),
    reason: String(override.reason || ''),
    updatedBy: toId(override.updatedBy || override.createdBy),
    updatedAt: override.updatedAt || override.createdAt || null
});

const scopeFilter = ({ schoolId, classId, subjectId, academicYear, standardId, studentId }) => {
    const filter = {
        school: schoolId,
        class: classId,
        subject: subjectId,
        academicYear
    };
    if (standardId) filter.standard = standardId;
    if (studentId) filter.student = studentId;
    return filter;
};

/**
 * Teachers may override a single student's reported level per standard with a
 * recorded reason. The override is stored, audited and overlaid on the results.
 */
export const createStandardLevelOverrideService = ({
    models = { StandardLevelOverride },
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    policyLoader = getEffectiveAssessmentPolicy
} = {}) => {
    const authorize = (scope) => assertAccess({ ...scope, resolveTeacher, canTeach });

    const setOverride = async ({
        req,
        classId,
        subjectId,
        academicYear,
        standardId,
        studentId,
        level,
        reason
    }) => {
        await authorize({ req, classId, subjectId });

        const trimmedReason = String(reason || '').trim();
        assertCondition(trimmedReason.length >= 3, 400, 'A reason is required to override a level', {
            code: 'STANDARD_OVERRIDE_REASON_REQUIRED'
        });

        const policy = await policyLoader(req.schoolId);
        const maxLevel = Number(policy?.levelCount) || 4;
        const numericLevel = Number(level);
        assertCondition(
            Number.isInteger(numericLevel) && numericLevel >= 1 && numericLevel <= maxLevel,
            400,
            'The level is outside the school scale',
            { code: 'STANDARD_OVERRIDE_INVALID_LEVEL' }
        );

        const actor = req.user?._id || null;
        const override = await models.StandardLevelOverride.findOneAndUpdate(
            scopeFilter({ schoolId: req.schoolId, classId, subjectId, academicYear, standardId, studentId }),
            {
                $set: { level: numericLevel, reason: trimmedReason, updatedBy: actor },
                $setOnInsert: { createdBy: actor }
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        return { override: serializeOverride(override) };
    };

    const clearOverride = async ({ req, classId, subjectId, academicYear, standardId, studentId }) => {
        await authorize({ req, classId, subjectId });
        await models.StandardLevelOverride.deleteOne(
            scopeFilter({ schoolId: req.schoolId, classId, subjectId, academicYear, standardId, studentId })
        );
        return { removed: true };
    };

    const listOverrides = async ({ req, classId, subjectId, academicYear }) => {
        await authorize({ req, classId, subjectId });
        const rows = await models.StandardLevelOverride.find(
            scopeFilter({ schoolId: req.schoolId, classId, subjectId, academicYear })
        ).lean();
        return { overrides: rows.map(serializeOverride) };
    };

    return { setOverride, clearOverride, listOverrides };
};

export const standardLevelOverrideService = createStandardLevelOverrideService();

export default standardLevelOverrideService;
