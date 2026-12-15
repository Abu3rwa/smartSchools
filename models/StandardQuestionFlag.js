import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// One question the teacher has flagged as unclear or misleading for a standard
// in a class/subject/year. A flagged question is left out of the standard's
// mastery score and of item-analysis scoring, but is never deleted: undo marks
// it restored, so who/when/why survive while the question counts again.
const standardQuestionFlagSchema = new mongoose.Schema({
    school: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
        required: true
    },
    academicYear: {
        type: String,
        trim: true,
        required: true,
        maxlength: 20
    },
    class: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Class',
        required: true
    },
    subject: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Subject',
        required: true
    },
    standard: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        required: true
    },
    questionKey: {
        type: String,
        trim: true,
        required: true,
        maxlength: 600
    },
    // Display snapshot so the teacher can see what was flagged after the
    // question stops counting.
    questionText: {
        type: String,
        trim: true,
        default: '',
        maxlength: 2000
    },
    reason: {
        type: String,
        trim: true,
        default: '',
        maxlength: 500
    },
    flaggedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    flaggedByName: {
        type: String,
        trim: true,
        default: '',
        maxlength: 200
    },
    flaggedAt: {
        type: Date,
        default: Date.now
    },
    restored: {
        type: Boolean,
        default: false
    },
    restoredBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    restoredAt: {
        type: Date,
        default: null
    }
}, { timestamps: true });

standardQuestionFlagSchema.index(
    {
        school: 1,
        class: 1,
        subject: 1,
        academicYear: 1,
        standard: 1,
        questionKey: 1
    },
    { unique: true, partialFilterExpression: { restored: false } }
);
standardQuestionFlagSchema.index({ school: 1, class: 1, subject: 1, academicYear: 1, restored: 1 });

standardQuestionFlagSchema.plugin(tenantIsolationPlugin);

const StandardQuestionFlag = mongoose.model('StandardQuestionFlag', standardQuestionFlagSchema);
export default StandardQuestionFlag;
