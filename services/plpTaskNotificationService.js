import Notification from '../models/Notification.js';
import Student from '../models/Student.js';
import logger from '../utils/logger.js';

const notifyStudentForTask = async ({ schoolId, task, type, subject, message, actorId, eventKey }) => {
    const student = await Student.findOne({ school: schoolId, _id: task.student })
        .select('_id user email studentEmail')
        .lean();
    if (!student?.user) return { status: 'skipped', reason: 'Student portal account is not linked' };
    const recipientEmail = student?.email || student?.studentEmail || 'internal-notification@system.local';
    if (eventKey && await Notification.exists({
        school: schoolId,
        recipient: student.user,
        'metadata.eventKey': eventKey,
    })) return { status: 'queued' };
    await Notification.create({
        school: schoolId,
        recipient: student.user,
        recipientEmail,
        student: student._id,
        type,
        subject,
        message,
        channels: ['push'],
        metadata: { source: 'plp_task', taskId: task._id, plpRecordId: task.plpRecord, eventKey },
        createdBy: actorId,
    });
    return { status: 'queued' };
};

export const queueTaskNotification = async ({ schoolId, task, type, subject, message, actorId, eventKey }) => {
    const stableEventKey = eventKey || task.notificationEventKey || `${task._id}:${type}:${Date.now()}`;
    task.notificationEventKey = stableEventKey;
    try {
        const result = await notifyStudentForTask({
            schoolId,
            task,
            type,
            subject,
            message,
            actorId,
            eventKey: stableEventKey,
        });
        task.notificationStatus = result.status;
        task.notificationError = result.reason || '';
        task.notifiedAt = result.status === 'queued' ? new Date() : null;
        await task.save();
        return result;
    } catch (error) {
        logger.error('PLP task notification could not be queued', {
            taskId: String(task._id),
            error: error.message,
        });
        task.notificationStatus = 'failed';
        task.notificationError = 'Notification could not be queued. Retry is available.';
        task.notifiedAt = null;
        await task.save();
        return { status: 'failed', reason: task.notificationError };
    }
};
