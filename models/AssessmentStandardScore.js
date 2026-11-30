import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const standardScoreSchema = new mongoose.Schema({
    standard: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        required: true
    },
    points: {
        type: Number,
        min: 0,
        default: null
    }
}, { _id: false });

// Per-student per-standard points for a gradebook quiz. Only written when the
// quiz's tags carry max points; never mirrored back into Grade.
const assessmentStandardScoreSchema = new mongoose.Schema({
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
    assessmentGroupId: {
        type: String,
        trim: true,
        required: true,
        maxlength: 128
    },
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
        required: true
    },
    scores: {
        type: [standardScoreSchema],
        default: []
    },
    enteredBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

assessmentStandardScoreSchema.index(
    { school: 1, assessmentGroupId: 1, student: 1 },
    { unique: true }
);
assessmentStandardScoreSchema.index({ school: 1, class: 1, subject: 1, academicYear: 1, assessmentGroupId: 1 });

assessmentStandardScoreSchema.plugin(tenantIsolationPlugin);

const AssessmentStandardScore = mongoose.model('AssessmentStandardScore', assessmentStandardScoreSchema);
export default AssessmentStandardScore;
