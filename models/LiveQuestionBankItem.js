import mongoose from "mongoose";
import { tenantIsolationPlugin } from "../middleware/tenantIsolation.js";

const { Schema } = mongoose;

/**
 * A question a teacher kept to reuse. The question is stored as written (the lesson schema checks
 * it again when it is inserted into another lesson), so a later edit to the source lesson never
 * changes what was saved here.
 */
const liveQuestionBankItemSchema = new Schema(
  {
    school: { type: Schema.Types.ObjectId, ref: "School", required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, trim: true, maxlength: 200, default: "" },
    subject: { type: String, trim: true, maxlength: 120, default: "" },
    grade: { type: String, trim: true, maxlength: 80, default: "" },
    kind: { type: String, maxlength: 40, default: "" },
    question: { type: Schema.Types.Mixed, required: true },
    explanation: { type: String, maxlength: 2000, default: "" },
    searchText: { type: String, maxlength: 1500, default: "" },
    sourceLessonId: { type: Schema.Types.ObjectId, ref: "LiveLesson", default: null },
    // Kind and prompt, hashed: the same question saved again updates one copy.
    questionKey: { type: String, maxlength: 40, default: "" },
  },
  { timestamps: true },
);

liveQuestionBankItemSchema.index({ school: 1, ownerId: 1, createdAt: -1 });
// One saved copy per question, so pressing Save twice doesn't fill the bank with duplicates.
liveQuestionBankItemSchema.index(
  { school: 1, ownerId: 1, sourceLessonId: 1, questionKey: 1 },
  { unique: true, partialFilterExpression: { questionKey: { $gt: "" } } },
);
liveQuestionBankItemSchema.plugin(tenantIsolationPlugin);

export default mongoose.models.LiveQuestionBankItem
  || mongoose.model("LiveQuestionBankItem", liveQuestionBankItemSchema);
