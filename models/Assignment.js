import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { closedYearPlugin } from '../middleware/closedYearGuard.js';

const assignmentSchema = new mongoose.Schema(
    {
        school: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'School',
            required: true,
            index: true
        },
        academicYear: {
            type: String,
            required: true,
            index: true
        },
        class: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Class',
            required: true,
            index: true
        },
        subject: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Subject',
            required: true,
            index: true
        },
        teacher: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Teacher',
            required: true,
            index: true
        },
        assignmentType: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'AssignmentType',
            required: true,
            index: true
        },
        assignmentTypeKey: {
            type: String,
            required: true,
            trim: true,
            lowercase: true
        },
        assignmentTypeName: {
            type: String,
            required: true,
            trim: true
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200
        },
        instructions: {
            type: String,
            trim: true,
            maxlength: 5000,
            default: ''
        },
        summary: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ''
        },
        assignedDate: {
            type: Date,
            default: Date.now
        },
        dueDate: {
            type: Date,
            default: null
        },
        status: {
            type: String,
            enum: ['draft', 'published', 'closed', 'archived'],
            default: 'draft',
            index: true
        },
        scope: {
            type: String,
            enum: ['class', 'selected_students'],
            default: 'class'
        },
        studentIds: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'Student'
            }
        ],
        excusedStudentIds: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'Student'
            }
        ],
        lessonPlanIds: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'LessonPlan'
            }
        ],
        maxMarks: {
            type: Number,
            required: true,
            min: 0,
            default: 10
        },
        isGraded: {
            type: Boolean,
            default: true
        },
        allowLateSubmission: {
            type: Boolean,
            default: false
        },
        notifyOnAssign: {
            type: Boolean,
            default: true
        },
        notifyAudience: {
            type: String,
            enum: ['students', 'parents', 'both'],
            default: 'both'
        },
        notifyOnGrade: {
            type: Boolean,
            default: true
        },
        publishedAt: {
            type: Date,
            default: null
        },
        publishedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null
        },
        links: [
            {
                type: {
                    type: String,
                    enum: ['external_url', 'assessment', 'practice_objective'],
                    required: true
                },
                title: { type: String, trim: true, maxlength: 200, default: '' },
                url: { type: String, trim: true, maxlength: 2000, default: '' },
                refId: { type: mongoose.Schema.Types.ObjectId, default: null },
                classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null }
            }
        ],
        attachments: [
            {
                fileName: { type: String, required: true, trim: true, maxlength: 300 },
                mimeType: { type: String, required: true, trim: true },
                size: { type: Number, required: true },
                storageKey: { type: String, required: true, trim: true },
                url: { type: String, trim: true, default: '' }
            }
        ],
        driveAttachments: [
            {
                fileId: { type: String, required: true, trim: true },
                fileName: { type: String, trim: true, default: '' },
                mimeType: { type: String, trim: true, default: '' },
                size: { type: Number, default: 0 },
                webViewLink: { type: String, trim: true, default: '' },
                iconLink: { type: String, trim: true, default: '' },
                // 'private' sources are teacher-only (AI material, answer keys).
                // Rows saved before this field existed are student-facing.
                visibility: {
                    type: String,
                    enum: ['students', 'private'],
                    default: 'students'
                },
                uploadedAt: { type: Date, default: Date.now }
            }
        ],
        metadata: {
            type: mongoose.Schema.Types.Mixed,
            default: null
        }
    },
    {
        timestamps: true
    }
);

assignmentSchema.index({ school: 1, class: 1, status: 1, dueDate: 1 });
assignmentSchema.index({ school: 1, teacher: 1, status: 1, assignedDate: -1 });
assignmentSchema.index({ school: 1, assignmentTypeKey: 1, status: 1, assignedDate: -1 });
assignmentSchema.index({ school: 1, academicYear: 1, class: 1, subject: 1 });
assignmentSchema.index({ school: 1, lessonPlanIds: 1 });

assignmentSchema.plugin(tenantIsolationPlugin);
assignmentSchema.plugin(closedYearPlugin);

const Assignment = mongoose.model('Assignment', assignmentSchema);

export default Assignment;
