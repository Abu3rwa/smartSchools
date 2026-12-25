import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { canonicalizeLegacyType, gameItemFields } from './GamePack.js';

// Daily practice mixes questions from many packs, so each pinned question
// remembers its own pack, and its own subject for points.
const sessionItemSchema = new mongoose.Schema({
    ...gameItemFields,
    pack: { type: mongoose.Schema.Types.ObjectId, ref: 'GamePack', default: undefined },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: undefined },
    questionKey: { type: String, default: undefined }
}, { _id: false });
sessionItemSchema.pre('validate', canonicalizeLegacyType);

const skillWordSchema = new mongoose.Schema({
    standard: { type: mongoose.Schema.Types.ObjectId, ref: 'Standard', required: true },
    word: { type: String, required: true }
}, { _id: false });

// One play-through. The item snapshot (including answer rules) is pinned at
// start, so publishing a newer revision cannot change what a student sees or
// how an answer is scored mid-session.
const gameSessionSchema = new mongoose.Schema({
    school: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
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
    packRevisionVersion: {
        type: Number,
        default: 0
    },
    mode: {
        type: String,
        enum: ['practice', 'quiz', 'daily'],
        default: 'practice'
    },
    showAnswersAfter: {
        type: Boolean,
        default: true
    },
    items: {
        type: [sessionItemSchema],
        default: []
    },
    // Today's practice only: its subject, the one skill it was opened for (if
    // any), and the skill words before it started, for the finish page.
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    focusStandard: { type: mongoose.Schema.Types.ObjectId, ref: 'Standard', default: null },
    wordsAtStart: { type: [skillWordSchema], default: undefined },
    // Present only while the practice is open, so pressing Start twice cannot
    // open two.
    openKey: { type: String, default: undefined },
    answeredCount: {
        type: Number,
        default: 0
    },
    correctCount: {
        type: Number,
        default: 0
    },
    status: {
        type: String,
        enum: ['in_progress', 'completed'],
        default: 'in_progress'
    },
    completedAt: {
        type: Date,
        default: null
    }
}, { timestamps: true });

gameSessionSchema.plugin(tenantIsolationPlugin);
gameSessionSchema.index({ school: 1, student: 1, status: 1, createdAt: -1 });
gameSessionSchema.index({ school: 1, assignment: 1, student: 1 });
gameSessionSchema.index(
    { school: 1, student: 1, openKey: 1 },
    { unique: true, partialFilterExpression: { openKey: { $exists: true } } }
);

export default mongoose.model('GameSession', gameSessionSchema);
