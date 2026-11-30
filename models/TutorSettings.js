import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { isValidTimeZone } from '../utils/schoolTimezone.js';

/**
 * One row per school. `enabled` is the school-wide switch the admin owns; a class
 * can still be paused or locked on top of it, but nothing turns the tutor on for a
 * class while this row is off.
 */
const tutorSettingsSchema = new mongoose.Schema(
    {
        school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, unique: true },
        enabled: { type: Boolean, default: false },
        practiceEnabled: { type: Boolean, default: true },
        // The wallet is the only limit: a student works at their own pace until
        // their questions run out, with no daily reset.
        defaultCredits: { type: Number, default: 30, min: 0, max: 1000 },
        // The homework helper is a separate switch inside the same tutor feature.
        homeworkEnabled: { type: Boolean, default: false },
        homeworkExplainAllowed: { type: Boolean, default: false },
        homeworkReadCost: { type: Number, default: 2, min: 1, max: 10 },
        homeworkDailyUploadLimit: { type: Number, default: 5, min: 1, max: 50 },
        homeworkSchoolDailyReadLimit: { type: Number, default: 300, min: 1, max: 100000 },
        // The daily upload cap resets at local midnight in this zone.
        timezone: {
            type: String,
            default: 'Africa/Tripoli',
            validate: { validator: (value) => isValidTimeZone(value), message: 'Unknown timezone.' }
        },
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    },
    { timestamps: true }
);

tutorSettingsSchema.plugin(tenantIsolationPlugin);

const TutorSettings = mongoose.model('TutorSettings', tutorSettingsSchema);
export default TutorSettings;
