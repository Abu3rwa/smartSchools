import mongoose from 'mongoose';

const localizedTextSchema = new mongoose.Schema({
    en: { type: String, required: true, trim: true, maxlength: 400 },
    ar: { type: String, required: true, trim: true, maxlength: 400 }
}, { _id: false });

export const LEARNING_GAME_SUBJECTS = ['social_studies', 'science', 'ela', 'math', 'other'];
export const LEARNING_GAME_RENDERS = ['webgl', 'svg', 'canvas', 'dom'];
export const LEARNING_GAME_STATUSES = ['draft', 'published', 'retired'];

// Platform-level catalog entry: no school field, so every query on this model
// must set skipTenantFilter when it runs inside a school request.
const learningGameSchema = new mongoose.Schema({
    slug: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
        match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase words separated by dashes']
    },
    title: { type: localizedTextSchema, required: true },
    summary: { type: localizedTextSchema, required: true },
    subject: { type: String, enum: LEARNING_GAME_SUBJECTS, required: true },
    grades: {
        type: [Number],
        required: true,
        validate: {
            validator: (grades) => Array.isArray(grades) && grades.length > 0 &&
                grades.every((grade) => Number.isInteger(grade) && grade >= 1 && grade <= 12),
            message: 'Grades must be whole numbers from 1 to 12'
        }
    },
    minutes: { type: Number, min: 1, max: 180, required: true },
    render: { type: String, enum: LEARNING_GAME_RENDERS, required: true },
    renderFallback: { type: String, default: '' },
    languages: { type: [String], default: ['en', 'ar'] },
    standards: { type: [String], default: [] },
    thumbnail: { type: String, default: '' },
    status: { type: String, enum: LEARNING_GAME_STATUSES, default: 'draft', index: true },
    currentVersion: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

learningGameSchema.index({ status: 1, subject: 1 });
learningGameSchema.index({ status: 1, grades: 1 });

const LearningGame = mongoose.model('LearningGame', learningGameSchema);

export default LearningGame;
