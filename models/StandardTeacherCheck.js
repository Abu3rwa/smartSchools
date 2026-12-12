import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// A teacher's own 0–4 score for one student × standard, one per student per
// year in a class. By default it is teaching-status evidence only; the teacher
// can opt it into the year level per check.
const standardTeacherCheckSchema = new mongoose.Schema({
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
    score: {
        type: Number,
        required: true,
        min: 0,
        max: 4
    },
    countsYear: {
        type: Boolean,
        default: false
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

standardTeacherCheckSchema.index(
    { school: 1, class: 1, subject: 1, academicYear: 1, student: 1, standard: 1 },
    { unique: true }
);

standardTeacherCheckSchema.plugin(tenantIsolationPlugin);

const StandardTeacherCheck = mongoose.model('StandardTeacherCheck', standardTeacherCheckSchema);
export default StandardTeacherCheck;
