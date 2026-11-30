import mongoose from "mongoose";
import { tenantIsolationPlugin } from "../middleware/tenantIsolation.js";

const voiceBlockSchema = new mongoose.Schema(
  {
    // bullets | contrast | example | steps | keyIdea | compare | evidence | timeline | mistake | recap | math
    type: { type: String, required: true },
    text: { type: String, default: "" },
    // evidence: the lesson the quote came from. mistake: the fix. math: the words the voice says.
    source: { type: String, default: "" },
    fix: { type: String, default: "" },
    spoken: { type: String, default: "" },
    // bullets, steps and recap hold strings; contrast holds { word, text };
    // compare holds { heading, points }; timeline holds { label, text }.
    items: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { _id: false },
);

const voiceSegmentSchema = new mongoose.Schema(
  {
    kind: { type: String, default: "" },
    index: { type: Number, default: 0 },
    text: { type: String, default: "" },
  },
  { _id: false },
);

/** The scrubbed homework text a source session talks about, never an image. */
const voiceSourceSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["photo", "pdf", "lesson"], required: true },
    text: { type: String, default: "" },
    chars: { type: Number, default: 0 },
    originalChars: { type: Number, default: 0 },
    truncated: { type: Boolean, default: false },
    origin: { type: String, default: "" },
    problemCount: { type: Number, default: 0 },
    // The lesson's name, so a resume card can show what the child is reviewing.
    title: { type: String, default: "" },
  },
  { _id: false },
);

const voiceMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["student", "tutor"], required: true },
    // A tutor turn can be replayed clip by clip after the response has gone out.
    turnId: { type: mongoose.Schema.Types.ObjectId },
    segments: { type: [voiceSegmentSchema], default: [] },
    text: { type: String, default: "" },
    spoken: { type: String, default: "" },
    lead: { type: String, default: "" },
    emphasis: { type: String, default: "" },
    blocks: { type: [voiceBlockSchema], default: [] },
    points: [{ type: String }],
    followUp: { type: String, default: "" },
    // The answer choices of a multiple-choice question; the question itself is followUp.
    options: [{ type: String }],
    questionType: { type: String, default: "" },
    stage: { type: String, default: "" },
    // guide | explain for a source session's tutor turn (§2.1).
    mode: { type: String, default: "" },
    // Set by the tutor for each graded turn: right | partly | wrong | none.
    verdict: { type: String, default: "" },
    wrapUp: { type: Boolean, default: false },
    lessonIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "TutorLesson" }],
    // The prompt identity that produced this turn (§13.6).
    promptVersion: { type: String, default: "" },
    tokens: { type: Number, default: 0 },
    credits: { type: Number, default: 0 },
    transcriptSeconds: { type: Number, default: 0 },
    speechSeconds: { type: Number, default: 0 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

/**
 * One spoken lesson session. The board is not stored separately: it is the
 * message list, so a replay always matches what the student heard.
 */
const tutorVoiceSessionSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject" },
    subjectName: { type: String, trim: true, default: "" },
    lesson: { type: mongoose.Schema.Types.ObjectId, ref: "TutorLesson" },
    lessonLabel: { type: String, trim: true, default: "" },
    // A source session talks about attached homework instead of a lesson.
    source: { type: voiceSourceSchema, default: null },
    // The help mode of the last source turn; lesson sessions leave it at guide.
    mode: { type: String, enum: ["guide", "explain"], default: "guide" },
    promptVersion: { type: String, default: "" },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: "Class" },
    grade: { type: Number },
    language: { type: String, enum: ["en", "ar"], default: "en" },
    languageLevel: {
      type: String,
      enum: ["support", "on_level", "stretch"],
      default: "on_level",
    },
    status: { type: String, enum: ["active", "ended"], default: "active" },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date },
    messageCount: { type: Number, default: 0 },
    rightCount: { type: Number, default: 0 },
    creditsSpent: { type: Number, default: 0 },
    providerCostCents: { type: Number, default: 0 },
    chargedCents: { type: Number, default: 0 },
    profitCents: { type: Number, default: 0 },
    messages: [voiceMessageSchema],
  },
  { timestamps: true },
);

tutorVoiceSessionSchema.index({ school: 1, student: 1, createdAt: -1 });
tutorVoiceSessionSchema.index({ school: 1, student: 1, status: 1 });
tutorVoiceSessionSchema.plugin(tenantIsolationPlugin);

const TutorVoiceSession = mongoose.model(
  "TutorVoiceSession",
  tutorVoiceSessionSchema,
);
export default TutorVoiceSession;
