import mongoose from 'mongoose';
import { tenantIsolationPlugin } from '../middleware/tenantIsolation.js';
import { UNIT_RESOURCE_KINDS } from '../constants/curriculumLoop.js';

const curriculumUnitResourceSchema = new mongoose.Schema({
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
    standardId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Standard',
        default: null
    },
    title: {
        type: String,
        trim: true,
        required: true,
        maxlength: 200
    },
    url: {
        type: String,
        trim: true,
        required: true,
        maxlength: 2048
    },
    kind: {
        type: String,
        enum: UNIT_RESOURCE_KINDS,
        default: 'link'
    },
    refId: {
        type: String,
        trim: true,
        default: null,
        maxlength: 128
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

curriculumUnitResourceSchema.index({ school: 1, class: 1, subject: 1, academicYear: 1, unitKey: 1, createdAt: -1 });

curriculumUnitResourceSchema.plugin(tenantIsolationPlugin);

const CurriculumUnitResource = mongoose.model('CurriculumUnitResource', curriculumUnitResourceSchema);
export default CurriculumUnitResource;
