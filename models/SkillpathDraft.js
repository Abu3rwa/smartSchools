import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { questionSourceSchema } from './GamePack.js';

// The check page. Questions live here from the moment a file is dropped until
// they are published or left out, so a refresh or a lost connection loses
// nothing and questions with a problem can wait.
const draftRowSchema = new mongoose.Schema({
    rowId: { type: String, required: true },
    line: { type: Number, default: null },
    state: { type: String, enum: ['open', 'published', 'removed'], default: 'open' },
    // The same few fields as the CSV columns, kept as the teacher wrote them.
    type: { type: String, default: '' },
    prompt: { type: String, default: '' },
    options: { type: [String], default: [] },
    answer: { type: String, default: '' },
    passage: { type: String, default: '' },
    hint: { type: String, default: '' },
    explanation: { type: String, default: '' },
    standardText: { type: String, default: '' },
    standardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Standard', default: null },
    suggestedStandardId: { type: mongoose.Schema.Types.ObjectId, ref: 'Standard', default: null },
    keepDuplicate: { type: Boolean, default: false },
    sourceRef: { type: questionSourceSchema, default: undefined }
}, { _id: false });

const skillpathDraftSchema = new mongoose.Schema({
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    grade: { type: Number, required: true },
    title: { type: String, trim: true, maxlength: 200, default: '' },
    // Only on older drafts, made when questions could come from finished work.
    sourceKey: { type: String, default: undefined },
    // A file's own fingerprint, so a retry after a lost connection reopens the
    // draft it already made.
    uploadKey: { type: String, default: undefined },
    leftOut: { type: Number, default: 0 },
    rows: { type: [draftRowSchema], default: [] },
    revision: { type: Number, default: 0 },
    publishCount: { type: Number, default: 0 },
    lastPublishedCount: { type: Number, default: 0 }
}, { timestamps: true });

skillpathDraftSchema.plugin(tenantIsolationPlugin);
skillpathDraftSchema.index({ school: 1, class: 1, subject: 1, updatedAt: -1 });
skillpathDraftSchema.index(
    { school: 1, class: 1, sourceKey: 1 },
    { unique: true, partialFilterExpression: { sourceKey: { $exists: true } } }
);
skillpathDraftSchema.index(
    { school: 1, owner: 1, class: 1, subject: 1, uploadKey: 1 },
    { unique: true, partialFilterExpression: { uploadKey: { $exists: true } } }
);

export default mongoose.model('SkillpathDraft', skillpathDraftSchema);
