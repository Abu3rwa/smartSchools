import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// SkillPath rules for a whole school. No record means the defaults, so no
// school needs a setup step.
const gameSchoolSettingSchema = new mongoose.Schema({
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    ownGradeOnly: { type: Boolean, default: true },
    classGoal: { type: Boolean, default: true },
    // null = nobody chose yet: see leaderboardIsOn in schoolRules.js.
    leaderboard: { type: Boolean, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

gameSchoolSettingSchema.plugin(tenantIsolationPlugin);
gameSchoolSettingSchema.index({ school: 1 }, { unique: true });

export default mongoose.model('GameSchoolSetting', gameSchoolSettingSchema);
