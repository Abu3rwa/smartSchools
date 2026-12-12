import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// When a teacher last opened the Responses workspace for one unit. The next
// visit compares against this moment so "since you last looked" is honest.
const academicExcellenceVisitSchema = new mongoose.Schema({
    school: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
        required: true
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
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
    academicYear: {
        type: String,
        trim: true,
        default: '',
        maxlength: 20
    },
    // '' is the class-level "All standards" view.
    unitKey: {
        type: String,
        trim: true,
        default: '',
        maxlength: 64
    },
    lastSeenAt: {
        type: Date,
        required: true
    }
}, { timestamps: true });

academicExcellenceVisitSchema.index(
    { school: 1, user: 1, class: 1, subject: 1, academicYear: 1, unitKey: 1 },
    { unique: true }
);

academicExcellenceVisitSchema.plugin(tenantIsolationPlugin);

const AcademicExcellenceVisit = mongoose.model('AcademicExcellenceVisit', academicExcellenceVisitSchema);
export default AcademicExcellenceVisit;
