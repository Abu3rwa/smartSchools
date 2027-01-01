import Class from '../../models/Class.js';
import PlpEvidence from '../../models/PlpEvidence.js';
import PlpStudentRecord from '../../models/PlpStudentRecord.js';
import PlpTraitConfig from '../../models/PlpTraitConfig.js';
import Student from '../../models/Student.js';
import { categoryByKey, NO_NOTE_PLACEHOLDER } from '../../constants/teacherBehavior.js';
import { teacherBehaviorEntryBodySchema } from '../../validators/teacherBehaviorValidators.js';
import { canManageBehaviorAdmin } from '../behavior/accessService.js';
import { queryBehaviorEvents } from '../behavior/eventQueryService.js';
import { createEntry, toEntryDto } from '../behavior/teacherBehaviorService.js';
import { writePlpAudit } from '../plpAuditService.js';
import { noteAddsPoints, noteVisibility, PROBLEM_NOTE_TYPE } from '../plpNoteRules.js';
import { applyNoteChange } from '../plpNoteScoreService.js';
import {
    findOrCreateObservationRecord,
    resolveCycleById,
    resolveCycleForDate,
    resolveObservationRecordTheme
} from '../plpObservationRecordService.js';
import { assertTeacherCanCaptureClass } from '../timetable/currentPeriodService.js';
import { classesFor, getGrowthScope, growthError, noteScopeFilter, requireClass } from './scopeService.js';

const toId = (value) => (value ? String(value._id || value) : '');

export const fullName = (row) => [row?.firstName, row?.lastName].filter(Boolean).join(' ').trim();

const TYPE_BY_KIND = {
    positive: 'positive_example',
    observation: 'observation',
    reflection: 'reflection',
    problem: PROBLEM_NOTE_TYPE
};
export const kindOfType = (type) => Object.keys(TYPE_BY_KIND).find((kind) => TYPE_BY_KIND[kind] === type) || 'observation';

const traitDto = (trait) => (trait?._id ? { id: toId(trait), name: trait.name, code: trait.code } : null);

const noteDto = (row, user) => ({
    id: `note:${row._id}`,
    noteId: toId(row),
    recordId: toId(row.plpRecord),
    kind: kindOfType(row.type),
    text: row.note === NO_NOTE_PLACEHOLDER ? '' : row.note,
    originalText: row.originalNote || '',
    trait: traitDto(row.traitId),
    // Notes from before the choice existed are read by families unless they are problems.
    visibility: row.visibility || (row.type === PROBLEM_NOTE_TYPE ? 'staff' : 'family'),
    needsCheck: row.reviewStatus === 'needs_review',
    at: row.createdAt,
    student: { id: toId(row.student), name: fullName(row.student) },
    classId: toId(row.class),
    author: fullName(row.teacher),
    isMine: toId(row.teacher) === toId(user),
    // Words the AI sorted are kept as they were; the note can only be deleted.
    canReword: row.source !== 'ai_classified',
    problem: null
});

const problemDto = (event, linkedNote, user) => {
    const entry = toEntryDto(event);
    return {
        id: `behavior:${entry.id}`,
        noteId: toId(linkedNote),
        recordId: toId(linkedNote?.plpRecord),
        kind: event.incidentType === 'positive' ? 'positive' : 'problem',
        text: entry.notes,
        originalText: linkedNote?.originalNote || '',
        trait: traitDto(linkedNote?.traitId),
        visibility: 'staff',
        needsCheck: false,
        at: entry.occurredAt,
        student: { id: entry.student.id, name: entry.student.name },
        classId: toId(event.class),
        author: fullName(linkedNote?.teacher),
        isMine: toId(event.reportedBy) === toId(user),
        problem: {
            entryId: entry.id,
            source: entry.source,
            category: entry.category,
            severity: entry.severity,
            place: entry.place,
            action: entry.followUpAction,
            dueAt: entry.followUpDate,
            followUpNeeded: entry.followUp.needed,
            doneAt: entry.followUp.completedAt,
            reviewStatus: entry.review.status,
            messageStatus: entry.communication.status,
            formalCase: entry.formalCase ? { id: entry.formalCase.id, status: entry.formalCase.status } : null
        }
    };
};

/** Behavior records of these classes, by Behavior's own reading rules. */
export const loadBehaviorEvents = async ({ req, scope, classes, studentId = null, match = {}, limit = 200 }) => {
    if (!scope.behaviorEnabled || classes.length === 0) return { items: [], total: 0 };
    return queryBehaviorEvents({
        schoolId: req.schoolId,
        studentId,
        classIds: classes.map((row) => row.id),
        includeConfidential: canManageBehaviorAdmin(req.user),
        match,
        limit
    });
};

/**
 * Notes and Behavior records as one list, newest first. A problem that has
 * both is shown once.
 */
export const listNotes = async ({ req, classId = '', studentId = '', kind = '', since = null, limit = 60 }) => {
    const scope = await getGrowthScope(req);
    const classes = await classesFor(req, classId);
    const max = Math.min(Math.max(Number(limit) || 60, 1), 300);
    const wantsNotes = scope.behaviorEnabled ? { behaviorEntry: null } : {};
    const [notes, events] = await Promise.all([
        PlpEvidence.find({
            ...noteScopeFilter(req, classes),
            ...wantsNotes,
            ...(studentId ? { student: studentId } : {}),
            ...(kind ? { type: TYPE_BY_KIND[kind] || kind } : {}),
            ...(since ? { createdAt: { $gte: since } } : {})
        })
            .populate('student', 'firstName lastName')
            .populate('teacher', 'firstName lastName')
            .populate('traitId', 'name code')
            .sort({ createdAt: -1 })
            .limit(max)
            .lean(),
        kind && !['problem', 'positive'].includes(kind) ? { items: [] } : loadBehaviorEvents({
            req,
            scope,
            classes,
            studentId: studentId || null,
            match: {
                ...(since ? { incidentDate: { $gte: since } } : {}),
                ...(kind === 'positive' ? { incidentType: 'positive' } : {}),
                ...(kind === 'problem' ? { incidentType: { $ne: 'positive' } } : {})
            },
            limit: max
        })
    ]);
    const linked = events.items.length
        ? await PlpEvidence.find({ school: req.schoolId, behaviorEntry: { $in: events.items.map((row) => row._id) } })
            .select('behaviorEntry originalNote traitId teacher plpRecord')
            .populate('traitId', 'name code')
            .populate('teacher', 'firstName lastName')
            .lean()
        : [];
    const linkedByEntry = new Map(linked.map((row) => [toId(row.behaviorEntry), row]));
    return [
        ...notes.map((row) => noteDto(row, req.user)),
        ...events.items
            .filter((row) => row.student)
            .map((row) => problemDto(row, linkedByEntry.get(toId(row)), req.user))
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, max);
};

export const startOfMonth = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), 1);

const startOfDay = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate());

export const classStudents = (req, classId) => Student.find({
    school: req.schoolId, currentClass: classId, status: 'active'
}).select('firstName lastName studentId').sort({ firstName: 1, lastName: 1 }).lean();

/** The Write page for one class: its students, today's notes, and who has no note this month. */
export const getWritePage = async ({ req, classId }) => {
    const { classroom } = await requireClass(req, classId);
    const [students, today, noted] = await Promise.all([
        classStudents(req, classId),
        listNotes({ req, classId, since: startOfDay() }),
        PlpEvidence.distinct('student', {
            ...noteScopeFilter(req, [classroom]), createdAt: { $gte: startOfMonth() }
        })
    ]);
    const seen = new Set([...noted.map(toId), ...today.map((note) => note.student.id)]);
    return {
        students: students.map((row) => ({ id: toId(row), name: fullName(row) })),
        today,
        withoutNote: students.filter((row) => !seen.has(toId(row))).map((row) => ({ id: toId(row), name: fullName(row) }))
    };
};

/** Two saves for the same new record can meet; the second one uses the first one's record. */
export const recordForStudent = async ({ req, student, classId, academicYear, theme = '', cycleId = '', at = new Date() }) => {
    const month = at.getMonth() + 1;
    const scope = { schoolId: req.schoolId, academicYear };
    const cycle = cycleId
        ? await resolveCycleById({ ...scope, cycleId })
        : await resolveCycleForDate({ ...scope, date: at });
    const options = {
        user: { _id: req.user._id, school: req.schoolId },
        studentId: student._id,
        classId,
        academicYear,
        cycleId: cycle?._id || null,
        month,
        theme: await resolveObservationRecordTheme(req.schoolId, academicYear, month, theme)
    };
    try {
        return await findOrCreateObservationRecord(options);
    } catch (error) {
        if (error.code !== 11000) throw error;
        return findOrCreateObservationRecord(options);
    }
};

const findTrait = async (schoolId, traitId) => {
    if (!traitId) return null;
    const trait = await PlpTraitConfig.findOne({ _id: traitId, school: schoolId, isActive: true })
        .select('name code themeCode').lean();
    if (!trait) throw growthError(400, 'Choose a trait from the list.', 'TRAIT_UNKNOWN');
    return trait;
};

const saveBehaviorRecord = async ({ req, payload, text }) => {
    const parsed = teacherBehaviorEntryBodySchema.safeParse({
        ...payload.problem,
        student: payload.studentId,
        notes: text,
        requestKey: payload.requestKey,
        ...(payload.originalText && payload.originalText !== text ? { originalDescription: payload.originalText.slice(0, 1000) } : {})
    });
    if (!parsed.success) throw growthError(400, parsed.error.issues[0].message, 'PROBLEM_INVALID');
    const { entry } = await createEntry({ req, payload: parsed.data });
    return entry;
};

const isDuplicate = (error) => error?.code === 11000;

/**
 * Saves one note about one student. A problem is one event with two linked
 * sides: the Behavior record, which holds what happened, where and what is
 * next, and the note in the student's PLP. Both sides are found again by the
 * same key, so a retry finishes a half-saved note and never adds a second one.
 */
export const saveNote = async ({ req, payload }) => {
    const { scope, classroom } = await requireClass(req, payload.classId);
    if (payload.kind === 'problem' ? !(scope.canWritePlp || scope.canManageBehavior) : !scope.canWritePlp) {
        throw growthError(403, 'You can read notes here, but not write them.', 'READ_ONLY');
    }
    const type = TYPE_BY_KIND[payload.kind];
    const isProblem = type === PROBLEM_NOTE_TYPE;
    const toBehavior = isProblem && scope.behaviorEnabled;
    const text = String(payload.text || '').trim();

    const student = await Student.findOne({ _id: payload.studentId, school: req.schoolId, status: 'active' })
        .select('firstName lastName currentClass').lean();
    if (!student) throw growthError(404, 'Student not found.', 'STUDENT_NOT_FOUND');
    if (toId(student.currentClass) !== classroom.id) {
        throw growthError(400, 'This student is not in the class you chose.', 'STUDENT_NOT_IN_CLASS');
    }

    // A problem follows Behavior's rule: any time, for any class they teach.
    // Other notes keep the PLP rule: the homeroom class, or a lesson now.
    const capture = toBehavior ? {} : await assertTeacherCanCaptureClass({
        user: { ...(req.user.toObject?.() || req.user), role: scope.isAdmin ? 'admin' : req.user.role, school: req.schoolId },
        classId: classroom.id,
        periodId: payload.periodId,
        tzOffset: payload.tzOffset
    });
    const trait = await findTrait(req.schoolId, payload.traitId);
    const mine = { school: req.schoolId, teacher: req.user._id };

    const entry = toBehavior ? await saveBehaviorRecord({ req, payload, text }) : null;
    const saved = await PlpEvidence.findOne({
        ...mine, ...(entry ? { behaviorEntry: entry.id } : { requestKey: payload.requestKey })
    }).select('_id').lean();
    if (saved) return { id: toId(saved), entryId: entry?.id || null };

    const record = await recordForStudent({
        req,
        student,
        classId: classroom.id,
        academicYear: scope.academicYear,
        theme: trait?.themeCode || '',
        cycleId: payload.cycleId
    });
    const original = String(payload.originalText || '').trim();
    let note;
    try {
        note = await PlpEvidence.create({
            ...mine,
            plpRecord: record._id,
            student: student._id,
            traitId: trait?._id || null,
            type,
            note: text,
            ...(original && original !== text ? { originalNote: original.slice(0, 2000) } : {}),
            taggedTraits: trait ? [trait.code] : [],
            source: payload.suggested ? 'ai_classified' : 'manual',
            aiConfidence: payload.suggested?.confidence || null,
            aiRationale: payload.suggested?.reason || null,
            reviewStatus: 'confirmed',
            visibility: noteVisibility({ type, requested: payload.visibility }),
            countedInScore: noteAddsPoints(type),
            class: classroom.id,
            subject: capture.assignment?.subject?._id || capture.subject?._id || null,
            period: capture.assignment?.period?._id || null,
            capturedVia: capture.via === 'timetable' ? 'timetable' : 'manual',
            ...(entry ? { behaviorEntry: entry.id } : {}),
            requestKey: payload.requestKey
        });
    } catch (error) {
        if (!isDuplicate(error)) throw error;
        const twin = await PlpEvidence.findOne({ ...mine, requestKey: payload.requestKey }).select('_id').lean();
        return { id: toId(twin), entryId: entry?.id || null };
    }
    await applyNoteChange({ schoolId: req.schoolId, record: await PlpStudentRecord.findById(record._id), after: note });
    await writePlpAudit({
        school: req.schoolId,
        actor: req.user._id,
        action: 'evidence_created',
        targetType: 'PlpEvidence',
        targetId: note._id,
        meta: { recordId: record._id, type, ...(entry ? { behaviorEntry: entry.id } : {}) }
    });
    return { id: toId(note), entryId: entry?.id || null };
};

/**
 * A teacher agrees with the trait the AI suggested, or chooses another one.
 * Only the teacher who wrote the note, or an admin, decides.
 */
export const confirmNote = async ({ req, noteId, traitId }) => {
    const scope = await getGrowthScope(req);
    const note = await PlpEvidence.findOne({
        _id: noteId, school: req.schoolId, reviewStatus: 'needs_review',
        ...(scope.isAdmin ? {} : { teacher: req.user._id })
    });
    if (!note) throw growthError(404, 'This note was already checked.', 'NOTE_CHECKED');
    const record = await PlpStudentRecord.findOne({ _id: note.plpRecord, school: req.schoolId });
    if (!record) throw growthError(404, 'The PLP record was not found.', 'RECORD_NOT_FOUND');
    if (record.status === 'locked') throw growthError(400, 'This PLP record is locked.', 'RECORD_LOCKED');
    const trait = await findTrait(req.schoolId, traitId);
    const before = { traitId: note.traitId, countedInScore: note.countedInScore };
    note.traitId = trait?._id || null;
    note.taggedTraits = trait ? [trait.code] : [];
    note.reviewStatus = 'confirmed';
    note.countedInScore = noteAddsPoints(note.type);
    await note.save();
    await applyNoteChange({ schoolId: req.schoolId, record, before, after: note });
    await writePlpAudit({
        school: req.schoolId, actor: req.user._id, action: 'evidence_updated',
        targetType: 'PlpEvidence', targetId: note._id, meta: { recordId: record._id, confirmed: true }
    });
    return { id: toId(note) };
};

export const problemTitle = (category) => categoryByKey(category)?.label || 'Other';

/** Class names for a list that spans classes. */
export const classNames = async (schoolId, ids) => {
    const rows = await Class.find({ _id: { $in: ids }, school: schoolId }).select('name').lean();
    return new Map(rows.map((row) => [toId(row), row.name]));
};
