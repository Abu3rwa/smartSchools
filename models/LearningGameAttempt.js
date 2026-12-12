import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const checkpointSchema = new mongoose.Schema({
    id: { type: String, required: true, trim: true, maxlength: 120 },
    correct: { type: Boolean, default: false },
    tries: { type: Number, min: 0, default: 0 }
}, { _id: false });

const learningGameAttemptSchema = new mongoose.Schema({
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    game: { type: mongoose.Schema.Types.ObjectId, ref: 'LearningGame', required: true },
    version: { type: String, required: true, trim: true },
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'LearningGameAssignment', default: null },
    startedAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    score: { type: Number, min: 0, default: 0 },
    maxScore: { type: Number, min: 0, default: 0 },
    percent: { type: Number, min: 0, max: 100, default: 0 },
    checkpoints: { type: [checkpointSchema], default: [] },
    state: { type: mongoose.Schema.Types.Mixed, default: {} },
    source: { type: String, enum: ['online', 'offline-sync'], default: 'online' },
    // Supplied by the offline shelf / mobile app so a re-sent attempt cannot duplicate.
    clientAttemptId: { type: String, trim: true, maxlength: 80 }
}, { timestamps: true });

learningGameAttemptSchema.index({ school: 1, student: 1, game: 1 });
learningGameAttemptSchema.index({ school: 1, game: 1, completedAt: 1 });
learningGameAttemptSchema.index(
    { school: 1, student: 1, clientAttemptId: 1 },
    { unique: true, sparse: true }
);

learningGameAttemptSchema.plugin(tenantIsolationPlugin);

const LearningGameAttempt = mongoose.model('LearningGameAttempt', learningGameAttemptSchema);

export default LearningGameAttempt;
