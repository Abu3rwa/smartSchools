import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const { ObjectId } = mongoose.Schema.Types;

const placement = {
    currentClass: { type: ObjectId, ref: 'Class', default: null },
    academicYear: { type: String, default: '' },
    department: { type: ObjectId, ref: 'Department', default: null },
    status: { type: String, default: 'active' }
};

const moveSchema = new mongoose.Schema({
    student: { type: ObjectId, ref: 'Student', required: true },
    action: { type: String, enum: ['promote', 'retain', 'graduate'], required: true },
    before: { ...placement, enrolledClasses: [{ type: ObjectId, ref: 'Class' }] },
    after: placement,
    state: { type: String, enum: ['planned', 'moved', 'not_moved', 'undone'], default: 'planned' }
}, { _id: false });

/** One bulk promotion, with where every student was, so it can be undone. */
const yearChangeRunSchema = new mongoose.Schema({
    school: { type: ObjectId, ref: 'School', required: true },
    fromAcademicYear: { type: String, required: true },
    toAcademicYear: { type: String, required: true },
    startedBy: { type: ObjectId, ref: 'User', required: true },
    movedAt: { type: Date, required: true },
    undoneAt: { type: Date, default: null },
    undoneBy: { type: ObjectId, ref: 'User', default: null },
    moves: { type: [moveSchema], default: [] }
}, { timestamps: true });

yearChangeRunSchema.index({ school: 1, createdAt: -1 });
yearChangeRunSchema.plugin(tenantIsolationPlugin);

export default mongoose.model('YearChangeRun', yearChangeRunSchema);
