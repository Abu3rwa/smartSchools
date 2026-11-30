import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const preferenceHistorySchema = new mongoose.Schema(
    {
        allowedModes: [{ type: String, enum: ['guide', 'explain'] }],
        defaultLanguage: { type: String, enum: ['en', 'ar', 'en_ar'], default: null },
        consentVersion: { type: String, default: '' },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now }
    },
    { _id: false }
);

/**
 * The parent's choice for one child. Append-only history: no endpoint edits or
 * removes it (§13.14). `guide` is always allowed.
 */
const homeworkHelperPreferenceSchema = new mongoose.Schema(
    {
        school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
        student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
        allowedModes: {
            type: [{ type: String, enum: ['guide', 'explain'] }],
            default: ['guide'],
            validate: {
                validator: (value) => Array.isArray(value) && value.includes('guide'),
                message: 'Guide mode is always allowed.'
            }
        },
        defaultLanguage: { type: String, enum: ['en', 'ar', 'en_ar'], default: null },
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        explainConsentAt: { type: Date, default: null },
        explainConsentVersion: { type: String, default: '' },
        history: { type: [preferenceHistorySchema], default: [] }
    },
    { timestamps: true }
);

homeworkHelperPreferenceSchema.index({ school: 1, student: 1 }, { unique: true });

homeworkHelperPreferenceSchema.plugin(tenantIsolationPlugin);

const HomeworkHelperPreference = mongoose.model('HomeworkHelperPreference', homeworkHelperPreferenceSchema);
export default HomeworkHelperPreference;