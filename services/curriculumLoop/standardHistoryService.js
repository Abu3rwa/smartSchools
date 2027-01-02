import { curriculumRepository } from '../curriculum/curriculumRepository.js';
import {
    loadUnitForRequest,
    getUnitStandards,
    assertClassSubjectStaffAccess
} from './unitLookup.js';
import { collectUnitEvidence } from './evidence/collectUnitEvidence.js';
import { resolveResultsPeriod } from './evidence/resultsPeriod.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import PracticeAttempt from '../../models/PracticeAttempt.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import LiveSession from '../../models/LiveSession.js';
import Assignment from '../../models/Assignment.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import Standard from '../../models/Standard.js';
import StandardEvidenceSetAside from '../../models/StandardEvidenceSetAside.js';

const toId = (value) => (value ? String(value) : '');

const text = (value) => String(value || '').trim();

const sameText = (left, right) => Boolean(text(left)) && text(left).toLowerCase() === text(right).toLowerCase();

// Sources store a choice differently: app quizzes keep the option letter,
// while Google Forms and live lessons keep the option's own words (several
// joined with " | "). Either way the answer is matched against the options
// the student saw.
const answerParts = (value) => text(value).split(' | ').map(text).filter(Boolean);

const CHOICE_TYPE = /choice|true|false|select|mcq|boolean/i;
const BARE_LABEL = /^[A-Da-d]$/;

const formatOption = (option) => (
    !option.text || sameText(option.label, option.text) ? (option.text || option.label) : `${option.label}. ${option.text}`
);

// "D" alone tells the teacher nothing: show the option's own words with its
// letter. A value that is no option of the question (a typed answer) is shown as is.
const describeAnswer = (views, flag, raw) => {
    const picked = views.filter((view) => view[flag]);
    return picked.length > 0 ? picked.map(formatOption).join(' | ') : text(raw);
};

/**
 * One question, ready to show: the stem, every option in the order the student
 * saw it with the student's choice and the correct answer marked, and flags
 * for a blank answer and for choice questions whose options were not stored
 * (for example an old import). Built from the fields the source already keeps;
 * nothing is copied into the evidence record.
 */
const describeQuestion = ({ row, question, textByKey }) => {
    const chosenParts = answerParts(question.chosenOption);
    const correctParts = answerParts(question.correctAnswer);
    const options = (Array.isArray(question.options) ? question.options : []).map((option, position) => {
        const label = text(option?.label);
        // Live-lesson option labels are opaque ids; the student saw A, B, C...
        // A true/false option is its own label and keeps it.
        const singleLetter = /^[A-Za-z]$/.test(label);
        const keepsLabel = sameText(label, option?.text);
        const shownLabel = singleLetter
            ? label.toUpperCase()
            : (keepsLabel ? label : String.fromCharCode(65 + (position % 26)));
        const optionText = text(option?.text) || (/^[A-Za-z]$/.test(label) ? '' : label);
        const matches = (parts) => parts.some((part) => sameText(label, part) || sameText(optionText, part));
        return { label: shownLabel, text: optionText, isChosen: matches(chosenParts), isCorrect: matches(correctParts) };
    });
    const number = Number(question.questionNumber);
    const type = text(question.questionType);
    const optionsMissing = options.length === 0
        && (CHOICE_TYPE.test(type) || chosenParts.some((part) => BARE_LABEL.test(part)) || correctParts.some((part) => BARE_LABEL.test(part)));
    return {
        questionKey: text(question.questionKey),
        number: Number.isFinite(number) && question.questionNumber !== null ? number : null,
        questionText: questionLabel(row, question, textByKey),
        type,
        options,
        optionsMissing,
        isBlank: chosenParts.length === 0,
        chosenOption: question.chosenOption ?? null,
        chosenAnswer: describeAnswer(options, 'isChosen', question.chosenOption),
        correctAnswer: describeAnswer(options, 'isCorrect', question.correctAnswer)
    };
};

const ATTEMPT_SOURCE_TYPES = ['standards_test', 'standards_practice', 'in_app_quiz'];

const liveQuestionText = (slide) => text(slide?.question?.prompt) || text(slide?.title);

// The authored question wording for each row, resolved from the source that
// served it. Identity of the student is never involved: this only turns a
// stored question id or slide id back into the worded prompt the teacher wrote.
const resolveQuestionTexts = async ({ schoolId, studentId, standardId, rows, models }) => {
    const byKey = new Map();

    const attemptAssignmentIds = new Set(
        rows.filter((row) => ATTEMPT_SOURCE_TYPES.includes(row.sourceType)).map((row) => toId(row.sourceId))
    );
    if (attemptAssignmentIds.size > 0) {
        const attempts = await models.PracticeAttempt.find({
            school: schoolId,
            student: studentId,
            standard: standardId,
            assignment: { $in: [...attemptAssignmentIds] }
        })
            .select('assignment questionId questionText')
            .lean();
        for (const attempt of attempts) {
            const questionId = toId(attempt.questionId);
            const questionText = text(attempt.questionText);
            if (questionId && questionText) {
                byKey.set(`${toId(attempt.assignment)}:${questionId}`, questionText);
            }
        }
    }

    // In-app quiz attempts can be missing their text; the pool holds it.
    const quizAssignmentIds = [...new Set(
        rows.filter((row) => row.sourceType === 'in_app_quiz').map((row) => toId(row.sourceId))
    )];
    if (quizAssignmentIds.length > 0) {
        const pools = await models.StandardQuestionPool.find({
            school: schoolId,
            assignment: { $in: quizAssignmentIds }
        })
            .select('assignment questions._id questions.questionText')
            .lean();
        for (const pool of pools) {
            const assignmentId = toId(pool.assignment);
            for (const question of Array.isArray(pool.questions) ? pool.questions : []) {
                const questionId = toId(question?._id);
                const questionText = text(question?.questionText);
                const key = `${assignmentId}:${questionId}`;
                if (questionId && questionText && !byKey.has(key)) byKey.set(key, questionText);
            }
        }
    }

    const sessionIds = [...new Set(
        rows.filter((row) => row.sourceType === 'live_lesson').map((row) => toId(row.sourceId))
    )];
    if (sessionIds.length > 0) {
        const sessions = await models.LiveSession.find({ school: schoolId, _id: { $in: sessionIds } })
            .select('lessonSnapshot.slides')
            .lean();
        for (const session of sessions) {
            const slides = Array.isArray(session.lessonSnapshot?.slides) ? session.lessonSnapshot.slides : [];
            for (const slide of slides) {
                const questionText = liveQuestionText(slide);
                const key = `${toId(session._id)}:${toId(slide?._id)}`;
                if (questionText) byKey.set(key, questionText);
            }
        }
    }

    const formIds = [...new Set(
        rows.filter((row) => row.sourceType === 'google_form').map((row) => toId(row.sourceId))
    )];
    if (formIds.length > 0) {
        const forms = await models.Assignment.find({ school: schoolId, _id: { $in: formIds } })
            .select('metadata.googleForm.questions')
            .lean();
        for (const form of forms) {
            const questions = Array.isArray(form.metadata?.googleForm?.questions)
                ? form.metadata.googleForm.questions
                : [];
            for (const question of questions) {
                const questionText = text(question?.title);
                const key = `${toId(form._id)}:${String(question?.questionId || '')}`;
                if (questionText) byKey.set(key, questionText);
            }
        }
    }

    return byKey;
};

// A standards-test question key is already the authored text; practice, quiz,
// live and form keys are ids that need looking up in the resolved map.
const questionLabel = (row, question, textByKey) => {
    const key = text(question?.questionKey);
    if (!key) return '';
    if (row.sourceType === 'standards_test') return key;
    if (row.sourceType === 'reading_lesson') return text(question.questionText) || key;
    if (key.startsWith('text:')) return key.slice('text:'.length);
    return textByKey.get(`${toId(row.sourceId)}:${key}`) || key;
};

const loadSupportSourceIds = async ({ schoolId, classId, subjectId, academicYear, standardId, models }) => {
    const cycles = await models.ReteachCycle.find({
        school: schoolId,
        class: classId,
        subject: subjectId,
        academicYear,
        standard: standardId
    }).select('actions.refId').lean();

    const ids = new Set();
    for (const cycle of cycles) {
        for (const action of Array.isArray(cycle.actions) ? cycle.actions : []) {
            const refId = toId(action.refId);
            if (refId) ids.add(refId);
        }
    }
    return ids;
};

const resolveStandardInfo = async ({ req, unit, standardId, models }) => {
    if (unit) {
        const unitStandard = getUnitStandards(unit)
            .find((standard) => standard.id && String(standard.id) === String(standardId));
        assertCondition(unitStandard, 404, 'The standard is not part of this unit', { code: 'UNIT_STANDARD_NOT_FOUND' });
        return { id: String(unitStandard.id), code: unitStandard.code, name: unitStandard.name };
    }
    const standard = await models.Standard.findOne({ _id: standardId, school: req.schoolId })
        .select('code name')
        .lean();
    assertCondition(standard, 404, 'The standard was not found', { code: 'STANDARD_NOT_FOUND' });
    return { id: toId(standard._id), code: String(standard.code || ''), name: String(standard.name || '') };
};

// An "All standards" request has no unit; a synthetic one-standard unit lets
// the evidence engine collect just this standard without a real map unit.
const singleStandardUnit = (standardId) => ({
    unitKey: '',
    title: '',
    items: [{ standards: [{ standardId }] }]
});

/**
 * Full answer history for one student × standard: every evidence row that
 * shaped their status, newest first, with the missed questions in worded form
 * and a marker for any row that came from a support action.
 */
export const createStandardHistoryService = ({
    repository = curriculumRepository,
    evidenceLoader = collectUnitEvidence,
    periodLoader = resolveResultsPeriod,
    models = { PracticeAttempt, StandardQuestionPool, LiveSession, Assignment, ReteachCycle, Standard, StandardEvidenceSetAside },
    loadUnit = loadUnitForRequest,
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject
} = {}) => {
    const getHistory = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        standardId,
        studentId,
        viewPeriod = null
    }) => {
        await assertAccess({ req, classId, subjectId, resolveTeacher, canTeach });

        let unit = null;
        let year = String(academicYear || '');
        if (unitKey) {
            const loaded = await loadUnit({ req, classId, subjectId, academicYear, unitKey, repository });
            unit = loaded.unit;
            year = String(loaded.map.academicYear || academicYear || '');
        }

        const standard = await resolveStandardInfo({ req, unit, standardId, models });
        const evidenceUnit = unit || singleStandardUnit(standardId);

        // The grid sends the period it is showing, so both list the same work.
        const { includes } = await periodLoader({
            schoolId: req.schoolId,
            academicYear: year,
            school: req.school,
            schoolAcademicYear: req.schoolAcademicYear,
            requested: viewPeriod
        });
        const evidence = await evidenceLoader({
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear: year,
            unit: evidenceUnit,
            school: req.school,
            studentIds: [studentId],
            ...(includes ? { includesDate: includes } : {})
        });

        const student = evidence.students.find((entry) => entry.id === String(studentId));
        assertCondition(student, 404, 'The student is not in this class', { code: 'STUDENT_NOT_IN_CLASS' });

        const rows = evidence.rows.filter((row) => String(row.standardId) === String(standardId));

        const [textByKey, supportSourceIds, setAsideDocs] = await Promise.all([
            resolveQuestionTexts({ schoolId: req.schoolId, studentId, standardId, rows, models }),
            loadSupportSourceIds({ schoolId: req.schoolId, classId, subjectId, academicYear: year, standardId, models }),
            models.StandardEvidenceSetAside.find({
                school: req.schoolId,
                class: classId,
                subject: subjectId,
                academicYear: year,
                student: studentId,
                standard: standardId,
                restored: false
            })
                .select('_id sourceType sourceId sourceTitle evidenceDate percent reason setAsideByName setAsideAt')
                .lean()
        ]);

        const evidenceEntries = rows.map((row) => {
            const rowQuestions = Array.isArray(row.questions) ? row.questions : [];
            const correct = rowQuestions
                .filter((question) => question && question.isCorrect === true)
                .map((question) => ({
                    questionKey: text(question.questionKey),
                    questionText: questionLabel(row, question, textByKey)
                }));
            const missed = rowQuestions
                .filter((question) => question && question.isCorrect === false)
                .map((question) => describeQuestion({ row, question, textByKey }));

            return {
                id: `${row.sourceType}:${toId(row.sourceId)}:${new Date(row.date).toISOString()}`,
                date: new Date(row.date).toISOString(),
                studentId: student.id,
                standardId: standard.id,
                sourceType: row.sourceType,
                sourceId: toId(row.sourceId),
                sourceTitle: String(row.sourceTitle || ''),
                countsYear: row.purpose === 'summative' && row.teachingOnly !== true,
                precision: row.precision || null,
                percent: row.percent,
                fromSupport: supportSourceIds.has(toId(row.sourceId)),
                missedQuestions: missed,
                correctQuestions: correct,
                setAside: null
            };
        });

        // An answer set the teacher set aside no longer comes back from the
        // engine, so it is listed here from its own record: greyed, with the
        // reason, who set it aside, when, and the undo id.
        const setAsideEntries = (Array.isArray(setAsideDocs) ? setAsideDocs : []).map((doc) => {
            const at = doc.evidenceDate || doc.setAsideAt || null;
            return {
                id: `set_aside:${toId(doc._id)}`,
                date: at ? new Date(at).toISOString() : null,
                studentId: student.id,
                standardId: standard.id,
                sourceType: doc.sourceType,
                sourceId: toId(doc.sourceId),
                sourceTitle: String(doc.sourceTitle || ''),
                countsYear: false,
                precision: null,
                percent: doc.percent ?? null,
                fromSupport: supportSourceIds.has(toId(doc.sourceId)),
                missedQuestions: [],
                correctQuestions: [],
                setAside: {
                    id: toId(doc._id),
                    reason: String(doc.reason || ''),
                    byName: String(doc.setAsideByName || ''),
                    at: doc.setAsideAt || null
                }
            };
        });

        const entries = [...evidenceEntries, ...setAsideEntries]
            .sort((a, b) => {
                const aTime = a.date ? new Date(a.date).getTime() : 0;
                const bTime = b.date ? new Date(b.date).getTime() : 0;
                return bTime - aTime;
            });

        return {
            student: { id: student.id, name: student.name },
            standard,
            entries
        };
    };

    return { getHistory };
};

export const standardHistoryService = createStandardHistoryService();

export default standardHistoryService;
