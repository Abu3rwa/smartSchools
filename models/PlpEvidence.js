import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const plpEvidenceSchema = new mongoose.Schema({
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    plpRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'PlpStudentRecord', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    traitId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlpTraitConfig', default: null },
    type: { type: String, enum: ['observation', 'incident', 'positive_example', 'reflection'], required: true },
    note: { type: String, required: true, maxlength: 1000 },
    // The teacher's own words, kept when the spelling or wording was changed.
    // Staff only.
    originalNote: { type: String, maxlength: 2000 },
    // Who can read the note. Missing on notes saved before the choice existed;
    // services/plpNoteRules.js says what that means.
    visibility: { type: String, enum: ['staff', 'family'] },
    // False for a problem. Missing on older notes, which all added a point.
    countedInScore: { type: Boolean },
    // A problem is one event: this note and its Behavior record.
    behaviorEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentBehavior' },
    // One key per save, so a second press or a retry never makes a second note.
    requestKey: { type: String, maxlength: 80 },
    taggedTraits: [{ type: String }],
    source: { type: String, enum: ['manual', 'ai_classified'], default: 'manual' },
    aiConfidence: { type: String, enum: ['high', 'medium', 'low', null], default: null },
    aiRationale: { type: String, default: null },
    reviewStatus: { type: String, enum: ['confirmed', 'needs_review'], default: 'confirmed' },
    // Where the observation came from. The timetable context lets parent updates
    // say which lesson the note belongs to instead of only the date.
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    period: { type: mongoose.Schema.Types.ObjectId, ref: 'TimetablePeriod', default: null },
    capturedVia: { type: String, enum: ['manual', 'timetable'], default: 'manual' },
    // Written from an approved support action. The source link keeps a support
    // observation from being suggested back as independent new evidence.
    supportCase: { type: mongoose.Schema.Types.ObjectId, ref: 'SupportCase', default: null },
    supportVersion: { type: mongoose.Schema.Types.ObjectId, ref: 'SupportPlanVersion', default: null },
}, { timestamps: true });

plpEvidenceSchema.plugin(tenantIsolationPlugin);
plpEvidenceSchema.index({ school: 1, plpRecord: 1 });
plpEvidenceSchema.index({ school: 1, student: 1, createdAt: -1 });
plpEvidenceSchema.index({ school: 1, traitId: 1, createdAt: -1 });
plpEvidenceSchema.index({ school: 1, class: 1, createdAt: -1 });
plpEvidenceSchema.index(
    { school: 1, teacher: 1, requestKey: 1 },
    { unique: true, partialFilterExpression: { requestKey: { $type: 'string' } } }
);
plpEvidenceSchema.index(
    { school: 1, behaviorEntry: 1 },
    { unique: true, partialFilterExpression: { behaviorEntry: { $type: 'objectId' } } }
);

export default mongoose.model('PlpEvidence', plpEvidenceSchema);
