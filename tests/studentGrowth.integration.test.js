import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import mongoose from 'mongoose';
import BehaviorSettings from '../models/BehaviorSettings.js';
import Class from '../models/Class.js';
import PlpAward from '../models/PlpAward.js';
import PlpEvidence from '../models/PlpEvidence.js';
import PlpGoal from '../models/PlpGoal.js';
import PlpStudentRecord from '../models/PlpStudentRecord.js';
import PlpTask from '../models/PlpTask.js';
import PlpTraitConfig from '../models/PlpTraitConfig.js';
import School from '../models/School.js';
import Student from '../models/Student.js';
import StudentBehavior from '../models/StudentBehavior.js';
import Subject from '../models/Subject.js';
import Teacher from '../models/Teacher.js';
import User from '../models/User.js';
import { listPlaces, savePlaces } from '../services/behavior/placesService.js';
import { decideAward, listAwards } from '../services/studentGrowth/awardService.js';
import { getSuggestedGoals, giveGoal } from '../services/studentGrowth/goalService.js';
import { readDraft } from '../services/studentGrowth/draftService.js';
import { confirmNote, getWritePage, listNotes, saveNote } from '../services/studentGrowth/noteService.js';
import { getClassTable, getFollowUp, getStudentPage } from '../services/studentGrowth/overviewService.js';
import { getGrowthScope } from '../services/studentGrowth/scopeService.js';
import { familyNoteFilter } from '../services/plpNoteRules.js';

const YEAR = '2026-2027';
const key = () => randomUUID();
const id = () => new mongoose.Types.ObjectId();
const skip = process.env.BEHAVIOR_TEST_MONGO !== '1';

const people = {};
const as = (user, query = {}) => ({
    user: people[user], schoolId: people[user].school, school: { _id: people[user].school, currentAcademicYear: YEAR, academicYear: YEAR }, query, body: {}
});
const refused = (statusCode) => (error) => error.statusCode === statusCode;

const seed = async () => {
    const school = id();
    const other = id();
    const [homeroomSubject, english, math] = [id(), id(), id()];
    const [homeroomTeacher, englishTeacher] = [id(), id()];
    const ids = { school, other, english, math, z: id(), r: id(), foreign: id(), sami: id(), hala: id(), ruba: id(), stranger: id(), kind: id(), brave: id() };
    const person = (role, schoolId = school) => ({ _id: id(), role, school: schoolId, firstName: 'Test', lastName: role });
    Object.assign(people, {
        homeroom: person('teacher'), english: person('teacher'), admin: person('admin'), foreign: person('admin', other), behavior: person('behavior_manager')
    });
    await School.collection.insertMany([{ _id: school, name: 'Test school' }, { _id: other, name: 'Other school' }]);
    await User.collection.insertMany(Object.values(people).map((row, i) => ({ ...row, email: `person${i}@example.test` })));
    await Subject.collection.insertMany([
        { _id: homeroomSubject, school, name: 'Homeroom', code: 'HR', isActive: true },
        { _id: english, school, name: 'English', code: 'ENG', isActive: true },
        { _id: math, school, name: 'Math', code: 'MATH', isActive: true }
    ]);
    await Teacher.collection.insertMany([
        { _id: homeroomTeacher, school, user: people.homeroom._id, isActive: true, assignedClasses: [] },
        { _id: englishTeacher, school, user: people.english._id, isActive: true, assignedClasses: [] }
    ]);
    const classroom = (_id, name, schoolId, subjects) => ({ _id, school: schoolId, name, grade: 'Grade 5', section: name, academicYear: YEAR, isActive: true, subjects });
    await Class.collection.insertMany([
        classroom(ids.z, '5-Z', school, [{ subject: homeroomSubject, teacher: homeroomTeacher }, { subject: english, teacher: englishTeacher }, { subject: math, teacher: homeroomTeacher }]),
        classroom(ids.r, '5-Q', school, [{ subject: homeroomSubject, teacher: id() }]),
        classroom(ids.foreign, 'F', other, [])
    ]);
    const student = (_id, firstName, currentClass, schoolId = school) => ({ _id, school: schoolId, firstName, lastName: 'Test', currentClass, status: 'active', studentId: `S-${_id}` });
    await Student.collection.insertMany([
        student(ids.sami, 'Sami', ids.z), student(ids.hala, 'Hala', ids.z), student(ids.ruba, 'Ruba', ids.r), student(ids.stranger, 'Stranger', ids.foreign, other)
    ]);
    const month = new Date().getMonth() + 1;
    await PlpTraitConfig.collection.insertMany([
        { _id: ids.kind, school, name: 'Kindness', code: 'KIND', themeCode: 'confidence', month: null, isActive: true, displayOrder: 1 },
        { _id: ids.brave, school, name: 'Courage', code: 'BRAVE', themeCode: 'confidence', month: (month % 12) + 1, isActive: true, displayOrder: 2 }
    ]);
    return ids;
};

const problem = (extra = {}) => ({
    category: 'disruptive', severity: 'minor', location: 'classroom', followUp: true,
    followUpAction: 'Talk with the student', followUpDate: new Date(Date.now() - 86400000).toISOString(), ...extra
});

test('Student growth against an isolated local MongoDB', { skip }, async (t) => {
    await mongoose.connect(`mongodb://127.0.0.1:27028/test_growth_${randomUUID().replaceAll('-', '')}`, { serverSelectionTimeoutMS: 3000 });
    try {
        const ids = await seed();
        await BehaviorSettings.create([{ school: ids.school, enabled: true }, { school: ids.other, enabled: true }]);
        for (const model of [PlpEvidence, PlpGoal, PlpAward, PlpStudentRecord, StudentBehavior]) await model.init();
        const z = String(ids.z);
        const note = (extra) => ({ classId: z, studentId: String(ids.sami), kind: 'positive', text: 'Helped a classmate.', requestKey: key(), ...extra });

        await t.test('each person sees only their own classes', async () => {
            const homeroom = await getGrowthScope(as('homeroom'));
            assert.deepEqual(homeroom.classes.map((row) => [row.name, row.level]), [['5-Z', 'full']]);
            const english = await getGrowthScope(as('english'));
            assert.deepEqual(english.classes.map((row) => [row.name, row.level]), [['5-Z', 'subject']]);
            assert.deepEqual(english.classes[0].subjects.map((row) => row.name), ['English']);
            assert.equal((await getGrowthScope(as('admin'))).classes.length, 2);
            assert.deepEqual((await getGrowthScope(as('foreign'))).classes.map((row) => row.name), ['F']);
            await assert.rejects(getWritePage({ req: as('homeroom'), classId: String(ids.r) }), refused(403));
            await assert.rejects(getStudentPage({ req: as('foreign'), studentId: String(ids.sami) }), refused(404));
        });

        await t.test('a positive note adds its point once, keeps the teacher\'s words and goes to the family', async () => {
            const payload = note({ traitId: String(ids.kind), text: 'Helped a classmate.', originalText: 'helpd a clasmate' });
            const [first, again] = await Promise.all([
                saveNote({ req: as('homeroom'), payload }), saveNote({ req: as('homeroom'), payload })
            ]);
            assert.equal(first.id, again.id);
            const saved = await PlpEvidence.findById(first.id).lean();
            assert.equal(saved.originalNote, 'helpd a clasmate');
            assert.equal(saved.visibility, 'family');
            const record = await PlpStudentRecord.findById(saved.plpRecord).lean();
            assert.equal(record.evidenceCount, 1);
            assert.equal(record.scores.coreTrait, 1);
        });

        await t.test('a problem is one linked event in both places, with no points, for staff only', async () => {
            const before = await PlpStudentRecord.findOne({ student: ids.sami }).lean();
            const payload = note({ kind: 'problem', text: 'Left the seat often.', traitId: String(ids.kind), visibility: 'family', problem: problem() });
            const first = await saveNote({ req: as('homeroom'), payload });
            const again = await saveNote({ req: as('homeroom'), payload });
            assert.equal(first.id, again.id);
            assert.equal(await StudentBehavior.countDocuments({ student: ids.sami }), 1);
            const entry = await StudentBehavior.findOne({ student: ids.sami }).lean();
            assert.equal(entry.location, 'classroom');
            assert.equal(entry.placeName.en, 'Classroom');
            const saved = await PlpEvidence.findById(first.id).lean();
            assert.equal(saved.type, 'incident');
            assert.equal(saved.visibility, 'staff');
            assert.equal(String(saved.behaviorEntry), String(entry._id));
            const after = await PlpStudentRecord.findById(before._id).lean();
            assert.deepEqual(after.scores, before.scores);
            assert.equal(after.evidenceCount, before.evidenceCount + 1);
            assert.equal(await PlpEvidence.countDocuments({ $and: [{ student: ids.sami, type: 'incident' }, familyNoteFilter()] }), 0);
            const listed = (await listNotes({ req: as('homeroom'), classId: z })).filter((row) => row.kind === 'problem');
            assert.equal(listed.length, 1);
            assert.equal(listed[0].problem.place.key, 'classroom');
        });

        await t.test('a problem whose PLP side is missing is finished by a retry', async () => {
            const payload = note({ studentId: String(ids.hala), kind: 'problem', text: 'Took a pencil.', problem: problem() });
            const first = await saveNote({ req: as('homeroom'), payload });
            await PlpEvidence.deleteOne({ _id: first.id });
            const second = await saveNote({ req: as('homeroom'), payload });
            assert.equal(second.entryId, first.entryId);
            assert.equal(await PlpEvidence.countDocuments({ behaviorEntry: first.entryId }), 1);
        });

        await t.test('places come from the school\'s list and old notes keep the old name', async () => {
            await assert.rejects(saveNote({ req: as('homeroom'), payload: note({ kind: 'problem', problem: problem({ location: 'the_moon' }) }) }), refused(400));
            const places = await listPlaces(ids.school);
            const next = await savePlaces({
                schoolId: ids.school, actorId: people.admin._id,
                places: [...places.map((row) => (row.key === 'classroom' ? { ...row, en: 'Our classroom' } : row)), { en: 'Prayer room', ar: 'المصلى' }]
            });
            const added = next.find((row) => row.en === 'Prayer room');
            const saved = await saveNote({ req: as('homeroom'), payload: note({ kind: 'problem', problem: problem({ location: added.key }) }) });
            assert.equal((await StudentBehavior.findById(saved.entryId).lean()).placeName.ar, 'المصلى');
            assert.equal((await StudentBehavior.findOne({ location: 'classroom', student: ids.sami }).lean()).placeName.en, 'Classroom');
        });

        await t.test('a subject teacher logs problems, and reads only their own PLP notes', async () => {
            await saveNote({ req: as('english'), payload: note({ kind: 'problem', text: 'Talked over others.', problem: problem() }) });
            await assert.rejects(saveNote({ req: as('english'), payload: note() }), (error) => [400, 403, 409].includes(error.statusCode));
            const seen = await listNotes({ req: as('english'), classId: z });
            assert.equal(seen.filter((row) => row.kind === 'positive').length, 0);
            await assert.rejects(saveNote({ req: as('english'), payload: note({ classId: String(ids.r), studentId: String(ids.ruba) }) }), refused(403));
            await assert.rejects(saveNote({ req: as('homeroom'), payload: note({ studentId: String(ids.ruba) }) }), refused(400));
        });

        await t.test('a suggested trait counts only after its teacher agrees', async () => {
            const { id: noteId } = await saveNote({ req: as('homeroom'), payload: note({ studentId: String(ids.hala), text: 'Tried a hard task.' }) });
            await PlpEvidence.updateOne({ _id: noteId }, { reviewStatus: 'needs_review' });
            await assert.rejects(confirmNote({ req: as('english'), noteId, traitId: String(ids.brave) }), refused(404));
            await confirmNote({ req: as('homeroom'), noteId, traitId: String(ids.brave) });
            const saved = await PlpEvidence.findById(noteId).lean();
            assert.equal(String(saved.traitId), String(ids.brave));
            assert.equal(saved.reviewStatus, 'confirmed');
            await assert.rejects(confirmNote({ req: as('homeroom'), noteId, traitId: String(ids.kind) }), refused(404));
            await PlpEvidence.deleteOne({ _id: noteId });
        });

        await t.test('reading a draft finds the students, saves nothing and stays inside the class', async () => {
            const before = await PlpEvidence.countDocuments();
            let sent;
            const ai = { classifyObservation: async (text, traits, period, identity) => { sent = identity; return { structuredNote: 'Sami helped.', evidenceType: 'incident', traitId: ids.kind, confidence: 0.8, rationale: 'x' }; } };
            const draft = await readDraft({ req: as('english'), classId: z, text: 'Sami helpd', ai });
            assert.deepEqual([draft.text, draft.kind, draft.studentIds], ['Sami helped.', 'problem', [String(ids.sami)]]);
            assert.equal(sent.name, 'Sami Test');
            assert.equal(await PlpEvidence.countDocuments(), before);
            await assert.rejects(readDraft({ req: as('english'), classId: String(ids.r), text: 'x', ai }), refused(403));
        });

        await t.test('goals reach each student once, and a subject teacher gives only their own', async () => {
            const goal = {
                classId: z, studentIds: [String(ids.sami), String(ids.hala)], kind: 'academic', title: 'Find the main idea',
                subjectId: String(ids.english), tasks: [{ title: 'Read one text', dueDate: new Date(Date.now() - 86400000).toISOString() }], requestKey: key()
            };
            assert.equal((await giveGoal({ req: as('english'), payload: goal })).given.length, 2);
            await giveGoal({ req: as('english'), payload: goal });
            assert.equal(await PlpGoal.countDocuments({ title: goal.title }), 2);
            assert.equal(await PlpTask.countDocuments({ title: 'Read one text' }), 2);
            await assert.rejects(giveGoal({ req: as('english'), payload: { ...goal, requestKey: key(), subjectId: String(ids.math) } }), refused(400));
            await assert.rejects(giveGoal({ req: as('english'), payload: { ...goal, requestKey: key(), kind: 'character', subjectId: null } }), refused(403));
            const character = { classId: z, studentIds: [String(ids.sami)], kind: 'character', title: 'Help one classmate', traitId: String(ids.kind), tasks: [], requestKey: key() };
            await giveGoal({ req: as('homeroom'), payload: character });
            const page = await getStudentPage({ req: as('english'), studentId: String(ids.sami) });
            assert.deepEqual(page.goals.map((row) => row.kind), ['academic']);
            assert.equal((await getStudentPage({ req: as('homeroom'), studentId: String(ids.sami) })).goals.length, 2);
        });

        await t.test('suggested goals leave out students who already have one', async () => {
            const [skill, other] = [String(id()), String(id())];
            await PlpGoal.updateOne({ title: 'Find the main idea', plpRecord: (await PlpStudentRecord.findOne({ student: ids.hala }))._id }, { linkedStandardIds: [skill] });
            const cell = (studentId, standardId, level, percent) => ({ studentId: String(studentId), standardId, level, latest: { percent }, evidenceCount: 2 });
            const results = { getClassResults: async () => ({
                standards: [{ id: skill, code: 'RI.5.2', name: 'RI.5.2 Main idea' }, { id: other, code: 'L.5.2', name: 'Commas' }],
                students: [{ id: String(ids.sami), name: 'Sami Test' }, { id: String(ids.hala), name: 'Hala Test' }],
                cells: [cell(ids.sami, skill, 'not_yet', 20), cell(ids.hala, skill, 'not_yet', 10), cell(ids.sami, other, 'met', 90), cell(ids.hala, other, 'not_yet', 60)],
                policy: { developingPercent: 50 }
            }) };
            const { skills } = await getSuggestedGoals({ req: as('english'), classId: z, subjectId: String(ids.english), results });
            assert.deepEqual(skills.map((row) => [row.name, row.students.map((s) => [s.name, s.status]), row.withGoal]), [
                ['Main idea', [['Sami Test', 'not_yet']], ['Hala Test']], ['Commas', [['Hala Test', 'almost']], []]
            ]);
            await assert.rejects(getSuggestedGoals({ req: as('english'), classId: z, subjectId: String(ids.math), results }), refused(403));
        });

        await t.test('follow up lists late tasks, waiting problems and repeated problems', async () => {
            const page = await getFollowUp({ req: as('homeroom') });
            assert.equal(page.work.filter((row) => row.step === 'late').length, 2);
            assert.equal(page.problems.length, 4);
            assert.equal(page.patterns[0].count, 3);
            assert.equal(page.patterns[0].student.name, 'Sami Test');
            const table = await getClassTable({ req: as('homeroom'), classId: z });
            assert.equal(table.students.find((row) => row.name === 'Sami Test').next.key, 'problem');
        });

        await t.test('awards count a trait in any month, never problems, and only in the teacher\'s classes', async () => {
            const record = await PlpStudentRecord.findOne({ student: ids.sami }).lean();
            const old = (extra) => ({ school: ids.school, plpRecord: record._id, student: ids.sami, teacher: people.homeroom._id, class: ids.z, traitId: ids.brave, note: 'x', type: 'observation', reviewStatus: 'confirmed', createdAt: new Date('2026-10-10T08:00:00Z'), ...extra });
            await PlpEvidence.collection.insertMany([old(), old({ type: 'incident' }), old({ reviewStatus: 'needs_review' })]);
            const list = (user, extra = {}) => listAwards({ req: as(user), traitId: String(ids.brave), ...extra });
            assert.deepEqual((await list('homeroom')).students.map((row) => [row.name, row.noteCount]), [['Sami Test', 1]]);
            assert.equal((await list('homeroom', { range: 'month' })).students.length, new Date().getMonth() === 9 ? 1 : 0);
            assert.equal((await list('english')).students.length, 0);

            const decision = { classId: z, studentId: String(ids.sami), traitId: String(ids.brave), decision: 'selected', requestKey: key() };
            const first = await decideAward({ req: as('homeroom'), payload: decision });
            assert.equal((await decideAward({ req: as('homeroom'), payload: decision })).id, first.id);
            await decideAward({ req: as('homeroom'), payload: { ...decision, traitId: String(ids.kind), requestKey: key() } });
            await decideAward({ req: as('homeroom'), payload: { ...decision, requestKey: key() } });
            assert.equal(await PlpAward.countDocuments({ student: ids.sami }), 3);
            await assert.rejects(decideAward({ req: as('homeroom'), payload: { ...decision, decision: 'not_selected', requestKey: key() } }), refused(400));
            await assert.rejects(decideAward({ req: as('english'), payload: { ...decision, requestKey: key() } }), refused(403));
        });
    } finally {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
