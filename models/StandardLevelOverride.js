import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { STANDARD_LEVEL_OVERRIDE_MAX_LEVEL } from '../constants/curriculumLoop.js';

// A teacher's deliberate reported-level decision for one student × standard,
// replacing the computed level. The reason is mandatory; leadership can see it.
const standardLevelOverrideSchema = new mongoose.Schema({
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
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
        required: true
    },
    level: {
        type: Number,
        required: true,
        min: 1,
        max: STANDARD_LEVEL_OVERRIDE_MAX_LEVEL
    },
    reason: {
        type: String,
        trim: true,
        required: true,
        minlength: 3,
        maxlength: 500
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

standardLevelOverrideSchema.index(
    { school: 1, class: 1, subject: 1, academicYear: 1, standard: 1, student: 1 },
    { unique: true }
);

standardLevelOverrideSchema.plugin(tenantIsolationPlugin);

const StandardLevelOverride = mongoose.model('StandardLevelOverride', standardLevelOverrideSchema);
export default StandardLevelOverride;
