import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// One row per unit × language holds the teacher-approved class wording
// (student: null). One row per student × unit holds the teacher's next step.
// `numbers` is the locked-values fingerprint at approval time; when the engine
// counts change, the stored wording is shown as out of date, never silently
// reused as current.
const unitNarrativeSchema = new mongoose.Schema({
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
        maxlength: 120
    },
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
        default: null
    },
    lang: {
        type: String,
        enum: ['en', 'ar'],
        default: 'en'
    },
    text: {
        type: String,
        trim: true,
        default: '',
        maxlength: 4000
    },
    numbers: {
        type: String,
        default: ''
    },
    nextStep: {
        type: String,
        trim: true,
        default: '',
        maxlength: 500
    },
    phraseKey: {
        type: String,
        trim: true,
        default: '',
        maxlength: 40
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    approvedAt: {
        type: Date,
        default: null
    }
}, { timestamps: true });

// A null student is a real value in Mongo, so the class-wording index is
// partial on `student: null`: one approved class row per unit and language.
// The student index ignores language: a teacher writes the next step once and
// it is shown in both languages.
unitNarrativeSchema.index(
    { school: 1, class: 1, subject: 1, academicYear: 1, unitKey: 1, lang: 1 },
    { unique: true, partialFilterExpression: { student: null } }
);
unitNarrativeSchema.index(
    { school: 1, class: 1, subject: 1, academicYear: 1, unitKey: 1, student: 1 },
    { unique: true, partialFilterExpression: { student: { $type: 'objectId' } } }
);

unitNarrativeSchema.plugin(tenantIsolationPlugin);

const UnitNarrative = mongoose.model('UnitNarrative', unitNarrativeSchema);
export default UnitNarrative;
