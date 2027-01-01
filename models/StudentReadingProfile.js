import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const studentReadingProfileSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    currentReadingLevel: { type: Number }, // grade equivalent e.g. 6
    lexileScore: { type: Number },
    vocabularySize: { type: Number },
    readingSpeedWpm: { type: Number },
    comprehensionAccuracy: { type: Number },
    preferredTextComplexity: { type: Number },
    // Kept separately from the microphone permission the browser remembers,
    // because the server must know whether this student ever agreed.
    micConsent: {
      acceptedAt: { type: Date, default: null },
      version: { type: Number, default: 0 },
    },
    progressHistory: [
      {
        assessedAt: { type: Date, default: Date.now },
        level: { type: Number },
        accuracy: { type: Number },
      },
    ],
    levelHistory: [
      {
        changedAt: { type: Date, default: Date.now },
        fromLevel: { type: Number, default: null },
        toLevel: { type: Number, default: null },
        mode: { type: String, enum: ['manual', 'auto'], required: true },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      },
    ],
  },
  { timestamps: true }
);

studentReadingProfileSchema.index({ school: 1, student: 1 }, { unique: true });
studentReadingProfileSchema.plugin(tenantIsolationPlugin);

const StudentReadingProfile = mongoose.model('StudentReadingProfile', studentReadingProfileSchema);
export default StudentReadingProfile;
