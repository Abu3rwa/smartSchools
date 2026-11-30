import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { UNIT_ASSESSMENT_ROLES, UNIT_ASSESSMENT_SOURCE_TYPES } from '../constants/curriculumLoop.js';

// Links a real assessment to a curriculum unit. Lives outside the map so a
// published map can gain links without a new version.
const curriculumUnitAssessmentSchema = new mongoose.Schema({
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
    unitKey: {
        type: String,
        trim: true,
        required: true,
        maxlength: 64
    },
    role: {
        type: String,
        enum: UNIT_ASSESSMENT_ROLES,
        required: true
    },
    sourceType: {
        type: String,
        enum: UNIT_ASSESSMENT_SOURCE_TYPES,
        required: true
    },
    standardAssignment: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StandardAssignment',
        default: null
    },
    assessmentGroupId: {
        type: String,
        trim: true,
        default: null,
        maxlength: 128
    },
    googleFormAssignment: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Assignment',
        default: null
    },
    titleSnapshot: {
        type: String,
        trim: true,
        default: '',
        maxlength: 200
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

curriculumUnitAssessmentSchema.index(
    { school: 1, class: 1, subject: 1, academicYear: 1, unitKey: 1, sourceType: 1, standardAssignment: 1, assessmentGroupId: 1, googleFormAssignment: 1 },
    { unique: true }
);
curriculumUnitAssessmentSchema.index({ school: 1, class: 1, subject: 1, academicYear: 1, unitKey: 1 });

curriculumUnitAssessmentSchema.plugin(tenantIsolationPlugin);

const CurriculumUnitAssessment = mongoose.model('CurriculumUnitAssessment', curriculumUnitAssessmentSchema);
export default CurriculumUnitAssessment;
