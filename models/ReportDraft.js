import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

// Declared as its own schema: inside an inline array element definition the
// `type` key is read as the array's element type, which silently turned the
// frozen recipient list into [String] and rejected the recipient objects.
const approvedRecipientSchema = new mongoose.Schema({
    email: String,
    name: String,
    type: String
}, { _id: false });

const draftSectionSchema = new mongoose.Schema({
    key: String,
    enabled: Boolean,
    maxWords: Number
}, { _id: false });

// The configuration a draft was generated with. Older drafts have none and
// are shown as "settings not recorded".
const draftConfigSchema = new mongoose.Schema({
    sources: [String],
    sections: [draftSectionSchema],
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    reportType: String,
    academicYear: { type: String, default: null },
    term: { type: Number, default: null },
    profileId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReportProfile', default: null },
    profileUpdatedAt: { type: Date, default: null },
    customPromptHash: { type: String, default: null }
}, { _id: false });

const reportDraftSchema = new mongoose.Schema({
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
    teacher: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    status: {
        type: String,
        // 'partial' = some recipients sent, some definitively failed;
        // 'unknown' = provider acceptance could not be confirmed for at least
        // one recipient — never auto-retried, a human must check first.
        enum: ['draft', 'approved', 'sending', 'sent', 'partial', 'unknown', 'failed', 'cancelled'],
        default: 'draft'
    },
    reportType: {
        type: String,
        enum: ['weekly', 'monthly', 'quarterly', 'yearly', 'custom'],
        required: true
    },
    period: {
        type: String,
        required: true
    },
    dateRange: {
        startDate: { type: Date, required: true },
        endDate: { type: Date, required: true }
    },
    language: {
        type: String,
        trim: true,
        lowercase: true,
        required: true
    },
    requestedLanguages: [{
        type: String,
        trim: true,
        lowercase: true
    }],
    content: {
        type: String,
        required: true
    },
    // The teacher's own words to the family. Stored and rendered verbatim —
    // the AI never sees or rewrites it.
    teacherRemark: {
        type: String,
        default: '',
        trim: true,
        maxlength: 1200
    },
    evidenceSnapshot: {
        availableSources: [String],
        noDataSources: [String],
        failedSources: [String],
        totalRecordCount: Number,
        sources: mongoose.Schema.Types.Mixed
    },
    profileId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ReportProfile',
        default: null
    },
    // Additive snapshot: what the teacher configured when this draft was made.
    config: {
        type: draftConfigSchema,
        default: null
    },
    recipients: {
        student: { type: Boolean, default: true },
        mother: { type: Boolean, default: true },
        father: { type: Boolean, default: true },
        guardian: { type: Boolean, default: true },
        teacher: { type: Boolean, default: false }
    },
    approvedAt: {
        type: Date,
        default: null
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    // Frozen at approval: exactly what was reviewed is what gets sent.
    approvedSnapshot: {
        subject: { type: String, default: null },
        html: { type: String, default: null },
        text: { type: String, default: null },
        recipients: [approvedRecipientSchema],
        senderEmail: { type: String, default: null },
        senderName: { type: String, default: null },
        language: { type: String, default: null },
        requestedLanguages: [String],
        renderedAt: { type: Date, default: null },
        revision: { type: Number, default: null }
    },
    // Optimistic concurrency for edits: a stale tab cannot overwrite newer work.
    revision: {
        type: Number,
        default: 0
    },
    sentAt: {
        type: Date,
        default: null
    },
    sendError: {
        type: String,
        default: null
    },
    sendAttempts: {
        type: Number,
        default: 0
    },
    // R12: a send in flight longer than ten minutes is treated as unconfirmed.
    sendingStartedAt: {
        type: Date,
        default: null
    },
    // R11: set on the draft a regenerate replaced.
    supersededBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ReportDraft',
        default: null
    },
    // R14: the client's key for this generation, so a retried request cannot
    // create (and pay for) a second draft.
    idempotencyKey: {
        type: String,
        default: null
    },
    tokenUsage: {
        inputTokens: { type: Number, default: 0 },
        outputTokens: { type: Number, default: 0 },
        totalTokens: { type: Number, default: 0 }
    }
}, {
    timestamps: true
});

reportDraftSchema.plugin(tenantIsolationPlugin);

reportDraftSchema.index({ school: 1, student: 1, status: 1 });
reportDraftSchema.index({ school: 1, teacher: 1, createdAt: -1 });
reportDraftSchema.index({ status: 1, createdAt: -1 });
// Old drafts carry no key, so the unique scope is only the keyed ones.
reportDraftSchema.index(
    { teacher: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const ReportDraft = mongoose.model('ReportDraft', reportDraftSchema);
