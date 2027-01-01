import mongoose from 'mongoose';
import Assignment from '../models/Assignment.js';
import Class from '../models/Class.js';
import Grade from '../models/Grade.js';
import GoogleFormGrading from '../models/GoogleFormGrading.js';
import GoogleFormSubmission from '../models/GoogleFormSubmission.js';
import PracticeSession from '../models/PracticeSession.js';
import Standard from '../models/Standard.js';
import StandardAssignment from '../models/StandardAssignment.js';
import StandardLevelOverride from '../models/StandardLevelOverride.js';
import StandardsGradebookEntry from '../models/StandardsGradebookEntry.js';
import Subject from '../models/Subject.js';
import { withoutCode } from '../utils/questionQuality.js';
import { getEffectiveAssessmentPolicy } from './academicExcellenceSettingsService.js';
import { getAssessmentConfig } from './assessment/gradebookTotals.js';
import { isAssessmentResultVisible } from './assessment/resultVisibility.js';
import { googleFormResultState } from './assessment/studentFormResult.js';
import { collectUnitEvidence } from './curriculumLoop/evidence/collectUnitEvidence.js';
import { resolveResultsPeriod } from './curriculumLoop/evidence/resultsPeriod.js';
import { countsSkillpath, prepareScoreSettings, scoreCell } from './curriculumLoop/decisions/scoreCell.js';
import { currentStatusFor, reportedLevelFor } from './curriculumLoop/decisions/standardLevelPolicy.js';
import { loadPassDates } from './curriculumLoop/supportPasses.js';
import { defaultViewSources, loadTeachingStatus } from './curriculumLoop/unitResultsService.js';
import { loadSkillpathPractice } from './skillpath/practiceFigures.js';

const TEST_SOURCES = ['standards_test', 'in_app_quiz'];
const HANDED_IN = ['submitted', 'released'];

const toId = (value) => String(value?._id || value || '');
const isNumber = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

const groupBy = (rows, key) => {
    const groups = new Map();
    for (const row of rows) {
        const id = toId(row[key]);
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(row);
    }
    return groups;
};

/** A test counts for the student once it is handed in and its result may be seen. */
export const isTestShown = ({ assignment, entries = [], sessions = [], now }) => {
    if (!assignment) return false;
    if (assignment.practiceConfig?.sessionType !== 'assessment' && entries.length === 0) {
        return sessions.some((session) => session.status === 'completed');
    }
    return entries.length > 0 && entries.every((entry) => (
        HANDED_IN.includes(entry.status) && isAssessmentResultVisible(getAssessmentConfig(assignment), entry, now)
    ));
};

/** A form counts once its result is out and no answer with points still waits for a mark. */
export const isFormShown = ({ assignment, submission, grading, grade }) => {
    if (googleFormResultState({ submission, grading, grade }) !== 'graded') return false;
    const approved = new Set((grading?.questions || [])
        .filter((question) => isNumber(question.approvedScore))
        .map((question) => String(question.questionId)));
    const questions = new Map((assignment?.metadata?.googleForm?.questions || [])
        .map((question) => [String(question.questionId), question]));
    return (submission.answers || []).every((answer) => {
        const question = questions.get(String(answer.questionId));
        if (!(Number(question?.points) > 0)) return true;
        if (question.type === 'short_answer') return approved.has(String(answer.questionId));
        return isNumber(answer.score) || typeof answer.correct === 'boolean';
    });
};

/**
 * A student's own report level for each skill of one subject. It follows the
 * teacher's "All standards" view, except that work whose result the student may
 * not see yet is left out, so a level never gives away a hidden score.
 */
export const createStudentSkillsService = ({
    models = {
        Assignment, Class, Grade, GoogleFormGrading, GoogleFormSubmission, PracticeSession, Standard,
        StandardAssignment, StandardLevelOverride, StandardsGradebookEntry, Subject
    },
    evidenceLoader = collectUnitEvidence,
    policyLoader = getEffectiveAssessmentPolicy,
    teachingStatusLoader = loadTeachingStatus,
    periodLoader = resolveResultsPeriod,
    skillpathLoader = loadSkillpathPractice,
    passLoader = loadPassDates
} = {}) => {
    /** The class's subjects that have skills, the ones with the most skill work first. */
    const loadSubjects = async ({ schoolId, classId, academicYear }) => {
        const [classDoc, used] = await Promise.all([
            models.Class.findOne({ _id: classId, school: schoolId }).select('subjects.subject').lean(),
            models.StandardAssignment.aggregate([
                {
                    $match: {
                        school: new mongoose.Types.ObjectId(toId(schoolId)),
                        class: new mongoose.Types.ObjectId(toId(classId)),
                        academicYear
                    }
                },
                { $group: { _id: '$subject', count: { $sum: 1 } } }
            ])
        ]);
        const counts = new Map(used.map((row) => [toId(row._id), row.count]));
        const ids = [...new Set([
            ...(classDoc?.subjects || []).map((entry) => toId(entry.subject)),
            ...counts.keys()
        ])].filter(Boolean);
        if (ids.length === 0) return [];

        const withSkills = await models.Standard.distinct('subject', { school: schoolId, subject: { $in: ids } });
        const subjects = await models.Subject.find({ school: schoolId, _id: { $in: withSkills } })
            .select('_id name')
            .lean();
        return subjects
            .map((subject) => ({ id: toId(subject._id), name: String(subject.name || '') }))
            .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || a.name.localeCompare(b.name));
    };

    const sourceIdsOf = (rows, types) => [...new Set(
        rows.filter((row) => types.includes(row.sourceType)).map((row) => toId(row.sourceId))
    )];

    const workKey = (studentId, sourceId) => `${toId(studentId)}:${toId(sourceId)}`;
    const ofStudents = (studentIds) => (studentIds.length === 1 ? studentIds[0] : { $in: studentIds });
    /** Rows by student and assignment. */
    const byWork = (rows, studentIds) => {
        const groups = new Map();
        for (const row of rows) {
            const key = workKey(row.student || studentIds[0], row.assignment);
            groups.set(key, [...(groups.get(key) || []), row]);
        }
        return groups;
    };

    const loadShownTests = async ({ schoolId, studentIds, ids, now }) => {
        if (ids.length === 0) return [];
        const own = { school: schoolId, student: ofStudents(studentIds), assignment: { $in: ids } };
        const [assignments, entries, sessions] = await Promise.all([
            models.StandardAssignment.find({ school: schoolId, _id: { $in: ids } })
                .select('_id assessmentConfig practiceConfig.sessionType')
                .lean(),
            models.StandardsGradebookEntry.find(own)
                .select('student assignment status metadata.pendingReviewCount')
                .lean(),
            models.PracticeSession.find(own).select('student assignment status').lean()
        ]);
        const entriesByWork = byWork(entries, studentIds);
        const sessionsByWork = byWork(sessions, studentIds);
        return studentIds.flatMap((studentId) => assignments
            .map((assignment) => ({ assignment, key: workKey(studentId, assignment) }))
            .filter(({ assignment, key }) => isTestShown({
                assignment, entries: entriesByWork.get(key), sessions: sessionsByWork.get(key), now
            }))
            .map(({ key }) => key));
    };

    const loadShownForms = async ({ schoolId, studentIds, ids }) => {
        if (ids.length === 0) return [];
        const own = { school: schoolId, student: ofStudents(studentIds), assignment: { $in: ids } };
        const [assignments, submissions, gradings, grades] = await Promise.all([
            models.Assignment.find({ school: schoolId, _id: { $in: ids } })
                .select('_id metadata.googleForm.questions.questionId metadata.googleForm.questions.type metadata.googleForm.questions.points')
                .lean(),
            models.GoogleFormSubmission.find(own)
                .select('student assignment answers.questionId answers.score answers.correct')
                .lean(),
            models.GoogleFormGrading.find(own)
                .select('student assignment status questions.questionId questions.approvedScore')
                .lean(),
            models.Grade.find(own).select('student assignment').lean()
        ]);
        const [submissionByWork, gradingByWork, gradeByWork] = [submissions, gradings, grades].map((rows) => byWork(rows, studentIds));
        return studentIds.flatMap((studentId) => assignments
            .map((assignment) => ({ assignment, key: workKey(studentId, assignment) }))
            .filter(({ assignment, key }) => isFormShown({
                assignment,
                submission: submissionByWork.get(key)?.at(-1),
                grading: gradingByWork.get(key)?.at(-1),
                grade: gradeByWork.get(key)?.at(-1)
            }))
            .map(({ key }) => key));
    };

    /** The evidence rows whose result each student may already see. */
    const onlyShownRows = async ({ schoolId, studentIds, rows, now }) => {
        const [tests, forms] = await Promise.all([
            loadShownTests({ schoolId, studentIds, ids: sourceIdsOf(rows, TEST_SOURCES), now }),
            loadShownForms({ schoolId, studentIds, ids: sourceIdsOf(rows, ['google_form']) })
        ]);
        const shownTests = new Set(tests);
        const shownForms = new Set(forms);
        return rows.filter((row) => {
            if (TEST_SOURCES.includes(row.sourceType)) return shownTests.has(workKey(row.studentId, row.sourceId));
            if (row.sourceType === 'google_form') return shownForms.has(workKey(row.studentId, row.sourceId));
            return true;
        });
    };

    /** The students' work on each standard of a subject, without results they may not see yet. */
    const loadOwnWork = async ({
        schoolId, school, schoolAcademicYear, studentIds, classId, subjectId, academicYear, now, requested = null
    }) => {
        const standards = await models.Standard.find({ school: schoolId, subject: subjectId })
            .select('_id code name masteryThreshold')
            .lean();
        const settings = teachingStatusLoader({ schoolId, classId, subjectId }).catch(() => null);
        const period = settings.then((value) => periodLoader({
            schoolId,
            academicYear,
            school,
            schoolAcademicYear,
            requested,
            standardsPeriod: value?.basic?.standardsPeriod
        }));
        const [evidence, policy] = await Promise.all([
            evidenceLoader({
                schoolId,
                classId,
                subjectId,
                academicYear,
                unit: { unitKey: '', title: '', items: [{ standards: standards.map(({ _id }) => ({ standardId: toId(_id) })) }] },
                school,
                studentIds,
                includesDate: period.then((value) => value.includes)
            }),
            policyLoader(schoolId)
        ]);
        const asked = new Set(studentIds);
        const rows = groupBy(await onlyShownRows({
            schoolId, studentIds, rows: evidence.rows.filter((row) => asked.has(toId(row.studentId))), now
        }), 'studentId');
        const workOf = new Map(studentIds.map((studentId) => [studentId, groupBy(rows.get(studentId) || [], 'standardId')]));
        return { standards, policy, workOf, settings: await settings, period: await period };
    };

    const loadSkills = async (scope) => {
        const { schoolId, classId, subjectId, academicYear, studentId } = scope;
        const [{ standards, policy, workOf }, overrides] = await Promise.all([
            loadOwnWork({ ...scope, studentIds: [toId(studentId)] }),
            models.StandardLevelOverride.find({
                school: schoolId, class: classId, subject: subjectId, academicYear, student: studentId
            }).select('standard level').lean()
        ]);
        const rowsByStandard = workOf.get(toId(studentId));
        const overrideByStandard = new Map(overrides.map((row) => [toId(row.standard), Number(row.level)]));

        const skills = [];
        for (const standard of standards) {
            const id = toId(standard);
            const level = overrideByStandard.get(id) ?? reportedLevelFor({
                evidenceRows: rowsByStandard.get(id) || [],
                standard: { id, masteryThreshold: standard.masteryThreshold },
                policy
            }).level;
            // Students see the skill's name, never its code.
            const name = withoutCode(standard.name, standard.code);
            if (level !== null && name) skills.push({ id, name, level });
        }
        return {
            levelCount: Number(policy?.levelCount) || 4,
            skills: skills.sort((a, b) => a.name.localeCompare(b.name))
        };
    };

    /** One subject at a time: each one reads all of the student's work in it. */
    const getMySkills = async ({
        schoolId, school = null, schoolAcademicYear = null, student, academicYear, subjectId = '', now = new Date()
    }) => {
        const classId = toId(student.currentClass);
        const subjects = classId ? await loadSubjects({ schoolId, classId, academicYear }) : [];
        const chosen = subjects.find((subject) => subject.id === toId(subjectId)) || subjects[0];
        if (!chosen) return { subjects: [], subjectId: null, levelCount: 4, skills: [] };

        const result = await loadSkills({
            schoolId, school, schoolAcademicYear, studentId: student._id, classId, subjectId: chosen.id, academicYear, now
        });
        return { subjects, subjectId: chosen.id, ...result };
    };

    /**
     * What the teacher's "Current status" view says about each skill, for a
     * group of students: studentId -> standardId -> status. Only results each
     * student may already see are used.
     */
    const getReleasedStatuses = async ({ schoolId, studentIds: asked, now = new Date(), ...scope }) => {
        const studentIds = [...new Set(asked.map(toId))];
        if (studentIds.length === 0) return new Map();
        const { standards, policy, workOf, settings, period } = await loadOwnWork({ schoolId, studentIds, now, ...scope });
        const newScoring = settings?.useNewScoring === true;
        const scoreSettings = newScoring ? prepareScoreSettings(settings) : null;
        const viewSources = defaultViewSources(settings);
        const rowsFor = (studentId, standardId) => workOf.get(toId(studentId))?.get(standardId) || [];
        const workedIds = standards.map(toId).filter((id) => studentIds.some((studentId) => rowsFor(studentId, id).length > 0));
        const practice = newScoring && countsSkillpath(scoreSettings)
            ? await skillpathLoader({ schoolId, studentIds, standardIds: workedIds, includes: period.includes })
            : new Map();
        // Only a pass whose own result the student may already see.
        const isShown = ({ sourceType, sourceId }, { studentId, standardId }) => rowsFor(studentId, standardId)
            .some((row) => row.sourceType === sourceType && toId(row.sourceId) === toId(sourceId));
        const passedAtByCell = await passLoader({
            scope: {
                schoolId, classId: scope.classId, subjectId: scope.subjectId, academicYear: scope.academicYear,
                studentId: ofStudents(studentIds)
            },
            rowsFor,
            policy,
            canUse: (result, cell) => workOf.has(cell.studentId) && isShown(result, cell)
        });

        const statusOf = (studentId, standard) => {
            const id = toId(standard);
            const rows = rowsFor(studentId, id);
            const cell = `${studentId}:${id}`;
            const passedAt = passedAtByCell.get(cell) || null;
            if (newScoring) {
                return scoreCell(rows, scoreSettings, {
                    standardId: id,
                    now,
                    ...(passedAt ? { resetAt: passedAt } : {}),
                    ...(viewSources !== null ? { viewSources } : {}),
                    ...(practice.has(cell) ? { skillpath: practice.get(cell) } : {})
                }).status;
            }
            const { status, basis } = currentStatusFor({
                evidenceRows: rows, standard: { id, masteryThreshold: standard.masteryThreshold }, passedAt
            });
            // The grid calls it "Almost" from the school's own Developing cut.
            return status === 'not_yet' && Number(basis.percent) >= (Number(policy?.developingPercent) || 50) ? 'approaching' : status;
        };
        return new Map(studentIds.map((studentId) => [studentId, new Map(standards
            .filter((standard) => rowsFor(studentId, toId(standard)).length > 0)
            .map((standard) => [toId(standard), statusOf(studentId, standard)]))]));
    };

    /**
     * The standards one student needs to practise: the ones the teacher's
     * "Current status" view calls "Not yet", and the ones it calls "Almost".
     * The same rules decide both; only results the student may see are used.
     */
    const getStandardsToPractise = async ({ studentId, ...scope }) => {
        const statuses = [...(await getReleasedStatuses({ ...scope, studentIds: [studentId] })).get(toId(studentId))];
        const idsWith = (...wanted) => statuses.filter(([, status]) => wanted.includes(status)).map(([id]) => id);
        return { notYet: idsWith('not_yet'), almost: idsWith('approaching'), met: idsWith('met', 'meets', 'exceeds') };
    };

    return { getMySkills, getReleasedStatuses, getStandardsToPractise };
};

export const { getMySkills, getReleasedStatuses, getStandardsToPractise } = createStudentSkillsService();
