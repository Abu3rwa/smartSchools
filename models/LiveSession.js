import mongoose from "mongoose";
import { tenantIsolationPlugin } from "../middleware/tenantIsolation.js";

const { Schema } = mongoose;

const liveSessionSchema = new Schema(
  {
    school: { type: Schema.Types.ObjectId, ref: "School", required: true, index: true },
    lessonId: { type: Schema.Types.ObjectId, ref: "LiveLesson", required: true },
    lessonSnapshot: { type: Schema.Types.Mixed, required: true },
    rosterSnapshot: {
      type: [{ studentId: { type: String, required: true }, name: { type: String, default: "" } }],
      default: [],
    },
    rosterCapturedAt: { type: Date },
    classId: { type: Schema.Types.ObjectId, ref: "Class", required: true, index: true },
    // The only students this session is for (User ids). Missing or empty means the whole class.
    participantIds: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: undefined },
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    joinCode: { type: String, required: true, unique: true, uppercase: true, minlength: 6, maxlength: 6 },
    status: { type: String, enum: ["waiting", "live", "ended"], default: "waiting", index: true },
    replayAvailable: { type: Boolean, default: false },
    // The teacher's own note after the lesson ("slide 6 needed reteach"), shown before the next start.
    teacherNote: { type: String, maxlength: 1000, default: "" },
    scheduledAt: { type: Date },
    meetingUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    timerDurationMinutes: { type: Number, min: 0, max: 240, default: 0 },
    paused: { type: Boolean, default: false },
    pausedAt: { type: Date },
    totalPausedMs: { type: Number, min: 0, default: 0 },
    currentSlideIndex: { type: Number, default: 0, min: 0 },
    slideHidden: { type: Boolean, default: false },
    studentsFullscreen: { type: Boolean, default: false },
    questionOpen: { type: Boolean, default: false },
    revealedSlideIds: { type: [String], default: [] },
    // Students may change an answer until results are released (teacher setting, per session).
    allowAnswerChange: { type: Boolean, default: true },
    // An optional countdown on the open question; when it ends the server releases the results.
    questionTimer: {
      slideId: { type: String, default: "" },
      endsAt: { type: Date, default: null },
    },
    // What one question of this session is worth. Written answers have no key, so the teacher marks
    // them against this allocation; questions left off here fall back to the default the mark sheet
    // offers.
    questionMarks: {
      type: [{ slideId: { type: String, required: true }, maxMarks: { type: Number, min: 0.25, max: 100, required: true } }],
      default: [],
      _id: false,
    },
    eventSeq: { type: Number, default: 0 },
    startedAt: { type: Date },
    endedAt: { type: Date },
  },
  { timestamps: true },
);

liveSessionSchema.index({ school: 1, teacherId: 1, createdAt: -1 });
// "Last time" for a lesson, and a lesson's session history.
liveSessionSchema.index({ school: 1, lessonId: 1, status: 1, endedAt: -1 });
// A class's live and recent sessions: the student join list and the class reports.
liveSessionSchema.index({ school: 1, classId: 1, status: 1, startedAt: -1 });
liveSessionSchema.plugin(tenantIsolationPlugin);

export default mongoose.models.LiveSession || mongoose.model("LiveSession", liveSessionSchema);
