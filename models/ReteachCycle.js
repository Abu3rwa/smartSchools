import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import {
    RETEACH_ACTION_TYPES,
    RETEACH_CYCLE_DECISIONS,
    RETEACH_CYCLE_STATUSES
} from '../constants/curriculumLoop.js';

const reteachActionSchema = new mongoose.Schema({
    type: {
        type: String,
        enum: RETEACH_ACTION_TYPES,
        required: true
    },
    refModel: {
        type: String,
        trim: true,
        default: null,
        maxlength: 64
    },
    refId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

const reteachBaselineStudentSchema = new mongoose.Schema({
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
        required: true
    },
    level: {
        type: String,
        default: 'no_evidence'
    },
    latestDate: {
        type: Date,
        default: null
    }
}, { _id: false });

const reteachBaselineSchema = new mongoose.Schema({
    notYetCount: {
        type: Number,
        default: 0,
        min: 0
    },
    assessedCount: {
        type: Number,
        default: 0,
        min: 0
    },
    at: {
        type: Date,
        default: Date.now
    },
    // Per-student status at creation. Optional: cycles created before this
    // field existed still render, they just have no "before" value.
    students: {
        type: [reteachBaselineStudentSchema],
        default: []
    }
}, { _id: false });

// One reteach effort for a standard, with the actions it produced and the
// counts before/after the actions. Evidence itself stays in its own sources.
const reteachCycleSchema = new mongoose.Schema({
    school: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'School',
        required: true
    },
    academicYear: {
        type: String,
        trim: true,
        required: true,
        maxlength: 20
    },
    class: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Class',
        required: true
    },
    subject: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Subject',
        required: true
    },
    unitKey: {
        type: String,
        trim: true,
        required: true,
        maxlength: 64
    },
    standard: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        required: true
    },
    decision: {
        type: String,
        enum: RETEACH_CYCLE_DECISIONS,
        required: true
    },
    // Staff-only context recorded with the decision. Never sent to families.
    decisionNote: {
        type: String,
        trim: true,
        default: '',
        maxlength: 500
    },
    followUpDate: {
        type: Date,
        default: null
    },
    students: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student'
    }],
    actions: {
        type: [reteachActionSchema],
        default: []
    },
    baseline: {
        type: reteachBaselineSchema,
        default: () => ({})
    },
    status: {
        type: String,
        enum: RETEACH_CYCLE_STATUSES,
        default: 'open'
    },
    // Teaching status (new scoring) only: the practice and re-check questions
    // drafted for this round, held here until the teacher reviews them. No
    // student sees anything until the teacher sends the reviewed draft.
    draftPack: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

reteachCycleSchema.index({ school: 1, class: 1, subject: 1, academicYear: 1, unitKey: 1, createdAt: -1 });
reteachCycleSchema.index({ school: 1, standard: 1, status: 1 });

reteachCycleSchema.plugin(tenantIsolationPlugin);

const ReteachCycle = mongoose.model('ReteachCycle', reteachCycleSchema);
export default ReteachCycle;
