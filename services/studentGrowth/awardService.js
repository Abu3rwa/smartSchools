import PlpAward from '../../models/PlpAward.js';
import PlpEvidence from '../../models/PlpEvidence.js';
import PlpStudentRecord from '../../models/PlpStudentRecord.js';
import PlpTraitConfig from '../../models/PlpTraitConfig.js';
import Student from '../../models/Student.js';
import { resolveResultsPeriod } from '../curriculumLoop/evidence/resultsPeriod.js';
import { writePlpAudit } from '../plpAuditService.js';
import { PROBLEM_NOTE_TYPE } from '../plpNoteRules.js';
import { fullName, startOfMonth } from './noteService.js';
import { classesFor, getGrowthScope, growthError, requireClass } from './scopeService.js';

const toId = (value) => (value ? String(value._id || value) : '');

export const AWARD_RANGES = ['year', 'semester_1', 'semester_2', 'month'];

const isInRange = async (req, scope, range) => {
    if (range === 'month') {
        const start = startOfMonth();
        return (date) => new Date(date) >= start;
    }
    if (!range.startsWith('semester')) return () => true;
    const { includes } = await resolveResultsPeriod({
        schoolId: req.schoolId, academicYear: scope.academicYear, school: req.school, requested: range
    });
    return includes || (() => true);
};

/** The trait's notes in these classes. Problems and unchecked notes never count. */
const loadTraitNotes = async ({ req, scope, classIds, traitId, studentId = null }) => {
    const records = await PlpStudentRecord.find({
        school: req.schoolId,
        academicYear: scope.academicYear,
        class: { $in: classIds },
        ...(studentId ? { student: studentId } : {})
    }).select('_id').lean();
    return PlpEvidence.find({
        school: req.schoolId,
        plpRecord: { $in: records.map((row) => row._id) },
        traitId,
        type: { $ne: PROBLEM_NOTE_TYPE },
        reviewStatus: { $ne: 'needs_review' }
    }).select('student createdAt note').lean();
};

const awardDto = (row) => ({
    id: toId(row),
    studentId: toId(row.student),
    decision: row.decision,
    reason: row.reason || '',
    noteCount: row.noteCount || 0,
    decidedAt: row.decidedAt,
    decidedBy: fullName(row.decidedBy)
});

// Awards belong to the homeroom teacher, as before; admins see every class.
const awardClasses = async (req, classId) => (await classesFor(req, classId)).filter((row) => row.level === 'full');

const requireTrait = async (schoolId, traitId) => {
    const trait = await PlpTraitConfig.findOne({ _id: traitId, school: schoolId }).select('name code month isActive').lean();
    if (!trait) throw growthError(404, 'Choose a trait from the list.', 'TRAIT_UNKNOWN');
    return trait;
};

export const listAwards = async ({ req, traitId, range = 'year', classId = '' }) => {
    const scope = await getGrowthScope(req);
    const classes = await awardClasses(req, classId);
    const classIds = classes.map((row) => row.id);
    const trait = await requireTrait(req.schoolId, traitId);
    const [includes, students, notes, awards, earlier] = await Promise.all([
        isInRange(req, scope, range),
        Student.find({ school: req.schoolId, currentClass: { $in: classIds }, status: 'active' })
            .select('firstName lastName currentClass').lean(),
        loadTraitNotes({ req, scope, classIds, traitId }),
        PlpAward.find({ school: req.schoolId, academicYear: scope.academicYear, trait: traitId, class: { $in: classIds } })
            .populate('decidedBy', 'firstName lastName').sort({ decidedAt: -1 }).lean(),
        PlpStudentRecord.find({
            school: req.schoolId, academicYear: scope.academicYear, class: { $in: classIds }, awardDecision: { $in: ['selected', 'not_selected'] }
        }).select('student class month awardDecision awardDecisionReason')
            .populate('student', 'firstName lastName').sort({ month: 1 }).lean()
    ]);
    const counts = new Map();
    const last = new Map();
    for (const note of notes) {
        if (!includes(note.createdAt)) continue;
        const id = toId(note.student);
        counts.set(id, (counts.get(id) || 0) + 1);
        if (!last.has(id) || note.createdAt > last.get(id).createdAt) last.set(id, note);
    }
    const classById = new Map(classes.map((row) => [row.id, row.name]));
    const awardsByStudent = new Map();
    for (const row of awards.map(awardDto)) {
        awardsByStudent.set(row.studentId, [...(awardsByStudent.get(row.studentId) || []), row]);
    }
    return {
        trait: { id: toId(trait), name: trait.name },
        canDecide: scope.canWritePlp,
        students: students
            .map((row) => ({
                id: toId(row),
                name: fullName(row),
                classId: toId(row.currentClass),
                className: classById.get(toId(row.currentClass)) || '',
                noteCount: counts.get(toId(row)) || 0,
                lastNoteAt: last.get(toId(row))?.createdAt || null,
                lastNote: last.get(toId(row))?.note || '',
                awards: awardsByStudent.get(toId(row)) || []
            }))
            .filter((row) => row.noteCount > 0 || row.awards.length > 0)
            .sort((a, b) => b.noteCount - a.noteCount || a.name.localeCompare(b.name)),
        earlier: earlier.filter((row) => row.student).map((row) => ({
            id: toId(row),
            name: fullName(row.student),
            className: classById.get(toId(row.class)) || '',
            month: row.month,
            decision: row.awardDecision,
            reason: row.awardDecisionReason || ''
        }))
    };
};

/** Saves a decision, or changes one when `awardId` names it. */
export const decideAward = async ({ req, payload }) => {
    const { scope, classroom } = await requireClass(req, payload.classId);
    if (!scope.canWritePlp || classroom.level !== 'full') {
        throw growthError(403, 'You can decide awards only for your homeroom class.', 'AWARD_NOT_YOURS');
    }
    const reason = String(payload.reason || '').trim();
    if (payload.decision === 'not_selected' && !reason) {
        throw growthError(400, 'Write a short reason.', 'REASON_REQUIRED');
    }
    const student = await Student.findOne({
        _id: payload.studentId, school: req.schoolId, currentClass: classroom.id, status: 'active'
    }).select('_id').lean();
    if (!student) throw growthError(400, 'This student is not in the class you chose.', 'STUDENT_NOT_IN_CLASS');
    await requireTrait(req.schoolId, payload.traitId);
    const notes = await loadTraitNotes({
        req, scope, classIds: [classroom.id], traitId: payload.traitId, studentId: payload.studentId
    });
    const change = { decision: payload.decision, reason, decidedBy: req.user._id, decidedAt: new Date(), noteCount: notes.length };
    const about = {
        school: req.schoolId,
        academicYear: scope.academicYear,
        student: payload.studentId,
        class: classroom.id,
        trait: payload.traitId
    };
    let award;
    if (payload.awardId) {
        award = await PlpAward.findOneAndUpdate(
            { _id: payload.awardId, school: req.schoolId, student: payload.studentId, trait: payload.traitId },
            { $set: change },
            { returnDocument: 'after' }
        ).lean();
        if (!award) throw growthError(404, 'This award was not found. Refresh the page.', 'AWARD_NOT_FOUND');
    } else {
        award = await PlpAward.findOneAndUpdate(
            { school: req.schoolId, decidedBy: req.user._id, requestKey: payload.requestKey },
            { $setOnInsert: { ...about, decision: change.decision, reason, decidedAt: change.decidedAt, noteCount: notes.length } },
            { upsert: true, returnDocument: 'after' }
        ).lean();
    }
    await writePlpAudit({
        school: req.schoolId,
        actor: req.user._id,
        action: 'award_decision',
        targetType: 'PlpAward',
        targetId: award._id,
        meta: { decision: change.decision, reason, trait: payload.traitId, student: payload.studentId }
    });
    return awardDto(award);
};
