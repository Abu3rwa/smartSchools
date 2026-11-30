import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import Grade from '../../models/Grade.js';
import Class from '../../models/Class.js';
import Standard from '../../models/Standard.js';
import AssessmentStandardMap from '../../models/AssessmentStandardMap.js';
import AssessmentStandardScore from '../../models/AssessmentStandardScore.js';

const MAX_TAGGED_STANDARDS = 10;
const MAX_ROSTER_ENTRIES = 200;

const groupScope = ({ schoolId, classId, subjectId, assessmentGroupId }) => ({
    school: schoolId,
    class: classId,
    subject: subjectId,
    assessmentGroupId: String(assessmentGroupId)
});

const toPointValue = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const points = Number(value);
    return Number.isFinite(points) ? points : null;
};

const standardSummary = (standardDoc = {}, maxPoints = null) => ({
    standardId: String(standardDoc._id || ''),
    code: String(standardDoc.code || ''),
    name: String(standardDoc.name || ''),
    gradeLevel: Number.isFinite(Number(standardDoc.gradeLevel)) ? Number(standardDoc.gradeLevel) : null,
    maxPoints: maxPoints === null || maxPoints === undefined ? null : Number(maxPoints)
});

export const createAssessmentStandardsService = ({
    models = {
        Grade,
        Class,
        Standard,
        AssessmentStandardMap,
        AssessmentStandardScore
    },
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const loadGroup = async ({ schoolId, classId, subjectId, assessmentGroupId }) => {
        const groupRow = await models.Grade.findOne(groupScope({ schoolId, classId, subjectId, assessmentGroupId }))
            .select('title category gradeType date maxMarks academicYear')
            .lean();
        assertCondition(groupRow, 404, 'The gradebook assessment was not found', { code: 'GROUP_NOT_FOUND' });
        return groupRow;
    };

    const loadMap = async ({ schoolId, classId, subjectId, assessmentGroupId }) => models.AssessmentStandardMap
        .findOne(groupScope({ schoolId, classId, subjectId, assessmentGroupId }))
        .lean();

    const countScoreDocs = ({ schoolId, assessmentGroupId }) => models.AssessmentStandardScore
        .countDocuments({ school: schoolId, assessmentGroupId: String(assessmentGroupId) });

    const loadStandardDocs = async ({ schoolId, standardIds }) => {
        if (!standardIds.length) return [];
        return models.Standard.find({ _id: { $in: standardIds }, school: schoolId })
            .select('code name gradeLevel subject isActive')
            .lean();
    };

    const tagsPayload = async ({ groupRow, map, schoolId, assessmentGroupId }) => {
        const tagged = Array.isArray(map?.standards) ? map.standards : [];
        const docs = await loadStandardDocs({
            schoolId,
            standardIds: tagged.map((entry) => entry.standard)
        });
        const byId = new Map(docs.map((doc) => [String(doc._id), doc]));

        const standards = tagged
            .filter((entry) => byId.has(String(entry.standard)))
            .map((entry) => standardSummary(byId.get(String(entry.standard)), entry.maxPoints));

        return {
            assessmentGroupId: String(assessmentGroupId),
            title: String(groupRow.title || groupRow.category || groupRow.gradeType || ''),
            maxMarks: Number(groupRow.maxMarks) || 0,
            standards,
            pointsConfigured: standards.length > 0 && standards.every((entry) => entry.maxPoints !== null),
            hasScores: (await countScoreDocs({ schoolId, assessmentGroupId })) > 0
        };
    };

    const normalizeTagInput = ({ standards, groupRow }) => {
        assertCondition(
            Array.isArray(standards) && standards.length >= 1 && standards.length <= MAX_TAGGED_STANDARDS,
            400,
            `Tag between 1 and ${MAX_TAGGED_STANDARDS} standards`,
            { code: 'TAG_COUNT_INVALID' }
        );

        const standardIds = standards.map((entry) => String(entry?.standardId || '').trim());
        assertCondition(standardIds.every(Boolean), 400, 'Choose a standard for every tag', { code: 'TAG_STANDARD_REQUIRED' });
        assertCondition(
            new Set(standardIds).size === standardIds.length,
            400,
            'The same standard is tagged twice',
            { code: 'TAG_DUPLICATE_STANDARD' }
        );

        const points = standards.map((entry) => toPointValue(entry?.maxPoints));
        const withPoints = points.filter((value) => value !== null);
        assertCondition(
            withPoints.length === 0 || withPoints.length === points.length,
            400,
            'Set points for every standard or leave them all blank',
            { code: 'TAG_POINTS_MIXED' }
        );

        if (withPoints.length > 0) {
            assertCondition(
                withPoints.every((value) => value >= 0),
                400,
                'Standard points cannot be negative',
                { code: 'TAG_POINTS_INVALID' }
            );
            const total = withPoints.reduce((sum, value) => sum + value, 0);
            assertCondition(
                total <= Number(groupRow.maxMarks || 0),
                400,
                'The standard points exceed the assessment maximum',
                { code: 'TAG_POINTS_OVER_MAX' }
            );
        }

        return standards.map((entry, index) => ({
            standardId: standardIds[index],
            maxPoints: points[index]
        }));
    };

    const assertStandardsBelong = async ({ schoolId, subjectId, classId, normalized }) => {
        const docs = await loadStandardDocs({
            schoolId,
            standardIds: normalized.map((entry) => entry.standardId)
        });
        const byId = new Map(docs.map((doc) => [String(doc._id), doc]));

        const missing = normalized.filter((entry) => !byId.has(entry.standardId));
        assertCondition(
            missing.length === 0,
            400,
            'Some standards were not found in this school',
            { code: 'TAG_STANDARD_NOT_FOUND', details: missing.map((entry) => entry.standardId) }
        );

        const wrongSubject = docs.filter((doc) => String(doc.subject) !== String(subjectId));
        assertCondition(
            wrongSubject.length === 0,
            400,
            'A tagged standard belongs to another subject',
            { code: 'TAG_STANDARD_SUBJECT_MISMATCH', details: wrongSubject.map((doc) => String(doc._id)) }
        );

        const archived = docs.filter((doc) => doc.isActive === false);
        assertCondition(
            archived.length === 0,
            400,
            'A tagged standard is archived',
            { code: 'TAG_STANDARD_INACTIVE', details: archived.map((doc) => String(doc._id)) }
        );

        const classDoc = classId
            ? await models.Class.findOne({ _id: classId, school: schoolId }).select('grade').lean()
            : null;
        const classGrade = Number(classDoc?.grade);
        const outsideGrade = Number.isFinite(classGrade)
            ? docs
                .filter((doc) => Number.isFinite(Number(doc.gradeLevel)) && Number(doc.gradeLevel) !== classGrade)
                .map((doc) => String(doc._id))
            : [];

        return { byId, outsideGrade };
    };

    /**
     * Removes stored per-standard points for standards that are no longer
     * tagged with points. Returns how many student-standard entries were cut.
     */
    const pruneRemovedScores = async ({ schoolId, assessmentGroupId, previousMap, normalized }) => {
        const previousScored = new Set(
            (previousMap?.standards || [])
                .filter((entry) => entry.maxPoints !== null && entry.maxPoints !== undefined)
                .map((entry) => String(entry.standard))
        );
        const nextScored = new Set(
            normalized
                .filter((entry) => entry.maxPoints !== null)
                .map((entry) => entry.standardId)
        );
        const removed = [...previousScored].filter((standardId) => !nextScored.has(standardId));
        if (removed.length === 0) return 0;

        const removedSet = new Set(removed);
        const scoreDocs = await models.AssessmentStandardScore
            .find({ school: schoolId, assessmentGroupId: String(assessmentGroupId) })
            .lean();

        let removedEntries = 0;
        for (const doc of scoreDocs) {
            const current = Array.isArray(doc.scores) ? doc.scores : [];
            const kept = current.filter((entry) => !removedSet.has(String(entry.standard)));
            if (kept.length === current.length) continue;

            removedEntries += current.length - kept.length;
            if (kept.length === 0) {
                await models.AssessmentStandardScore.deleteOne({ _id: doc._id });
            } else {
                await models.AssessmentStandardScore.updateOne({ _id: doc._id }, { $set: { scores: kept } });
            }
        }
        return removedEntries;
    };

    const getTags = async ({ req, classId, subjectId, assessmentGroupId }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const groupRow = await loadGroup({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId });
        const map = await loadMap({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId });
        return tagsPayload({ groupRow, map, schoolId: req.schoolId, assessmentGroupId });
    };

    const setTags = async ({ req, classId, subjectId, academicYear, assessmentGroupId, standards }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const groupRow = await loadGroup({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId });

        const normalized = normalizeTagInput({ standards, groupRow });
        const { byId, outsideGrade } = await assertStandardsBelong({
            schoolId: req.schoolId,
            subjectId,
            classId,
            normalized
        });

        const year = String(groupRow.academicYear || academicYear || '');
        const previousMap = await loadMap({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId });

        const userId = req.user?._id || null;
        const savedMap = await models.AssessmentStandardMap.findOneAndUpdate(
            {
                school: req.schoolId,
                class: classId,
                subject: subjectId,
                academicYear: year,
                assessmentGroupId: String(assessmentGroupId)
            },
            {
                $set: {
                    standards: normalized.map((entry) => ({
                        standard: entry.standardId,
                        maxPoints: entry.maxPoints
                    })),
                    updatedBy: userId
                },
                $setOnInsert: { createdBy: userId }
            },
            { upsert: true, new: true }
        ).lean();

        // Points are pruned only after the new tags are stored, so a failed
        // save cannot delete scores that the old tags still cover.
        const removedScoreEntries = await pruneRemovedScores({
            schoolId: req.schoolId,
            assessmentGroupId,
            previousMap,
            normalized
        });

        const payload = await tagsPayload({
            groupRow,
            map: savedMap,
            schoolId: req.schoolId,
            assessmentGroupId
        });

        return {
            ...payload,
            standards: normalized.map((entry) => standardSummary(byId.get(entry.standardId), entry.maxPoints)),
            warnings: outsideGrade.length
                ? [{ code: 'STANDARD_OUTSIDE_GRADE', standardIds: outsideGrade }]
                : [],
            removedScoreEntries
        };
    };

    const loadConfiguredMap = async ({ schoolId, classId, subjectId, assessmentGroupId }) => {
        const map = await loadMap({ schoolId, classId, subjectId, assessmentGroupId });
        assertCondition(
            map && Array.isArray(map.standards) && map.standards.length > 0,
            404,
            'Tag the quiz with standards first',
            { code: 'TAGS_REQUIRED' }
        );
        assertCondition(
            map.standards.every((entry) => entry.maxPoints !== null && entry.maxPoints !== undefined),
            400,
            'Set points for every tagged standard before entering scores',
            { code: 'STANDARD_POINTS_NOT_CONFIGURED' }
        );
        return map;
    };

    const loadRoster = async ({ schoolId, classId, subjectId, assessmentGroupId }) => models.Grade
        .find(groupScope({ schoolId, classId, subjectId, assessmentGroupId }))
        .select('student marks maxMarks')
        .populate('student', 'firstName lastName')
        .lean();

    const getScores = async ({ req, classId, subjectId, assessmentGroupId }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const groupRow = await loadGroup({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId });
        const map = await loadConfiguredMap({
            schoolId: req.schoolId,
            classId,
            subjectId,
            assessmentGroupId
        });

        const [gradeRows, scoreDocs, standardDocs] = await Promise.all([
            loadRoster({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId }),
            models.AssessmentStandardScore
                .find({ school: req.schoolId, assessmentGroupId: String(assessmentGroupId) })
                .lean(),
            loadStandardDocs({ schoolId: req.schoolId, standardIds: map.standards.map((entry) => entry.standard) })
        ]);

        const byId = new Map(standardDocs.map((doc) => [String(doc._id), doc]));
        const students = gradeRows.map((row) => {
            const student = row.student || {};
            return {
                studentId: String(student._id || row.student || ''),
                name: `${String(student.firstName || '')} ${String(student.lastName || '')}`.trim(),
                marks: Number(row.marks) || 0,
                maxMarks: Number(row.maxMarks) || 0
            };
        });

        return {
            assessmentGroupId: String(assessmentGroupId),
            title: String(groupRow.title || groupRow.category || groupRow.gradeType || ''),
            maxMarks: Number(groupRow.maxMarks) || 0,
            pointsConfigured: true,
            standards: map.standards
                .filter((entry) => byId.has(String(entry.standard)))
                .map((entry) => standardSummary(byId.get(String(entry.standard)), entry.maxPoints)),
            students,
            scores: scoreDocs.map((doc) => ({
                studentId: String(doc.student),
                scores: (Array.isArray(doc.scores) ? doc.scores : []).map((entry) => ({
                    standardId: String(entry.standard),
                    points: entry.points === null || entry.points === undefined ? null : Number(entry.points)
                }))
            })),
            hasScores: scoreDocs.length > 0
        };
    };

    const validateScoreEntries = ({ entries, map, rosterStudentIds }) => {
        assertCondition(
            Array.isArray(entries) && entries.length >= 1 && entries.length <= MAX_ROSTER_ENTRIES,
            400,
            'Choose at least one student',
            { code: 'SCORE_ENTRIES_INVALID' }
        );

        const maxPointsByStandard = new Map(
            map.standards.map((entry) => [String(entry.standard), Number(entry.maxPoints)])
        );
        const seenStudents = new Set();

        return entries.map((entry) => {
            const studentId = String(entry?.studentId || '');
            assertCondition(rosterStudentIds.has(studentId), 400, 'A student is not part of this assessment', {
                code: 'SCORE_STUDENT_NOT_IN_GROUP',
                details: { studentId }
            });
            assertCondition(!seenStudents.has(studentId), 400, 'A student appears twice', {
                code: 'SCORE_STUDENT_DUPLICATED',
                details: { studentId }
            });
            seenStudents.add(studentId);

            const rowScores = Array.isArray(entry?.scores) ? entry.scores : [];
            const seenStandards = new Set();
            const normalized = rowScores.map((scoreEntry) => {
                const standardId = String(scoreEntry?.standardId || '');
                assertCondition(maxPointsByStandard.has(standardId), 400, 'A score is for a standard that is not tagged with points', {
                    code: 'SCORE_STANDARD_NOT_TAGGED',
                    details: { standardId }
                });
                assertCondition(!seenStandards.has(standardId), 400, 'A standard appears twice for one student', {
                    code: 'SCORE_STANDARD_DUPLICATED',
                    details: { standardId }
                });
                seenStandards.add(standardId);

                const points = toPointValue(scoreEntry?.points);
                if (points !== null) {
                    const max = maxPointsByStandard.get(standardId);
                    assertCondition(points >= 0 && points <= max, 400, 'A score is outside the standard points', {
                        code: 'SCORE_OUT_OF_RANGE',
                        details: { standardId, max }
                    });
                }
                return { standardId, points };
            });

            return { studentId, scores: normalized };
        });
    };

    const setScores = async ({ req, classId, subjectId, academicYear, assessmentGroupId, entries }) => {
        await assertClassSubjectStaffAccess({ req, classId, subjectId, resolveTeacher, canTeach });
        const groupRow = await loadGroup({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId });
        const map = await loadConfiguredMap({
            schoolId: req.schoolId,
            classId,
            subjectId,
            assessmentGroupId
        });

        const gradeRows = await models.Grade
            .find(groupScope({ schoolId: req.schoolId, classId, subjectId, assessmentGroupId }))
            .select('student')
            .lean();
        const rosterStudentIds = new Set(gradeRows.map((row) => String(row.student?._id || row.student)));

        const normalizedEntries = validateScoreEntries({ entries, map, rosterStudentIds });
        const year = String(groupRow.academicYear || academicYear || '');
        const userId = req.user?._id || null;

        for (const entry of normalizedEntries) {
            await models.AssessmentStandardScore.findOneAndUpdate(
                {
                    school: req.schoolId,
                    assessmentGroupId: String(assessmentGroupId),
                    student: entry.studentId
                },
                {
                    $set: {
                        class: classId,
                        subject: subjectId,
                        academicYear: year,
                        scores: entry.scores.map((score) => ({ standard: score.standardId, points: score.points })),
                        enteredBy: userId
                    }
                },
                { upsert: true, new: true }
            );
        }

        return {
            assessmentGroupId: String(assessmentGroupId),
            updatedStudents: normalizedEntries.length
        };
    };

    return { getTags, setTags, getScores, setScores };
};

export const assessmentStandardsService = createAssessmentStandardsService();
