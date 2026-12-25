import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// One answer to one item. This is the base unit for every report.
const gameAttemptSchema = new mongoose.Schema({
    school: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
        required: true
    },
    session: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'GameSession',
        required: true
    },
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
        required: true
    },
    assignment: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'GameAssignment',
        default: null
    },
    pack: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'GamePack',
        default: null
    },
    itemId: {
        type: String,
        required: true,
        trim: true
    },
    skillId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'GameSkill',
        default: undefined
    },
    standardId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        default: null
    },
    subject: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Subject',
        default: undefined
    },
    // The same question has the same key in every pack and every session.
    questionKey: { type: String, default: undefined },
    questionType: { type: String, default: undefined },
    // Client-generated; a transport retry with the same id is the same attempt.
    submissionId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80
    },
    response: {
        type: String,
        maxlength: 2000,
        default: ''
    },
    correct: {
        type: Boolean,
        required: true
    },
    // The second try after a hint. It never changes `correct`, which is the
    // first try and the only one that counts.
    secondSubmissionId: { type: String, trim: true, maxlength: 80, default: undefined },
    secondResponse: { type: String, maxlength: 2000, default: undefined },
    secondCorrect: { type: Boolean, default: undefined },
    firstAttempt: {
        type: Boolean,
        default: true
    },
    answeredAt: {
        type: Date,
        default: Date.now
    }
}, { timestamps: true });

gameAttemptSchema.plugin(tenantIsolationPlugin);
gameAttemptSchema.index({ school: 1, session: 1, itemId: 1 }, { unique: true });
gameAttemptSchema.index({ school: 1, student: 1, skillId: 1, answeredAt: -1 });
gameAttemptSchema.index({ school: 1, student: 1, answeredAt: -1 });
gameAttemptSchema.index({ school: 1, standardId: 1, student: 1, answeredAt: -1 });

export default mongoose.model('GameAttempt', gameAttemptSchema);
