import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const taggedStandardSchema = new mongoose.Schema({
    standard: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        required: true
    },
    maxPoints: {
        type: Number,
        min: 0,
        default: null
    }
}, { _id: false });

// Standards attached to a gradebook quiz (one quiz = one assessmentGroupId).
// Read-only for this release's unit hub; the tag editor arrives in a later slice.
const assessmentStandardMapSchema = new mongoose.Schema({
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
    standards: {
        type: [taggedStandardSchema],
        default: []
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

assessmentStandardMapSchema.index(
    { school: 1, class: 1, subject: 1, academicYear: 1, assessmentGroupId: 1 },
    { unique: true }
);

assessmentStandardMapSchema.plugin(tenantIsolationPlugin);

const AssessmentStandardMap = mongoose.model('AssessmentStandardMap', assessmentStandardMapSchema);
export default AssessmentStandardMap;
