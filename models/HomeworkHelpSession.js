import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import {
    HOMEWORK_MODES,
    HOMEWORK_SUBJECT_GUESSES,
    HOMEWORK_LANGUAGES,
    HOMEWORK_PROBLEM_CHARS
} from '../services/homeworkHelperCore.js';

const homeworkMessageSchema = new mongoose.Schema(
    {
        role: { type: String, enum: ['student', 'tutor'], required: true },
        problemIndex: { type: Number, required: true, min: 0 },
        mode: { type: String, enum: HOMEWORK_MODES, required: true },
        text: { type: String, required: true },
        // guide: prompt | hint | answer   explain: solution | check | feedback
        stage: { type: String, enum: ['prompt', 'hint', 'answer', 'solution', 'check', 'feedback'], default: null },
        verdict: { type: String, enum: ['right', 'partly', 'wrong', 'none'], default: null },
        credits: { type: Number, default: 0 },
        tokens: { type: Number, default: 0 },
        model: { type: String, default: '' },
        promptVersion: { type: String, default: '' },
        // The client's UUID for this exact turn, so a retry is free (§13.2).
        requestId: { type: String, default: null },
        safetyFlag: { type: String, enum: ['safeguarding', 'off_topic', 'output_blocked'], default: null },
        ms: { type: Number, default: 0 },
        at: { type: Date, default: Date.now }
    },
    { _id: true }
);

const homeworkProblemSchema = new mongoose.Schema(
    {
        index: { type: Number, required: true },
        label: { type: String, default: '', maxlength: 20 },
        text: { type: String, required: true, maxlength: HOMEWORK_PROBLEM_CHARS },
        status: { type: String, enum: ['open', 'solved', 'explained'], default: 'open' },
        maxTriesReached: { type: Boolean, default: false }
    },
    { _id: false }
);

/**
 * A lesson the child reviews instead of a photographed page. The text is built
 * only from safeSlide output, so it can never carry a key or a teacher note.
 */
const homeworkSourceSchema = new mongoose.Schema(
    {
        kind: { type: String, enum: ['lesson'], required: true },
        origin: { type: String, default: '' },
        title: { type: String, default: '' },
        subjectName: { type: String, default: '' },
        text: { type: String, default: '' },
        chars: { type: Number, default: 0 },
        originalChars: { type: Number, default: 0 },
        truncated: { type: Boolean, default: false },
        slideCount: { type: Number, default: 0 },
        questionCount: { type: Number, default: 0 }
    },
    { _id: false }
);

/**
 * One photographed homework page and the help given on it. The image itself is
 * never stored: only the scrubbed problem text and the conversation.
 */
const homeworkHelpSessionSchema = new mongoose.Schema(
    {
        school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
        student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
        class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null, index: true },
        subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
        subjectGuess: { type: String, enum: HOMEWORK_SUBJECT_GUESSES, default: 'other' },
        grade: { type: Number, required: true },
        academicYear: { type: String, trim: true, default: '' },
        language: { type: String, enum: HOMEWORK_LANGUAGES, default: 'en' },
        languageLevel: { type: String, enum: ['support', 'on_level', 'stretch'], default: 'on_level' },
        // Null for a photographed page; set when the source is a finished lesson.
        source: { type: homeworkSourceSchema, default: null },
        problems: { type: [homeworkProblemSchema], default: [] },
        messages: { type: [homeworkMessageSchema], default: [] },
        creditsSpent: { type: Number, default: 0 },
        status: { type: String, enum: ['active', 'closed'], default: 'active' },
        lastMessageAt: { type: Date, default: Date.now },
        uploadRequestId: { type: String, required: true },
        readPromptVersion: { type: String, default: '' },
        readModel: { type: String, default: '' },
        messageCount: { type: Number, default: 0 },
        turnLockUntil: { type: Date, default: null },
        safetyFlagCount: { type: Number, default: 0 },
        purgedAt: { type: Date, default: null }
    },
    { timestamps: true }
);

homeworkHelpSessionSchema.index({ school: 1, student: 1, uploadRequestId: 1 }, { unique: true });
homeworkHelpSessionSchema.index({ school: 1, student: 1, createdAt: -1 });
homeworkHelpSessionSchema.index({ school: 1, class: 1, lastMessageAt: -1 });

homeworkHelpSessionSchema.plugin(tenantIsolationPlugin);

const HomeworkHelpSession = mongoose.model('HomeworkHelpSession', homeworkHelpSessionSchema);
export default HomeworkHelpSession;