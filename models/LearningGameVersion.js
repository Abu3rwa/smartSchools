import mongoose from 'mongoose';

// One immutable uploaded game file. Publishing a newer version never edits an
// older one, so an attempt always points at the exact file that was played.
const learningGameVersionSchema = new mongoose.Schema({
    game: { type: mongoose.Schema.Types.ObjectId, ref: 'LearningGame', required: true },
    version: { type: String, required: true, trim: true },
    sha256: { type: String, required: true, trim: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    manifest: { type: mongoose.Schema.Types.Mixed, default: {} },
    validation: {
        passed: { type: Boolean, default: false },
        errors: { type: [String], default: [] },
        warnings: { type: [String], default: [] }
    },
    html: { type: String, required: true, select: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

learningGameVersionSchema.index({ game: 1, version: 1 }, { unique: true });

const LearningGameVersion = mongoose.model('LearningGameVersion', learningGameVersionSchema);

export default LearningGameVersion;
