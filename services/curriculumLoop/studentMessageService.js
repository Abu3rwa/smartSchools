import Notification from '../../models/Notification.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import { NOTIFICATION_TYPES } from '../../constants/notificationTypes.js';
import { RETEACH_CLOSED_REASONS, STUDENT_MESSAGE_KINDS } from '../../constants/curriculumLoop.js';
import { assertCondition } from '../curriculum/curriculumErrors.js';
import { SUPPORT_STEPS } from './decisions/supportOutcome.js';
import { reteachCycleService } from './reteachCycleService.js';

const MESSAGE_TYPE = NOTIFICATION_TYPES.STUDENT_PRACTICE_MESSAGE;
const REMINDER_INTERVAL_MS = 18 * 60 * 60 * 1000;

// `text` is the stored record. The student dashboard shows its own EN/AR
// wording from `kind` and the subject, so neither may name a standard code.
const MESSAGE_RULES = {
    [STUDENT_MESSAGE_KINDS.PRACTICE_REMINDER]: {
        step: SUPPORT_STEPS.PRACTICE_SENT,
        repeatAfterMs: REMINDER_INTERVAL_MS,
        title: 'Practice reminder',
        text: (subject) => `Your teacher is waiting for your ${subject} practice.`
    },
    [STUDENT_MESSAGE_KINDS.QUIZ_REMINDER]: {
        step: SUPPORT_STEPS.QUIZ_SENT,
        repeatAfterMs: REMINDER_INTERVAL_MS,
        title: 'Quiz reminder',
        text: (subject) => `Your teacher is waiting for your ${subject} quiz.`
    },
    [STUDENT_MESSAGE_KINDS.WELL_DONE]: {
        step: SUPPORT_STEPS.DONE,
        // A round closes by itself when everyone passed, and praise comes after.
        afterPassing: true,
        repeatAfterMs: Infinity,
        title: 'Well done!',
        text: (subject) => `Your extra work in ${subject} paid off. Well done!`
    }
};

const toId = (value) => (value ? String(value) : '');

const isStillRecent = (message, kind, now) => (
    now.getTime() - new Date(message.createdAt).getTime() < MESSAGE_RULES[kind].repeatAfterMs
);

/**
 * Short in-app messages to students in a support round. Who may receive one is
 * read from the round's own outcomes, so a request can narrow the group but
 * never widen it.
 */
export const createStudentMessageService = ({
    models = { Notification, Student, Subject },
    cycles = reteachCycleService,
    now = () => new Date()
} = {}) => {
    /** Map of "cycleId:kind" to the student ids who should not be messaged again yet. */
    const listRecentRecipients = async ({ schoolId, cycleIds }) => {
        const recipients = new Map();
        if (cycleIds.length === 0) return recipients;

        const messages = await models.Notification.find({
            school: schoolId,
            type: MESSAGE_TYPE,
            'metadata.cycleId': { $in: cycleIds.map(toId) }
        }).select('student metadata createdAt').lean();

        for (const message of messages) {
            const { cycleId, kind } = message.metadata;
            if (!isStillRecent(message, kind, now())) continue;
            const key = `${cycleId}:${kind}`;
            if (!recipients.has(key)) recipients.set(key, []);
            recipients.get(key).push(toId(message.student));
        }
        return recipients;
    };

    const send = async ({ req, cycleId, kind, studentIds }) => {
        const rule = MESSAGE_RULES[kind];
        const { cycle } = await cycles.getCycle({ req, id: cycleId });
        const hasPassed = cycle.closedReason === RETEACH_CLOSED_REASONS.PASSED;
        assertCondition(cycle.status === 'open' || (rule.afterPassing && hasPassed), 409, 'This reteach cycle is closed', {
            code: 'RETEACH_CYCLE_CLOSED'
        });

        const eligible = new Set(cycle.outcomes.students
            .filter((student) => student.step === rule.step)
            .map((student) => toId(student.studentId)));
        const requested = [...new Set(studentIds.map(toId))];
        const recent = await listRecentRecipients({ schoolId: req.schoolId, cycleIds: [cycleId] });
        const alreadySent = new Set(recent.get(`${toId(cycleId)}:${kind}`) || []);

        const result = {
            sent: [],
            alreadySent: requested.filter((id) => alreadySent.has(id)),
            notEligible: requested.filter((id) => !alreadySent.has(id) && !eligible.has(id)),
            noAccount: []
        };
        const candidates = requested.filter((id) => eligible.has(id) && !alreadySent.has(id));
        if (candidates.length === 0) return result;

        const [students, subject] = await Promise.all([
            models.Student.find({ _id: { $in: candidates }, school: req.schoolId }).select('user').lean(),
            models.Subject.findOne({ _id: cycle.subjectId, school: req.schoolId }).select('name').lean()
        ]);
        const userByStudent = new Map(students.map((student) => [toId(student._id), student.user]));
        const subjectName = String(subject?.name || '');
        // The practice or quiz the student still has to do.
        const waitingFor = new Map(cycle.outcomes.students.map((student) => [toId(student.studentId), student.waiting?.itemId]));

        result.sent = candidates.filter((id) => userByStudent.get(id));
        result.noAccount = candidates.filter((id) => !userByStudent.get(id));
        if (result.sent.length === 0) return result;

        await models.Notification.insertMany(result.sent.map((studentId) => ({
            school: req.schoolId,
            recipient: userByStudent.get(studentId),
            recipientEmail: 'internal-notification@system.local',
            student: studentId,
            type: MESSAGE_TYPE,
            subject: rule.title,
            message: rule.text(subjectName),
            channels: ['push'],
            metadata: {
                kind,
                cycleId: toId(cycleId),
                subjectName,
                assignmentId: waitingFor.get(studentId) || null
            },
            createdBy: req.user._id
        })));
        return result;
    };

    return { listRecentRecipients, send };
};

export const studentMessageService = createStudentMessageService();
