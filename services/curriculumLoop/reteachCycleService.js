import { assertCondition } from '../curriculum/curriculumErrors.js';
import { loadUnitForRequest, getUnitStandards, assertClassSubjectStaffAccess } from './unitLookup.js';
import { unitResultsService } from './unitResultsService.js';
import { buildCycleOutcomes, doneStudentIds } from './decisions/supportOutcome.js';
import { findStudentsAtLimit, loadRecheckUsage } from './recheckUsage.js';
import { supportSettleService } from './supportSettleService.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import {
    IN_PERSON_ACTION,
    RETEACH_ACTION_TYPES,
    RETEACH_CLOSED_REASONS,
    RETEACH_CYCLE_DECISIONS
} from '../../constants/curriculumLoop.js';
import logger from '../../utils/logger.js';
import { getEffectiveAssessmentPolicy } from '../academicExcellenceSettingsService.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import LessonPlan from '../../models/LessonPlan.js';
import LiveLesson from '../../models/LiveLesson.js';
import PracticeSession from '../../models/PracticeSession.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';

const toId = (value) => (value ? String(value) : '');

const normalizeFollowUpDate = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const date = new Date(value);
    assertCondition(!Number.isNaN(date.getTime()), 400, 'Invalid follow-up date', {
        code: 'RETEACH_FOLLOW_UP_INVALID'
    });
    return date;
};

const REF_MODEL_BY_ACTION = {
    reteach_lesson: 'LessonPlan',
    live_lesson: 'LiveLesson',
    practice: 'StandardAssignment',
    recheck: 'StandardAssignment'
};

const MAX_LISTED_CYCLES = 50;

const CORRECTIVE_ACTION_TYPES = ['reteach_lesson', 'live_lesson', 'practice', IN_PERSON_ACTION];

const SENT_ITEM_TYPES = ['practice', 'recheck'];

// Completion records for the practice and re-check items a cycle points at,
// keyed "assignmentId:studentId" so a shared assignment cannot leak between
// cycles.
export const loadSupportProgress = async ({ req, cycles, models }) => {
    const practiceIds = new Set();
    const recheckIds = new Set();
    for (const cycle of Array.isArray(cycles) ? cycles : []) {
        for (const action of Array.isArray(cycle.actions) ? cycle.actions : []) {
            if (action.type === 'practice') practiceIds.add(toId(action.refId));
            if (action.type === 'recheck') recheckIds.add(toId(action.refId));
        }
    }

    const completedSessions = new Map();
    const submittedEntries = new Map();

    const [sessions, entries] = await Promise.all([
        practiceIds.size > 0
            ? models.PracticeSession.find({
                school: req.schoolId,
                assignment: { $in: [...practiceIds] },
                status: 'completed'
            }).select('assignment student endedAt updatedAt').lean()
            : [],
        recheckIds.size > 0
            ? models.StandardsGradebookEntry.find({
                school: req.schoolId,
                assignment: { $in: [...recheckIds] },
                status: { $in: ['submitted', 'released'] }
            }).select('assignment student').lean()
            : []
    ]);
    for (const session of sessions) {
        completedSessions.set(
            `${toId(session.assignment)}:${toId(session.student)}`,
            session.endedAt || session.updatedAt || true
        );
    }
    for (const entry of entries) {
        submittedEntries.set(`${toId(entry.assignment)}:${toId(entry.student)}`, true);
    }

    return { completedSessions, submittedEntries };
};

// The sent practices and quizzes students can still open. Items that were taken
// back are left out, so nobody waits for them.
const loadOpenItems = async ({ req, cycles, models }) => {
    const itemIds = new Set(cycles.flatMap((cycle) => cycle.actions || [])
        .filter((action) => SENT_ITEM_TYPES.includes(action.type))
        .map((action) => toId(action.refId)));
    if (itemIds.size === 0) return new Map();
    const items = await models.StandardAssignment.find({
        _id: { $in: [...itemIds] }, school: req.schoolId, isActive: true
    }).select('students supportLink.unlockAfter').lean();
    return new Map(items.map((item) => [toId(item._id), item]));
};

const progressForCycle = (cycle, progress) => {
    const { completedSessions, submittedEntries } = progress;
    const assignmentIds = (type) => (Array.isArray(cycle.actions) ? cycle.actions : [])
        .filter((action) => action.type === type)
        .map((action) => toId(action.refId));
    const practiceIds = assignmentIds('practice');
    const recheckIds = assignmentIds('recheck');
    const studentIds = (Array.isArray(cycle.students) ? cycle.students : []).map(toId);
    const studentsDone = (ids, map) => new Set(
        studentIds.filter((studentId) => ids.some((assignmentId) => map.has(`${assignmentId}:${studentId}`)))
    );

    return {
        practiceRequired: practiceIds.length > 0,
        practiceDoneStudentIds: studentsDone(practiceIds, completedSessions),
        recheckSubmittedStudentIds: studentsDone(recheckIds, submittedEntries),
        progress
    };
};

/**
 * Undo takes back what one press sent. Help given in person really happened, and
 * a finished student stays finished, so such a round can only be ended.
 */
export const canUndoRound = (cycle) => cycle.status === 'open'
    && Boolean(cycle.sendResult)
    && !(cycle.actions || []).some((action) => action.type === IN_PERSON_ACTION || action.sendKey)
    && !(cycle.completed?.length > 0);

const serializeAction = (action) => ({
    type: action.type,
    refModel: action.refModel || REF_MODEL_BY_ACTION[action.type] || null,
    refId: toId(action.refId),
    createdAt: action.createdAt || null,
    ...(action.type === IN_PERSON_ACTION
        ? { studentId: toId(action.student), result: action.result, note: action.note || '' }
        : {}),
    ...(action.students?.length > 0 ? { studentIds: action.students.map(toId) } : {})
});

const serializeCycle = (cycle = {}) => ({
    id: toId(cycle._id),
    classId: toId(cycle.class),
    subjectId: toId(cycle.subject),
    academicYear: String(cycle.academicYear || ''),
    unitKey: String(cycle.unitKey || ''),
    standardId: toId(cycle.standard),
    decision: cycle.decision,
    decisionNote: String(cycle.decisionNote || ''),
    followUpDate: cycle.followUpDate || null,
    studentIds: (Array.isArray(cycle.students) ? cycle.students : []).map(toId),
    actions: (Array.isArray(cycle.actions) ? cycle.actions : []).map(serializeAction),
    baseline: {
        notYetCount: Number(cycle.baseline?.notYetCount || 0),
        assessedCount: Number(cycle.baseline?.assessedCount || 0),
        at: cycle.baseline?.at || null,
        students: (Array.isArray(cycle.baseline?.students) ? cycle.baseline.students : []).map((entry) => ({
            studentId: toId(entry.student),
            level: entry.level || 'no_evidence',
            latestDate: entry.latestDate || null
        }))
    },
    status: cycle.status,
    closedReason: cycle.closedReason || null,
    completed: (cycle.completed || []).map((entry) => ({
        studentId: toId(entry.student),
        at: entry.at,
        percent: entry.percent ?? null,
        level: entry.level ?? null
    })),
    // Teaching status (new scoring): drafted questions waiting for review.
    hasDraft: Boolean(cycle.draftPack && Array.isArray(cycle.draftPack.practice)),
    // Sent from the Give practice window, so it can be taken back there.
    canUndo: canUndoRound(cycle),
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
    models = {
        ReteachCycle,
        StandardAssignment,
        LessonPlan,
        LiveLesson,
        PracticeSession,
        StandardsGradebookEntry
    },
    loadUnit = loadUnitForRequest,
    resultsLoader = (payload) => unitResultsService.getUnitResults(payload),
    outcomeResultsLoader = (payload) => resultsLoader({ ...payload, includeEvidenceRows: true }),
    progressLoader = null,
    policyLoader = getEffectiveAssessmentPolicy,
    settle = (payload) => supportSettleService.settleRound(payload),
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    now = () => new Date()
} = {}) => {
    const authorize = (scope) => assertAccess({ ...scope, resolveTeacher, canTeach });

    const loadProgress = async (payload) => {
        if (progressLoader) return progressLoader(payload);
        const [progress, items] = await Promise.all([
            loadSupportProgress({ ...payload, models }),
            loadOpenItems({ ...payload, models })
        ]);
        return { ...progress, items };
    };

    const buildOutcomes = ({ cycle, results = {}, progress = {} }) => buildCycleOutcomes({
        cycle,
        cells: Array.isArray(results.cells) ? results.cells : [],
        evidenceRows: Array.isArray(results.evidence?.rows) ? results.evidence.rows : [],
        policy: results.policy,
        ...progress
    });

    // Outcome counts are enrichment for the card. One results read per unit
    // covers every open cycle in it; if the extra reads fail, the cycles still
    // list and the card falls back to its recorded counts.
    const loadOutcomesForCycles = async ({ req, cycles, unitResults = null }) => {
        const outcomesById = new Map();
        const open = (Array.isArray(cycles) ? cycles : []).filter((cycle) => cycle.status === 'open');
        if (open.length === 0) return outcomesById;

        const groupsByUnit = new Map();
        for (const cycle of open) {
            const key = [
                toId(cycle.class),
                toId(cycle.subject),
                String(cycle.academicYear || ''),
                String(cycle.unitKey || '')
            ].join(':');
            if (!groupsByUnit.has(key)) groupsByUnit.set(key, []);
            groupsByUnit.get(key).push(cycle);
        }

        try {
            const [progress, shared] = await Promise.all([
                loadProgress({ req, cycles: open }),
                unitResults
            ]);
            await Promise.all([...groupsByUnit.values()].map(async (group) => {
                const sample = group[0];
                const results = shared?.evidence ? shared : await outcomeResultsLoader({
                    req,
                    classId: toId(sample.class),
                    subjectId: toId(sample.subject),
                    academicYear: String(sample.academicYear || ''),
                    unitKey: sample.unitKey,
                    standardIds: [...new Set(group.map((cycle) => toId(cycle.standard)))]
                });
                for (const cycle of group) {
                    outcomesById.set(toId(cycle._id), buildOutcomes({
                        cycle,
                        results,
                        progress: progressForCycle(cycle, progress)
                    }));
                }
            }));
        } catch {
            // No outcomes for these cycles; the card keeps its recorded counts.
        }

        return outcomesById;
    };

    const loadCycle = async ({ req, id, lean = false }) => {
        const query = models.ReteachCycle.findOne({ _id: id, school: req.schoolId });
        const cycle = lean ? await query.lean() : await query;
        assertCondition(cycle, 404, 'Reteach cycle not found', { code: 'RETEACH_CYCLE_NOT_FOUND' });
        await authorize({ req, classId: toId(cycle.class), subjectId: toId(cycle.subject) });
        return cycle;
    };

    // A new response takes over only the students it names. Those students
    // leave any other open round for the standard; a round is closed only
    // when it has no students left. A standard-wide decision with no
    // students (move on / extend for the whole class) closes every open round.
    // Rounds of every unit count: a skill taught in two units still has one
    // open round per student.
    // Returns what was taken over, so an undone round can give it back.
    const releaseFromOpenCycles = async ({
        req, classId, subjectId, academicYear, standardId, studentIds = [], exceptId = null
    }) => {
        const openCycles = await models.ReteachCycle.find({
            school: req.schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            standard: standardId,
            status: 'open'
        }).lean();
        const taken = new Set((Array.isArray(studentIds) ? studentIds : []).map(toId).filter(Boolean));
        const takenOver = [];
        for (const row of openCycles) {
            if (exceptId && toId(row._id) === toId(exceptId)) continue;
            const cycle = await models.ReteachCycle.findOne({ _id: row._id, school: req.schoolId });
            if (!cycle || cycle.status !== 'open') continue;
            if (taken.size === 0) {
                cycle.status = 'closed';
                cycle.closedReason = RETEACH_CLOSED_REASONS.REPLACED;
                await cycle.save();
                continue;
            }
            const current = (Array.isArray(cycle.students) ? cycle.students : []);
            // A student who is Done here stays Done; new help starts a new round.
            const done = doneStudentIds(cycle);
            const isLeaving = (studentId) => taken.has(toId(studentId)) && !done.has(toId(studentId));
            const remaining = current.filter((studentId) => !isLeaving(studentId));
            if (remaining.length === current.length) continue;
            cycle.students = remaining;
            const isFinished = remaining.every((studentId) => done.has(toId(studentId)));
            if (isFinished) {
                cycle.status = 'closed';
                cycle.closedReason = remaining.length > 0 ? RETEACH_CLOSED_REASONS.PASSED : RETEACH_CLOSED_REASONS.REPLACED;
            }
            await cycle.save();
            takenOver.push({
                cycle: cycle._id,
                students: current.filter(isLeaving),
                wasClosed: isFinished
            });
        }
        return takenOver;
    };

    const createCycle = async ({
        req,
        classId,
        subjectId,
        academicYear,
        unitKey,
        standardId,
        decision,
        note,
        followUpDate,
        studentIds,
        requireSupport = false,
        sendKey = null,
        firstAction = null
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
            unitKey,
            // Only this skill's results matter here, not the whole unit's.
            standardIds: [toId(standardId)],
            loadedUnit: { map, unit }
        });
        const summary = findSummary(results, standardId);
        assertCondition(summary, 404, 'The standard is not part of this unit', { code: 'UNIT_STANDARD_NOT_FOUND' });

        const cellByStudent = new Map();
        for (const cell of Array.isArray(results.cells) ? results.cells : []) {
            if (toId(cell.standardId) === toId(standardId)) {
                cellByStudent.set(toId(cell.studentId), cell);
            }
        }

        const notYetCount = Number(summary.notYet || 0);
        const resolvedDecision = decision || summary.decision;
        assertCondition(RETEACH_CYCLE_DECISIONS.includes(resolvedDecision), 400, 'Invalid reteach decision', {
            code: 'RETEACH_CYCLE_INVALID_DECISION'
        });

        // "Move on" and "Extend/enrich" record the decision without an
        // intervention: they need no students and no actions, and they are
        // closed the moment they are made.
        const autoClosed = resolvedDecision === 'move_on' || resolvedDecision === 'extend';
        // A support round asked for in one tap must start a round, never record
        // "move on" for the class by accident.
        assertCondition(!(requireSupport && autoClosed), 400, 'No students are not yet at mastery for this standard', {
            code: 'RETEACH_CYCLE_NOT_NEEDED'
        });
        let targetIds = [];
        const rosterIds = new Set((Array.isArray(results.students) ? results.students : []).map((student) => toId(student.id)));
        const requestedIds = Array.isArray(studentIds)
            ? Array.from(new Set(studentIds.map(toId).filter(Boolean)))
            : [];

        if (autoClosed && requestedIds.length > 0) {
            // Moving on (or extending) named students records the decision for
            // them only; any open round keeps running for everyone else.
            const unknownIds = requestedIds.filter((id) => !rosterIds.has(id));
            assertCondition(unknownIds.length === 0, 400, 'Some students are not in this class', {
                code: 'RETEACH_CYCLE_UNKNOWN_STUDENT',
                details: { studentIds: unknownIds }
            });
            targetIds = requestedIds;
        }

        if (!autoClosed) {
            assertCondition(notYetCount > 0, 400, 'No students are not yet at mastery for this standard', {
                code: 'RETEACH_CYCLE_NOT_NEEDED'
            });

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

        const parsedFollowUpDate = normalizeFollowUpDate(followUpDate);

        const release = (exceptId) => releaseFromOpenCycles({
            req,
            classId,
            subjectId,
            academicYear: year,
            standardId,
            studentIds: targetIds,
            exceptId
        });

        // A new response for the same standard takes over its students from
        // any open round; the earlier round keeps running for the others and
        // stays as history once it has nobody left. A sent practice is saved
        // first: if its key was already used, nobody may be moved.
        if (!sendKey) await release();

        const cycle = await models.ReteachCycle.create({
            school: req.schoolId,
            academicYear: year,
            class: classId,
            subject: subjectId,
            unitKey,
            standard: standardId,
            decision: resolvedDecision,
            decisionNote: String(note || '').trim(),
            followUpDate: parsedFollowUpDate,
            students: targetIds,
            actions: firstAction ? [firstAction] : [],
            baseline: {
                notYetCount,
                assessedCount: Number(summary.met || 0) + notYetCount,
                at: now(),
                students: targetIds.map((studentId) => {
                    const cell = cellByStudent.get(toId(studentId));
                    return {
                        student: studentId,
                        level: cell?.level || 'no_evidence',
                        latestDate: cell?.latest?.date || null
                    };
                })
            },
            status: autoClosed ? 'closed' : 'open',
            ...(sendKey ? { sendKey } : {}),
            createdBy: req.user?._id || null
        });

        if (sendKey) {
            const takenOver = await release(cycle._id);
            if (takenOver.length > 0) {
                cycle.takenOver = takenOver;
                await cycle.save();
            }
        }

        return serializeCycle(cycle);
    };

    const findNewestCycles = (query) => models.ReteachCycle.find(query)
        .sort({ createdAt: -1 })
        .limit(MAX_LISTED_CYCLES)
        .lean();

    // Across all units an old round can still be open, so every open one is
    // listed next to the newest rounds.
    const findCyclesOfAllUnits = async (query) => {
        const [open, newest] = await Promise.all([
            models.ReteachCycle.find({ ...query, status: 'open' }).sort({ createdAt: -1 }).lean(),
            findNewestCycles(query)
        ]);
        const listed = new Map([...newest, ...open].map((cycle) => [toId(cycle._id), cycle]));
        return [...listed.values()].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    };

    // Report quizzes each student had, for the "limit reached" note. Without it
    // the list still shows, and the server keeps the limit when a quiz is sent.
    const listRecheckUsage = async ({ req, classId, subjectId, cycles }) => {
        const checked = cycles.filter((cycle) => (cycle.actions || []).some((action) => action.type === 'recheck'));
        if (checked.length === 0) return [];
        try {
            const usages = await Promise.all([...new Set(checked.map((cycle) => String(cycle.academicYear || '')))]
                .map((academicYear) => loadRecheckUsage({
                    schoolId: req.schoolId,
                    classId,
                    subjectId,
                    academicYear,
                    standardIds: [...new Set(checked.map((cycle) => toId(cycle.standard)))],
                    models
                })));
            return usages.flatMap((usage) => usage.entries);
        } catch {
            return [];
        }
    };

    /**
     * The rounds of one unit, or of all units when no unit is named.
     * `unitResults` may carry the results they belong to, already calculated
     * with their evidence.
     */
    const listCycles = async ({ req, classId, subjectId, academicYear, unitKey, standardId, unitResults = null }) => {
        await authorize({ req, classId, subjectId });

        const query = { school: req.schoolId, class: classId, subject: subjectId };
        if (academicYear) query.academicYear = academicYear;
        if (unitKey) query.unitKey = unitKey;
        if (standardId) query.standard = standardId;

        const cycles = await (unitKey ? findNewestCycles(query) : findCyclesOfAllUnits(query));

        const outcomesById = await loadOutcomesForCycles({ req, cycles, unitResults });

        return {
            cycles: cycles.map((cycle) => ({
                ...serializeCycle(cycle),
                outcomes: outcomesById.get(toId(cycle._id)) || null
            })),
            recheckUsage: await listRecheckUsage({ req, classId, subjectId, cycles })
        };
    };

    const getCycle = async ({ req, id }) => {
        const cycle = await loadCycle({ req, id, lean: true });

        const results = await outcomeResultsLoader({
            req,
            classId: toId(cycle.class),
            subjectId: toId(cycle.subject),
            academicYear: String(cycle.academicYear || ''),
            unitKey: cycle.unitKey
        });

        const progress = await loadProgress({ req, cycles: [cycle] });
        const outcomes = buildOutcomes({
            cycle,
            results,
            progress: progressForCycle(cycle, progress)
        });
        const outcomeById = new Map(outcomes.students.map((student) => [student.studentId, student]));

        const targetIds = new Set((Array.isArray(cycle.students) ? cycle.students : []).map(toId));
        const cells = Array.isArray(results.cells) ? results.cells : [];
        const students = (Array.isArray(results.students) ? results.students : [])
            .filter((student) => targetIds.has(toId(student.id)))
            .map((student) => {
                const cell = cells.find((entry) => (
                    toId(entry.studentId) === toId(student.id)
                    && toId(entry.standardId) === toId(cycle.standard)
                ));
                const outcome = outcomeById.get(toId(student.id));
                return {
                    id: toId(student.id),
                    name: student.name,
                    level: cell?.level || 'no_evidence',
                    latest: cell?.latest || null,
                    outcome: outcome?.outcome || null,
                    step: outcome?.step || null,
                    quiz: outcome?.quiz || null,
                    recheckSubmitted: Boolean(outcome?.recheckSubmitted)
                };
            });

        const metCount = students.filter((student) => student.level === 'met').length;
        const notYetCount = students.filter((student) => student.level === 'not_yet').length;

        return {
            cycle: {
                ...serializeCycle(cycle),
                outcomes
            },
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

    const findActionItem = async (refModel, refId) => {
        if (refModel !== 'LiveLesson') return models[refModel].findById(refId).select('school class subject').lean();
        const lesson = await models.LiveLesson.findById(refId).select('school classId subjectId').lean();
        return lesson && { school: lesson.school, class: lesson.classId, subject: lesson.subjectId };
    };

    const attachAction = async ({ req, id, action = {} }) => {
        const cycle = await loadCycle({ req, id });
        assertCondition(cycle.status === 'open', 409, 'This reteach cycle is closed', {
            code: 'RETEACH_CYCLE_CLOSED'
        });

        const type = action.type;
        // Help given in person has its own route: it names a student, not an item.
        assertCondition(RETEACH_ACTION_TYPES.includes(type) && type !== IN_PERSON_ACTION, 400, 'Invalid reteach action', {
            code: 'RETEACH_ACTION_INVALID'
        });

        const expectedModel = REF_MODEL_BY_ACTION[type];
        const refModel = action.refModel || expectedModel;
        assertCondition(refModel === expectedModel, 400, 'The action reference does not match its type', {
            code: 'RETEACH_ACTION_REF_INVALID'
        });

        const refId = toId(action.refId);
        const ref = await findActionItem(expectedModel, refId);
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
            if (type === 'recheck') {
                // So a result of this quiz finds its way back to the round.
                await models.StandardAssignment.updateOne(
                    { _id: refId, school: req.schoolId, 'supportLink.reteachCycle': null },
                    { $set: { 'supportLink.reteachCycle': cycle._id } }
                );
            }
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

        // One student at the limit never blocks the others in the round.
        const studentIds = cycle.students || [];
        const atLimit = await findAtLimit({ req, cycle, policy, studentIds });
        assertCondition(atLimit.length === 0 || atLimit.length < studentIds.length, 409, 'The reassessment limit for this standard is reached', {
            code: 'REASSESSMENT_CAP_REACHED'
        });
    };

    const findAtLimit = ({ req, cycle, policy, studentIds }) => findStudentsAtLimit({
        policy,
        studentIds,
        schoolId: req.schoolId,
        classId: toId(cycle.class),
        subjectId: toId(cycle.subject),
        academicYear: String(cycle.academicYear || ''),
        standardId: toId(cycle.standard),
        models
    });

    // Ends a round for the teacher. No level changes. A round whose students all
    // passed already, such as one from before rounds closed by themselves, is
    // saved as passed.
    const closeCycle = async ({ req, id }) => {
        await loadCycle({ req, id, lean: true });
        try {
            await settle({ schoolId: req.schoolId, roundId: id });
        } catch (error) {
            logger.error('support_round_settle_failed', { roundId: toId(id), error: error?.message || String(error) });
        }
        const cycle = await loadCycle({ req, id });
        if (cycle.status !== 'closed') {
            cycle.status = 'closed';
            cycle.closedReason = RETEACH_CLOSED_REASONS.ENDED_BY_TEACHER;
            await cycle.save();
        }
        return serializeCycle(cycle);
    };

    const updateCycle = async ({ req, id, action, status, note, followUpDate }) => {
        if (note !== undefined || followUpDate !== undefined) {
            const cycle = await loadCycle({ req, id });
            assertCondition(cycle.status === 'open', 409, 'This reteach cycle is closed', {
                code: 'RETEACH_CYCLE_CLOSED'
            });
            if (note !== undefined) cycle.decisionNote = String(note || '').trim();
            if (followUpDate !== undefined) cycle.followUpDate = normalizeFollowUpDate(followUpDate);
            await cycle.save();
            return serializeCycle(cycle);
        }
        if (status === 'undone') {
            const cycle = await loadCycle({ req, id });
            if (cycle.status !== 'undone') {
                assertCondition(!cycle.completed?.length, 409, 'A student already passed, so this support can only be ended', {
                    code: 'RETEACH_CYCLE_HAS_DONE'
                });
                cycle.status = 'undone';
                await cycle.save();
            }
            return serializeCycle(cycle);
        }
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

    // Adds students to a running round without closing it for anyone else.
    // They leave any other open round for the standard, join this round's
    // practice and re-check if those were already sent, and join its draft.
    const addStudents = async ({ req, id, studentIds }) => {
        const cycle = await loadCycle({ req, id });
        assertCondition(cycle.status === 'open', 409, 'This reteach cycle is closed', {
            code: 'RETEACH_CYCLE_CLOSED'
        });
        const requested = Array.from(new Set((Array.isArray(studentIds) ? studentIds : []).map(toId).filter(Boolean)));
        assertCondition(requested.length > 0, 400, 'Choose at least one student', {
            code: 'RETEACH_CYCLE_NO_STUDENTS'
        });

        const year = String(cycle.academicYear || '');
        const classId = toId(cycle.class);
        const subjectId = toId(cycle.subject);
        const results = await resultsLoader({
            req,
            classId,
            subjectId,
            academicYear: year,
            unitKey: cycle.unitKey
        });
        const rosterIds = new Set((Array.isArray(results.students) ? results.students : []).map((student) => toId(student.id)));
        const unknownIds = requested.filter((studentId) => !rosterIds.has(studentId));
        assertCondition(unknownIds.length === 0, 400, 'Some students are not in this class', {
            code: 'RETEACH_CYCLE_UNKNOWN_STUDENT',
            details: { studentIds: unknownIds }
        });

        const current = new Set((Array.isArray(cycle.students) ? cycle.students : []).map(toId));
        const newIds = requested.filter((studentId) => !current.has(studentId));
        if (newIds.length === 0) return serializeCycle(cycle);

        await releaseFromOpenCycles({
            req,
            classId,
            subjectId,
            academicYear: year,
            standardId: toId(cycle.standard),
            studentIds: newIds
        });

        const atLimit = await findAtLimit({
            req, cycle, policy: await policyLoader(req.schoolId), studentIds: newIds
        });
        const underLimit = newIds.filter((studentId) => !atLimit.includes(studentId));

        const cellByStudent = new Map();
        for (const cell of Array.isArray(results.cells) ? results.cells : []) {
            if (toId(cell.standardId) === toId(cycle.standard)) cellByStudent.set(toId(cell.studentId), cell);
        }

        cycle.students = [...(Array.isArray(cycle.students) ? cycle.students : []), ...newIds];
        if (!cycle.baseline) cycle.baseline = {};
        cycle.baseline.students = [
            ...(Array.isArray(cycle.baseline.students) ? cycle.baseline.students : []),
            ...newIds.map((studentId) => {
                const cell = cellByStudent.get(studentId);
                return {
                    student: studentId,
                    level: cell?.level || 'no_evidence',
                    latestDate: cell?.latest?.date || null,
                    startedAt: now()
                };
            })
        ];
        if (cycle.draftPack && Array.isArray(cycle.draftPack.studentIds)) {
            cycle.draftPack = {
                ...cycle.draftPack,
                studentIds: Array.from(new Set([...cycle.draftPack.studentIds.map(toId), ...newIds]))
            };
            if (typeof cycle.markModified === 'function') cycle.markModified('draftPack');
        }
        // A report quiz was sent to chosen students after their help, so it never
        // reaches someone who joins later. The quiz that waits for the practice does.
        const joins = (type) => (cycle.actions || [])
            .filter((action) => action.type === type && action.refId && !action.sendKey);
        for (const action of joins('recheck')) {
            if (action.students?.length > 0) action.students = [...action.students, ...underLimit];
            else if (atLimit.length > 0) {
                action.students = cycle.students.filter((studentId) => !atLimit.includes(toId(studentId)));
            }
        }
        await cycle.save();

        // Only items that name their students: an item for the whole class
        // already reaches them.
        const addTo = async (type, ids) => {
            const sentIds = joins(type).map((action) => action.refId);
            if (sentIds.length === 0 || ids.length === 0) return;
            await models.StandardAssignment.updateMany(
                { _id: { $in: sentIds }, school: req.schoolId, 'students.0': { $exists: true } },
                { $addToSet: { students: { $each: ids } } }
            );
        };
        await addTo('practice', newIds);
        await addTo('recheck', underLimit);

        return serializeCycle(cycle);
    };

    // Undo: students this round took over go back to the round they came from.
    const giveBackStudents = async ({ req, cycle, studentIds }) => {
        const leaving = new Set((studentIds || []).map(toId));
        for (const entry of Array.isArray(cycle.takenOver) ? cycle.takenOver : []) {
            const returning = (entry.students || []).filter((studentId) => leaving.has(toId(studentId)));
            if (returning.length === 0) continue;
            const earlier = await models.ReteachCycle.findOne({ _id: entry.cycle, school: req.schoolId });
            if (!earlier || earlier.status === 'undone' || (earlier.status === 'closed' && !entry.wasClosed)) continue;
            const present = new Set((earlier.students || []).map(toId));
            earlier.students = [...(earlier.students || []), ...returning.filter((id) => !present.has(toId(id)))];
            earlier.status = 'open';
            earlier.closedReason = null;
            await earlier.save();
        }
    };

    // The round as the caller may see it: access is checked like every other
    // read. Used to look up the class before a teaching status check.
    const findCycle = ({ req, id }) => loadCycle({ req, id, lean: true });

    return { createCycle, listCycles, getCycle, attachAction, closeCycle, updateCycle, addStudents, findCycle, giveBackStudents };
};

export const reteachCycleService = createReteachCycleService();

export default reteachCycleService;
