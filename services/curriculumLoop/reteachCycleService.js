import { assertCondition } from '../curriculum/curriculumErrors.js';
import { loadUnitForRequest, getUnitStandards, assertClassSubjectStaffAccess } from './unitLookup.js';
import { unitResultsService } from './unitResultsService.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import {
    RETEACH_ACTION_TYPES,
    RETEACH_CYCLE_DECISIONS
} from '../../constants/curriculumLoop.js';
import { getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import LessonPlan from '../../models/LessonPlan.js';

const toId = (value) => (value ? String(value) : '');

const REF_MODEL_BY_ACTION = {
    reteach_lesson: 'LessonPlan',
    practice: 'StandardAssignment',
    recheck: 'StandardAssignment'
};

const CORRECTIVE_ACTION_TYPES = ['reteach_lesson', 'practice'];

const serializeCycle = (cycle = {}) => ({
    id: toId(cycle._id),
    classId: toId(cycle.class),
    subjectId: toId(cycle.subject),
    academicYear: String(cycle.academicYear || ''),
    unitKey: String(cycle.unitKey || ''),
    standardId: toId(cycle.standard),
    decision: cycle.decision,
    studentIds: (Array.isArray(cycle.students) ? cycle.students : []).map(toId),
    actions: (Array.isArray(cycle.actions) ? cycle.actions : []).map((action) => ({
        type: action.type,
        refModel: action.refModel || REF_MODEL_BY_ACTION[action.type] || null,
        refId: toId(action.refId),
        createdAt: action.createdAt || null
    })),
    baseline: {
        notYetCount: Number(cycle.baseline?.notYetCount || 0),
        assessedCount: Number(cycle.baseline?.assessedCount || 0),
        at: cycle.baseline?.at || null
    },
    status: cycle.status,
    createdAt: cycle.createdAt || null
});

const findSummary = (results = {}, standardId) => (Array.isArray(results.standardSummaries)
    ? results.standardSummaries.find((summary) => String(summary.standardId) === String(standardId))
    : null);

/**
 * A reteach cycle records the response to one standard's not-yet group:
 * its baseline from the unit results, the actions taken (lesson plan,
 * practice, re-check), and the before/after counts for those students.
 */
export const createReteachCycleService = ({
    models = { ReteachCycle, StandardAssignment, LessonPlan },
    loadUnit = loadUnitForRequest,
    resultsLoader = (payload) => unitResultsService.getUnitResults(payload),
    policyLoader = getEffectiveAssessmentPolicy,
    countRechecks = async ({ req, classId, subjectId, academicYear, standardId }) => {
        const cycles = await models.ReteachCycle.find({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            standard: standardId
        }).lean();
        return cycles.reduce(
            (total, cycle) => total + (Array.isArray(cycle.actions) ? cycle.actions : [])
                .filter((action) => action.type === 'recheck').length,
            0
        );
    },
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    now = () => new Date()
} = {}) => {
    const authorize = (scope) => assertAccess({ ...scope, resolveTeacher, canTeach });

    const loadCycle = async ({ req, id, lean = false }) => {
        const query = models.ReteachCycle.findOne({ _id: id, school: req.schoolId });
        const cycle = lean ? await query.lean() : await query;
        assertCondition(cycle, 404, 'Reteach cycle not found', { code: 'RETEACH_CYCLE_NOT_FOUND' });
        await authorize({ req, classId: toId(cycle.class), subjectId: toId(cycle.subject) });
        return cycle;
    };

    const createCycle = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        standardId,
        decision,
        studentIds
    }) => {
        await authorize({ req, classId, subjectId });

        const { map, unit } = await loadUnit({ req, classId, subjectId, academicYear, unitKey });
        const year = String(map.academicYear || academicYear || '');

        const unitStandard = getUnitStandards(unit)
            .find((standard) => standard.id && String(standard.id) === String(standardId));
        assertCondition(unitStandard, 404, 'The standard is not part of this unit', { code: 'UNIT_STANDARD_NOT_FOUND' });

        const results = await resultsLoader({
            req,
            classId,
            subjectId,
            academicYear: year,
            unitKey
        });
        const summary = findSummary(results, standardId);
        assertCondition(summary, 404, 'The standard is not part of this unit', { code: 'UNIT_STANDARD_NOT_FOUND' });

        const notYetCount = Number(summary.notYet || 0);
        const resolvedDecision = decision || summary.decision;
        assertCondition(RETEACH_CYCLE_DECISIONS.includes(resolvedDecision), 400, 'Invalid reteach decision', {
            code: 'RETEACH_CYCLE_INVALID_DECISION'
        });

        // "Move on" records the decision without an intervention: it needs no
        // students and no actions, and it is closed the moment it is made.
        const moveOn = resolvedDecision === 'move_on';
        let targetIds = [];

        if (!moveOn) {
            assertCondition(notYetCount > 0, 400, 'No students are not yet at mastery for this standard', {
                code: 'RETEACH_CYCLE_NOT_NEEDED'
            });

            const rosterIds = new Set((Array.isArray(results.students) ? results.students : []).map((student) => toId(student.id)));
            const requestedIds = Array.isArray(studentIds)
                ? Array.from(new Set(studentIds.map(toId).filter(Boolean)))
                : [];
            targetIds = requestedIds.length
                ? requestedIds
                : (Array.isArray(summary.notYetStudentIds) ? summary.notYetStudentIds : []).map(toId);

            const unknownIds = targetIds.filter((id) => !rosterIds.has(id));
            assertCondition(unknownIds.length === 0, 400, 'Some students are not in this class', {
                code: 'RETEACH_CYCLE_UNKNOWN_STUDENT',
                details: { studentIds: unknownIds }
            });
            assertCondition(targetIds.length > 0, 400, 'Choose at least one student', {
                code: 'RETEACH_CYCLE_NO_STUDENTS'
            });
        }

        const cycle = await models.ReteachCycle.create({
            school: req.schoolId,
            academicYear: year,
            class: classId,
            subject: subjectId,
            unitKey,
            standard: standardId,
            decision: resolvedDecision,
            students: targetIds,
            actions: [],
            baseline: {
                notYetCount,
                assessedCount: Number(summary.met || 0) + notYetCount,
                at: now()
            },
            status: moveOn ? 'closed' : 'open',
            createdBy: req.user?._id || null
        });

        return serializeCycle(cycle);
    };

    const listCycles = async ({ req, classId, subjectId, academicYear, unitKey, standardId }) => {
        await authorize({ req, classId, subjectId });

        const query = { school: req.schoolId, class: classId, subject: subjectId };
        if (academicYear) query.academicYear = academicYear;
        if (unitKey) query.unitKey = unitKey;
        if (standardId) query.standard = standardId;

        const cycles = await models.ReteachCycle.find(query)
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();

        return { cycles: cycles.map(serializeCycle) };
    };

    const getCycle = async ({ req, id }) => {
        const cycle = await loadCycle({ req, id, lean: true });

        const results = await resultsLoader({
            req,
            classId: toId(cycle.class),
            subjectId: toId(cycle.subject),
            academicYear: String(cycle.academicYear || ''),
            unitKey: cycle.unitKey
        });

        const targetIds = new Set((Array.isArray(cycle.students) ? cycle.students : []).map(toId));
        const cells = Array.isArray(results.cells) ? results.cells : [];
        const students = (Array.isArray(results.students) ? results.students : [])
            .filter((student) => targetIds.has(toId(student.id)))
            .map((student) => {
                const cell = cells.find((entry) => (
                    toId(entry.studentId) === toId(student.id)
                    && toId(entry.standardId) === toId(cycle.standard)
                ));
                return {
                    id: toId(student.id),
                    name: student.name,
                    level: cell?.level || 'no_evidence',
                    latest: cell?.latest || null
                };
            });

        const metCount = students.filter((student) => student.level === 'met').length;
        const notYetCount = students.filter((student) => student.level === 'not_yet').length;

        return {
            cycle: serializeCycle(cycle),
            latest: {
                metCount,
                notYetCount,
                noEvidenceCount: students.length - metCount - notYetCount,
                assessedCount: metCount + notYetCount,
                at: now()
            },
            students
        };
    };

    const attachAction = async ({ req, id, action = {} }) => {
        const cycle = await loadCycle({ req, id });
        assertCondition(cycle.status === 'open', 409, 'This reteach cycle is closed', {
            code: 'RETEACH_CYCLE_CLOSED'
        });

        const type = action.type;
        assertCondition(RETEACH_ACTION_TYPES.includes(type), 400, 'Invalid reteach action', {
            code: 'RETEACH_ACTION_INVALID'
        });

        const expectedModel = REF_MODEL_BY_ACTION[type];
        const refModel = action.refModel || expectedModel;
        assertCondition(refModel === expectedModel, 400, 'The action reference does not match its type', {
            code: 'RETEACH_ACTION_REF_INVALID'
        });

        const refId = toId(action.refId);
        const refQuery = expectedModel === 'LessonPlan'
            ? models.LessonPlan.findById(refId).select('school class subject').lean()
            : models.StandardAssignment.findById(refId).select('school class subject').lean();
        const ref = await refQuery;
        assertCondition(
            ref
            && String(ref.school) === String(req.schoolId)
            && String(ref.class) === toId(cycle.class)
            && String(ref.subject) === toId(cycle.subject),
            400,
            'The reference belongs to another class or subject',
            { code: 'RETEACH_ACTION_REF_INVALID' }
        );

        const alreadyAttached = (Array.isArray(cycle.actions) ? cycle.actions : [])
            .some((entry) => entry.type === type && toId(entry.refId) === refId);
        if (!alreadyAttached) {
            if (type === 'recheck') {
                await assertRecheckEligible({ req, cycle });
            }
            cycle.actions.push({ type, refModel, refId, createdAt: now() });
            await cycle.save();
        }

        return serializeCycle(cycle);
    };

    const assertRecheckEligible = async ({ req, cycle }) => {
        const policy = await policyLoader(req.schoolId);
        const reassessment = policy?.reassessment || {};

        if (reassessment.correctiveRequired !== false) {
            const hasCorrective = (Array.isArray(cycle.actions) ? cycle.actions : [])
                .some((action) => CORRECTIVE_ACTION_TYPES.includes(action.type));
            assertCondition(hasCorrective, 400, 'Record a corrective action before scheduling a re-check', {
                code: 'REASSESSMENT_CORRECTIVE_REQUIRED'
            });
        }

        const cap = Number(reassessment.maxPerStandard);
        if (Number.isFinite(cap) && cap > 0) {
            const used = await countRechecks({
                req,
                classId: toId(cycle.class),
                subjectId: toId(cycle.subject),
                academicYear: String(cycle.academicYear || ''),
                standardId: toId(cycle.standard)
            });
            assertCondition(used < cap, 409, 'The reassessment limit for this standard is reached', {
                code: 'REASSESSMENT_CAP_REACHED'
            });
        }
    };

    const closeCycle = async ({ req, id }) => {
        const cycle = await loadCycle({ req, id });
        if (cycle.status !== 'closed') {
            cycle.status = 'closed';
            await cycle.save();
        }
        return serializeCycle(cycle);
    };

    const updateCycle = async ({ req, id, action, status }) => {
        if (status) {
            assertCondition(status === 'closed', 400, 'Only closing a cycle is supported', {
                code: 'RETEACH_UPDATE_INVALID'
            });
            return closeCycle({ req, id });
        }
        assertCondition(action && action.type && action.refId, 400, 'Nothing to update', {
            code: 'RETEACH_UPDATE_INVALID'
        });
        return attachAction({ req, id, action });
    };

    return { createCycle, listCycles, getCycle, attachAction, closeCycle, updateCycle };
};

export const reteachCycleService = createReteachCycleService();

export default reteachCycleService;
