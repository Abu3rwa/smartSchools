import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { EVIDENCE_SOURCE_TYPES } from '../constants/curriculumLoop.js';

// One answer set the teacher has taken out of the evidence engine for a
// student × standard. The row is never deleted: undo marks it restored, so
// the reason and who/when survive while the evidence counts again.
const standardEvidenceSetAsideSchema = new mongoose.Schema({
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
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
        required: true
    },
    standard: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        required: true
    },
    sourceType: {
        type: String,
        enum: EVIDENCE_SOURCE_TYPES,
        required: true
    },
    sourceId: {
        type: String,
        trim: true,
        required: true,
        maxlength: 128
    },
    // Display snapshot so the teacher can still see what was set aside after
    // the engine has stopped returning the row.
    sourceTitle: {
        type: String,
        trim: true,
        default: '',
        maxlength: 300
    },
    evidenceDate: {
        type: Date,
        default: null
    },
    percent: {
        type: Number,
        default: null,
        min: 0,
        max: 100
    },
    reason: {
        type: String,
        trim: true,
        required: true,
        minlength: 3,
        maxlength: 500
    },
    setAsideBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    setAsideByName: {
        type: String,
        trim: true,
        default: '',
        maxlength: 200
    },
    setAsideAt: {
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

standardEvidenceSetAsideSchema.index(
    {
        school: 1,
        class: 1,
        subject: 1,
        academicYear: 1,
        student: 1,
        standard: 1,
        sourceType: 1,
        sourceId: 1
    },
    { unique: true, partialFilterExpression: { restored: false } }
);
standardEvidenceSetAsideSchema.index({ school: 1, class: 1, subject: 1, academicYear: 1, restored: 1 });

standardEvidenceSetAsideSchema.plugin(tenantIsolationPlugin);

const StandardEvidenceSetAside = mongoose.model('StandardEvidenceSetAside', standardEvidenceSetAsideSchema);
export default StandardEvidenceSetAside;
