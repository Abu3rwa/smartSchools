import Class from '../../models/Class.js';
import CurriculumImportJob from '../../models/CurriculumImportJob.js';
import CurriculumMap from '../../models/CurriculumMap.js';
import CurriculumSourceDocument from '../../models/CurriculumSourceDocument.js';
import School from '../../models/School.js';
import Subject from '../../models/Subject.js';
import Teacher from '../../models/Teacher.js';
import User from '../../models/User.js';

// eslint-disable-next-line complexity
const extractTeacherScope = (teacher) => {
    const classIds = new Set();
    const subjectIds = new Set();
    const classSubjectKeys = new Set();

    for (const assignment of teacher?.assignedClasses || []) {
        const classId = assignment?.class?._id || assignment?.class;
        const subjectId = assignment?.subject;
        if (classId) classIds.add(String(classId));
        if (subjectId) subjectIds.add(String(subjectId));
        if (classId && subjectId) classSubjectKeys.add(`${String(classId)}:${String(subjectId)}`);
    }

    return {
        departmentId: teacher?.department ? String(teacher.department) : null,
        classIds: [...classIds],
        subjectIds: [...subjectIds],
        classSubjectKeys: [...classSubjectKeys]
    };
};

const getTeacherScope = async ({ schoolId, userId }) => {
    const teacher = await Teacher.findOne({ school: schoolId, user: userId })
        .select('department assignedClasses')
        .populate('assignedClasses.class', 'grade department')
        .lean();
    return extractTeacherScope(teacher);
};

const listCurriculumMaps = async (query, options) => CurriculumMap.find(query)
    .sort({ updatedAt: -1 })
    .skip(options.skip)
    .limit(options.limit)
    .populate('classId', 'name grade section department')
    .populate('subject', 'name code')
    .populate('createdBy', 'firstName lastName role')
    .populate('updatedBy', 'firstName lastName role')
    .lean();

const countCurriculumMaps = async (query) => CurriculumMap.countDocuments(query);

const findCurriculumMapById = async (mapId) => CurriculumMap.findById(mapId)
    .populate('classId', 'name grade section department')
    .populate('subject', 'name code')
    .populate('createdBy', 'firstName lastName role')
    .populate('updatedBy', 'firstName lastName role')
    .populate('workflow.submittedBy', 'firstName lastName role')
    .populate('workflow.reviewedBy', 'firstName lastName role')
    .populate('workflow.approvedBy', 'firstName lastName role')
    .populate('workflow.rejectedBy', 'firstName lastName role')
    .populate('workflow.publishedBy', 'firstName lastName role')
    .populate('reviewComments.createdBy', 'firstName lastName role')
    .populate('workflowHistory.actor', 'firstName lastName role')
    .populate('auditTrail.actor', 'firstName lastName role');

const findCurrentCurriculumMapByScope = async ({ schoolId, academicYear, classId, subjectId }) => CurriculumMap.findOne({
    school: schoolId,
    academicYear,
    classId,
    subject: subjectId,
    isCurrent: true
});

const MAP_ACCESS_FIELDS = 'classId subject academicYear department status createdBy currentUnitKey';
const UNIT_SUMMARY_FIELDS = [
    'unitKey', 'title',
    ...['itemKey', 'title', 'startWeek', 'endWeek', 'standards', 'plannedLessons.lessonKey', 'plannedLessons.title', 'plannedLessons.date']
        .map((field) => `items.${field}`)
].map((field) => `sections.${field}`).join(' ');

/**
 * The current map for reading its units. A year's map is large, so this loads
 * only what the units need, or only the one unit asked for.
 */
const findCurrentMapUnits = async ({ schoolId, academicYear, classId, subjectId, unitKey = null }) => {
    const query = CurriculumMap.findOne({ school: schoolId, academicYear, classId, subject: subjectId, isCurrent: true });
    return (unitKey === null
        ? query.select(`${MAP_ACCESS_FIELDS} ${UNIT_SUMMARY_FIELDS}`)
        : query.select(MAP_ACCESS_FIELDS).select({ sections: { $elemMatch: { unitKey } } })
    ).lean();
};

const findCurrentMapsByScopes = async ({ schoolId, academicYear = null, scopes = [] }) => {
    if (!Array.isArray(scopes) || scopes.length === 0) return [];
    return CurriculumMap.find({
        school: schoolId,
        isCurrent: true,
        ...(academicYear ? { academicYear } : {}),
        $or: scopes.map(({ classId, subjectId }) => ({ classId, subject: subjectId }))
    })
        .select('classId subject academicYear sections.unitKey sections.title sections.items.itemKey sections.items.title updatedAt')
        .lean();
};

const createCurriculumMap = async (payload) => CurriculumMap.create(payload);
const saveCurriculumMap = async (map) => map.save();
const deleteCurriculumMapById = async (mapId) => CurriculumMap.findByIdAndDelete(mapId);

const clearCurrentMap = async ({ schoolId, academicYear, classId, subjectId, excludeMapId = null }) => {
    const filter = { school: schoolId, academicYear, classId, subject: subjectId, isCurrent: true };
    if (excludeMapId) {
        // Publishing clears the scope before saving the map itself; without the
        // exclusion the update matches the map being published and the document
        // is saved as unchanged, leaving isCurrent false in the database.
        filter._id = { $ne: excludeMapId };
    }
    return CurriculumMap.updateMany(filter, { $set: { isCurrent: false } });
};

const findClassById = async (classId) => Class.findById(classId).select('grade department name section academicYear').lean();
const findClassByYearGradeSection = async ({ schoolId, academicYear, grade, section = null }) => Class.findOne({
    school: schoolId,
    academicYear,
    grade,
    section: section || null,
    isActive: true
}).select('grade department name section academicYear').lean();
const listCurriculumOptionClasses = async ({ schoolId, departmentId = null, classIds = null }) => {
    const query = {
        school: schoolId,
        isActive: true
    };

    if (departmentId) query.department = departmentId;
    if (Array.isArray(classIds)) {
        query._id = { $in: classIds.length > 0 ? classIds : [] };
    }

    return Class.find(query)
        .select('_id name grade section department academicYear')
        .sort({ grade: 1, section: 1, name: 1 })
        .lean();
};

const listCurriculumOptionSubjects = async ({ schoolId, subjectIds = null }) => {
    const query = {
        school: schoolId,
        isActive: true
    };

    if (Array.isArray(subjectIds)) {
        query._id = { $in: subjectIds.length > 0 ? subjectIds : [] };
    }

    return Subject.find(query)
        .select('_id name code')
        .sort({ name: 1 })
        .lean();
};
const findSchoolById = async (schoolId) => School.findById(schoolId);

const listApprovers = async ({ schoolId, departmentId, permission }) => {
    const filter = {
        school: schoolId,
        isActive: true,
        $or: [
            { role: 'admin' },
            { role: 'department_principal' },
            { permissions: permission }
        ]
    };
    if (departmentId) {
        filter.$and = [{
            $or: [{ role: 'admin' }, { department: departmentId }, { permissions: permission }]
        }];
    }
    return User.find(filter).select('_id firstName lastName email role').lean();
};

const createCurriculumSourceDocument = async (payload) => CurriculumSourceDocument.create(payload);

const saveCurriculumSourceDocument = async (sourceDoc) => sourceDoc.save();

const findCurriculumSourceDocumentById = async (sourceDocumentId) => CurriculumSourceDocument.findById(sourceDocumentId)
    .populate('uploadedBy', 'firstName lastName role email');

const listCurriculumSourceDocumentsByMap = async ({ schoolId, mapId, limit = 20 }) => CurriculumSourceDocument.find({
    school: schoolId,
    mapId
})
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('uploadedBy', 'firstName lastName role email')
    .lean();

const createCurriculumImportJob = async (payload) => CurriculumImportJob.create(payload);

const saveCurriculumImportJob = async (job) => job.save();

const findCurriculumImportJobById = async (jobId) => CurriculumImportJob.findById(jobId)
    .populate('sourceDocumentId')
    .populate('requestedBy', 'firstName lastName role email')
    .populate('appliedBy', 'firstName lastName role email')
    .populate('tokenUsageRef');

const findCurriculumImportJobByScope = async ({ schoolId, mapId, jobId }) => CurriculumImportJob.findOne({
    _id: jobId,
    school: schoolId,
    mapId
})
    .populate('sourceDocumentId')
    .populate('requestedBy', 'firstName lastName role email')
    .populate('appliedBy', 'firstName lastName role email')
    .populate('tokenUsageRef');

const listCurriculumImportJobsByMap = async ({ schoolId, mapId, limit = 30 }) => CurriculumImportJob.find({
    school: schoolId,
    mapId
})
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('sourceDocumentId')
    .populate('requestedBy', 'firstName lastName role email')
    .populate('appliedBy', 'firstName lastName role email')
    .lean();

const deleteCurriculumImportJobsByMap = async ({ schoolId, mapId }) => CurriculumImportJob.deleteMany({
    school: schoolId,
    mapId
});

const deleteCurriculumSourceDocumentsByMap = async ({ schoolId, mapId }) => CurriculumSourceDocument.deleteMany({
    school: schoolId,
    mapId
});

const claimNextQueuedCurriculumImportJob = async () => CurriculumImportJob.findOneAndUpdate(
    { status: 'queued' },
    {
        $set: {
            status: 'processing',
            stage: 'ingest_source',
            startedAt: new Date(),
            error: ''
        }
    },
    { sort: { createdAt: 1 }, new: true }
);

export const createCurriculumRepository = () => ({
    getTeacherScope,
    listCurriculumMaps,
    countCurriculumMaps,
    findCurriculumMapById,
    findCurrentCurriculumMapByScope,
    findCurrentMapUnits,
    findCurrentMapsByScopes,
    createCurriculumMap,
    saveCurriculumMap,
    deleteCurriculumMapById,
    clearCurrentMap,
    findClassById,
    findClassByYearGradeSection,
    listCurriculumOptionClasses,
    listCurriculumOptionSubjects,
    findSchoolById,
    listApprovers,
    createCurriculumSourceDocument,
    saveCurriculumSourceDocument,
    findCurriculumSourceDocumentById,
    listCurriculumSourceDocumentsByMap,
    createCurriculumImportJob,
    saveCurriculumImportJob,
    findCurriculumImportJobById,
    findCurriculumImportJobByScope,
    listCurriculumImportJobsByMap,
    deleteCurriculumImportJobsByMap,
    deleteCurriculumSourceDocumentsByMap,
    claimNextQueuedCurriculumImportJob
});

export const curriculumRepository = createCurriculumRepository();
