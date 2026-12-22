import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';

const { ObjectId } = mongoose.Schema.Types;

const markTotalSchema = new mongoose.Schema({
    subject: { type: ObjectId, ref: 'Subject', required: true },
    subjectName: { type: String, default: '' },
    semester: { type: Number, default: null },
    month: { type: Number, min: 1, max: 12, required: true },
    category: { type: String, required: true },
    count: { type: Number, required: true },
    marks: { type: Number, required: true },
    maxMarks: { type: Number, required: true }
}, { _id: false });

const standardTotalSchema = new mongoose.Schema({
    standard: { type: ObjectId, ref: 'Standard', required: true },
    code: { type: String, default: '' },
    name: { type: String, default: '' },
    subject: { type: ObjectId, ref: 'Subject', default: null },
    semester: { type: Number, default: null },
    count: { type: Number, required: true },
    percent: { type: Number, default: null },
    score: { type: Number, default: null }
}, { _id: false });

/**
 * What is kept of a student's closed school year: monthly totals instead of
 * every single mark.
 */
const studentYearSummarySchema = new mongoose.Schema({
    school: { type: ObjectId, ref: 'School', required: true },
    student: { type: ObjectId, ref: 'Student', required: true },
    academicYear: { type: String, required: true },
    class: { type: ObjectId, ref: 'Class', default: null },
    className: { type: String, default: '' },
    grade: { type: Number, default: null },
    section: { type: String, default: '' },
    marks: { type: [markTotalSchema], default: [] },
    standards: { type: [standardTotalSchema], default: [] },
    attendance: {
        present: { type: Number, default: 0 },
        absent: { type: Number, default: 0 },
        tardy: { type: Number, default: 0 },
        excused: { type: Number, default: 0 }
    },
    totals: {
        count: { type: Number, default: 0 },
        marks: { type: Number, default: 0 },
        maxMarks: { type: Number, default: 0 },
        standardsCount: { type: Number, default: 0 }
    },
    builtAt: { type: Date, required: true }
}, { timestamps: true });

studentYearSummarySchema.index({ school: 1, student: 1, academicYear: 1 }, { unique: true });
studentYearSummarySchema.index({ school: 1, academicYear: 1, class: 1 });
studentYearSummarySchema.plugin(tenantIsolationPlugin);

export default mongoose.model('StudentYearSummary', studentYearSummarySchema);
