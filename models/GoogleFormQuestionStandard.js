import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// One row per tagged question of a Google Form assignment. A question is
// scored for at most one standard, so a form's per-question grades can be
// summed into per-standard evidence without double counting.
const googleFormQuestionStandardSchema = new mongoose.Schema({
    school: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
        required: true
    },
    assignment: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Assignment',
        required: true
    },
    questionId: {
        type: String,
        trim: true,
        required: true,
        maxlength: 128
    },
    standard: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        required: true
    },
    taggedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

googleFormQuestionStandardSchema.index(
    { school: 1, assignment: 1, questionId: 1 },
    { unique: true }
);
googleFormQuestionStandardSchema.index({ school: 1, standard: 1 });

googleFormQuestionStandardSchema.plugin(tenantIsolationPlugin);

const GoogleFormQuestionStandard = mongoose.model(
    'GoogleFormQuestionStandard',
    googleFormQuestionStandardSchema
);
export default GoogleFormQuestionStandard;
