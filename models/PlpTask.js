import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// One piece of work the student already has in the app. Its title and progress are read live.
const linkedWorkSchema = new mongoose.Schema({
    kind: { type: String, enum: ['spelling', 'reading', 'writing', 'academic'], required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
    // When the finished work marked the task done. It does so once, so a teacher can open the task again.
    doneAt: { type: Date, default: null },
}, { _id: false });

const plpTaskSchema = new mongoose.Schema({
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    plpGoal: { type: mongoose.Schema.Types.ObjectId, ref: 'PlpGoal', required: true },
    plpRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'PlpStudentRecord', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    assignedByTeacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    instructions: { type: String, default: '', trim: true, maxlength: 4000 },
    dueDate: { type: Date, default: null },
    linkedWork: { type: linkedWorkSchema, default: null },
    status: {
        type: String,
        enum: ['assigned', 'in_progress', 'submitted_by_student', 'reviewed', 'completed', 'needs_revision'],
        default: 'assigned'
    },
    studentCompletionNote: { type: String, default: '', trim: true, maxlength: 1000 },
    studentComment: { type: String, default: '', trim: true, maxlength: 1000 },
    teacherFeedback: { type: String, default: '', trim: true, maxlength: 2000 },
    teacherFollowUpAction: { type: String, default: '', trim: true, maxlength: 2000 },
    completionEvidenceLinks: [{ type: String, trim: true }],
    notifiedAt: { type: Date, default: null },
    notificationStatus: { type: String, enum: ['pending', 'queued', 'failed', 'skipped'], default: 'pending' },
    notificationError: { type: String, default: '', maxlength: 300 },
    notificationEventKey: { type: String, default: '', maxlength: 200 },
    completedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

plpTaskSchema.plugin(tenantIsolationPlugin);
plpTaskSchema.index({ school: 1, student: 1, status: 1, dueDate: 1 });
plpTaskSchema.index({ school: 1, plpGoal: 1, createdAt: -1 });

export default mongoose.model('PlpTask', plpTaskSchema);
