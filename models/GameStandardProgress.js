import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// How one student's free practice is going on one school standard. First tries
// only. It is practice: no mark, status or report level reads this record.
const recentAnswerSchema = new mongoose.Schema({
    questionKey: { type: String, required: true },
    correct: { type: Boolean, required: true },
    at: { type: Date, required: true }
}, { _id: false });

const gameStandardProgressSchema = new mongoose.Schema({
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    standard: { type: mongoose.Schema.Types.ObjectId, ref: 'Standard', required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    firstTries: { type: Number, default: 0 },
    firstTriesRight: { type: Number, default: 0 },
    differentQuestions: { type: Number, default: 0 },
    questionKeys: { type: [String], default: [] },
    // Newest last; the skill word is worked out from these.
    recent: { type: [recentAnswerSchema], default: [] },
    lastPractisedAt: { type: Date, default: null }
}, { timestamps: true });

gameStandardProgressSchema.plugin(tenantIsolationPlugin);
gameStandardProgressSchema.index({ school: 1, student: 1, standard: 1 }, { unique: true });
gameStandardProgressSchema.index({ school: 1, standard: 1 });

export default mongoose.model('GameStandardProgress', gameStandardProgressSchema);
