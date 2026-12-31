import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// One award decision for one student and one trait. A student can win for
// several traits, and for the same trait again later. Decisions made before
// this list existed stay on the student's monthly record.
const plpAwardSchema = new mongoose.Schema({
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    academicYear: { type: String, required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    trait: { type: mongoose.Schema.Types.ObjectId, ref: 'PlpTraitConfig', required: true },
    decision: { type: String, enum: ['selected', 'not_selected'], required: true },
    reason: { type: String, trim: true, default: '', maxlength: 500 },
    noteCount: { type: Number, default: 0, min: 0 },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    decidedAt: { type: Date, required: true },
    requestKey: { type: String, required: true, maxlength: 80 },
}, { timestamps: true });

plpAwardSchema.plugin(tenantIsolationPlugin);
plpAwardSchema.index({ school: 1, academicYear: 1, trait: 1, class: 1, decidedAt: -1 });
plpAwardSchema.index({ school: 1, student: 1, decidedAt: -1 });
plpAwardSchema.index({ school: 1, decidedBy: 1, requestKey: 1 }, { unique: true });

export default mongoose.model('PlpAward', plpAwardSchema);
