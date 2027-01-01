// One small school for the Student growth tests: two homeroom classes, a
// subject teacher, two supervisors, an admin, and a second school.
import BehaviorSettings from '../../models/BehaviorSettings.js';
import Class from '../../models/Class.js';
import GradebookConfig from '../../models/GradebookConfig.js';
import Notification from '../../models/Notification.js';
import PlpAuditLog from '../../models/PlpAuditLog.js';
import PlpAward from '../../models/PlpAward.js';
import PlpCycle from '../../models/PlpCycle.js';
import PlpEvidence from '../../models/PlpEvidence.js';
import PlpGoal from '../../models/PlpGoal.js';
import PlpInteraction from '../../models/PlpInteraction.js';
import PlpStudentRecord from '../../models/PlpStudentRecord.js';
import PlpSupervisorAssignment from '../../models/PlpSupervisorAssignment.js';
import PlpTask from '../../models/PlpTask.js';
import PlpTraitConfig from '../../models/PlpTraitConfig.js';
import PracticeSession from '../../models/PracticeSession.js';
import ReadingAssignment from '../../models/ReadingAssignment.js';
import ReadingCompletion from '../../models/ReadingCompletion.js';
import ReadingFluencyProgress from '../../models/ReadingFluencyProgress.js';
import ReadingProgressState from '../../models/ReadingProgressState.js';
import SimplifiedText from '../../models/SimplifiedText.js';
import SpellingSession from '../../models/SpellingSession.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import WritingAssignment from '../../models/WritingAssignment.js';
import WritingProject from '../../models/WritingProject.js';
import School from '../../models/School.js';
import Standard from '../../models/Standard.js';
import Student from '../../models/Student.js';
import StudentBehavior from '../../models/StudentBehavior.js';
import Subject from '../../models/Subject.js';
import Teacher from '../../models/Teacher.js';
import TeacherPeriodAssignment from '../../models/TeacherPeriodAssignment.js';
import User from '../../models/User.js';
import { createMemoryDb, id } from './memoryDb.js';

export const YEAR = '2026-2027';
export const refused = (statusCode) => (error) => error.statusCode === statusCode;

export const createGrowthSchool = () => {
    const db = createMemoryDb([
        Notification, BehaviorSettings, Class, GradebookConfig, PlpAuditLog, PlpAward, PlpCycle, PlpEvidence, PlpGoal, PlpInteraction, PlpStudentRecord,
        PlpSupervisorAssignment, PlpTask, PlpTraitConfig, School, Standard, Student, StudentBehavior, Subject, Teacher,
        TeacherPeriodAssignment, User,
        PracticeSession, ReadingAssignment, ReadingCompletion, ReadingFluencyProgress, ReadingProgressState, SimplifiedText, SpellingSession,
        StandardAssignment, StandardsGradebookEntry, WritingAssignment, WritingProject
    ], { populate: true });
    // The audit service keeps its own hold on the model, from before the stand-in.
    const { insertOne } = PlpAuditLog.collection;
    PlpAuditLog.collection.insertOne = async (row) => ({ acknowledged: true, insertedId: row._id });
    const restore = db.restore;
    db.restore = () => { PlpAuditLog.collection.insertOne = insertOne; restore(); };
    const names = [
        'school', 'other', 'homeroom', 'english', 'math', 'z', 'q', 'foreign', 'sami', 'hala', 'ruba', 'stranger',
        'kind', 'brave', 'skill', 'round1', 'round2', 'record1', 'record2', 'rubaRecord', 'strangerRecord'
    ];
    const ids = Object.fromEntries(names.map((name) => [name, id()]));
    const person = (role, firstName, school = ids.school) => ({ _id: id(), role, school, firstName, lastName: 'Test', email: `${firstName}@example.test`.toLowerCase() });
    const people = {
        teacher: person('teacher', 'Huda'),
        english: person('teacher', 'Omar'),
        otherTeacher: person('teacher', 'Lina'),
        supervisor: person('department_principal', 'Salma'),
        otherSupervisor: person('department_principal', 'Tariq'),
        admin: person('admin', 'Amal'),
        foreign: person('admin', 'Faraj', ids.other),
        student: person('student', 'Sami')
    };
    const profiles = Object.fromEntries(['teacher', 'english', 'otherTeacher'].map((name) => [name, id()]));
    const as = (name, query = {}) => ({
        user: people[name],
        schoolId: people[name].school,
        school: { _id: people[name].school, currentAcademicYear: YEAR, academicYear: YEAR },
        query,
        body: {}
    });
    const school = ids.school;
    db.seedRaw(School, { _id: school, name: 'AMLY <School>' }, { _id: ids.other, name: 'Other school' });
    db.seedRaw(User, ...Object.values(people));
    db.seedRaw(Teacher, ...Object.keys(profiles).map((name) => ({ _id: profiles[name], school, user: people[name]._id, isActive: true, assignedClasses: [] })));
    db.seedRaw(Subject,
        { _id: ids.homeroom, school, name: 'Homeroom', code: 'HR', isActive: true },
        { _id: ids.english, school, name: 'English', code: 'ENG', isActive: true },
        { _id: ids.math, school, name: 'Math', code: 'MATH', isActive: true });
    const classroom = (_id, name, schoolId, subjects) => ({ _id, school: schoolId, name, grade: 'Grade 5', section: name, academicYear: YEAR, isActive: true, subjects });
    db.seedRaw(Class,
        classroom(ids.z, '5-Z', school, [
            { subject: ids.homeroom, teacher: profiles.teacher }, { subject: ids.english, teacher: profiles.english }, { subject: ids.math, teacher: profiles.teacher }
        ]),
        classroom(ids.q, '5-Q', school, [{ subject: ids.homeroom, teacher: profiles.otherTeacher }]),
        classroom(ids.foreign, 'F', ids.other, []));
    const student = (_id, firstName, currentClass, schoolId = school) => ({ _id, school: schoolId, firstName, lastName: 'Ali', currentClass, status: 'active', studentId: `S-${firstName}` });
    db.seedRaw(Student,
        { ...student(ids.sami, 'Sami', ids.z), user: people.student._id }, student(ids.hala, 'Hala', ids.z),
        student(ids.ruba, 'Ruba', ids.q), student(ids.stranger, 'Stranger', ids.foreign, ids.other));
    db.seedRaw(PlpSupervisorAssignment,
        { _id: id(), school, supervisor: people.supervisor._id, teacher: people.teacher._id, active: true },
        { _id: id(), school, supervisor: people.otherSupervisor._id, teacher: people.otherTeacher._id, active: true });
    db.seedRaw(PlpTraitConfig,
        { _id: ids.kind, school, name: 'Kindness', code: 'KIND', themeCode: 'confidence', isActive: true, displayOrder: 1 },
        { _id: ids.brave, school, name: 'Courage', code: 'BRAVE', themeCode: 'hope', isActive: true, displayOrder: 2 });
    db.seedRaw(Standard, { _id: ids.skill, school, subject: ids.english, code: 'RL.5.2', name: 'RL.5.2 Find the main idea' });
    db.seedRaw(PlpCycle,
        { _id: ids.round1, school, academicYear: YEAR, title: 'Round 1', cycleCode: 'R1', status: 'published' },
        { _id: ids.round2, school, academicYear: YEAR, title: 'Round 2', cycleCode: 'R2', status: 'published' });
    const record = (_id, studentId, classId, teacher, extra = {}) => ({
        _id, school, academicYear: YEAR, month: 10, theme: 'hope', teacher, class: classId, student: studentId, cycle: ids.round1,
        status: 'in_progress', level: 'developing', awardDecision: 'none', createdAt: new Date('2026-10-01'), ...extra
    });
    db.seedRaw(PlpStudentRecord,
        record(ids.record1, ids.sami, ids.z, people.teacher._id),
        record(ids.record2, ids.sami, ids.z, people.teacher._id, { cycle: ids.round2, month: 2, createdAt: new Date('2027-02-01') }),
        record(ids.rubaRecord, ids.ruba, ids.q, people.otherTeacher._id),
        record(ids.strangerRecord, ids.stranger, ids.foreign, people.foreign._id, { school: ids.other, cycle: null }));
    db.seedRaw(GradebookConfig, {
        _id: id(), school, academicYear: YEAR, isActive: true,
        semesters: [
            { number: 1, label: 'Semester 1', startDate: new Date('2026-09-01'), endDate: new Date('2026-12-10') },
            { number: 2, label: 'Semester 2', startDate: new Date('2027-01-03'), endDate: new Date('2027-06-10') }
        ]
    });
    const goal = (extra = {}) => {
        const row = {
            _id: id(), school, plpRecord: ids.record1, goalType: 'character', title: 'Help one person each day', status: 'active',
            linkedTraitCodes: ['KIND'], linkedStandardIds: [], milestones: [], linkedPractice: [], createdAt: new Date('2026-10-05'), updatedAt: new Date('2026-10-05'), ...extra
        };
        db.seedRaw(PlpGoal, row);
        return row;
    };
    const task = (goalRow, extra = {}) => {
        const row = {
            _id: id(), school, plpGoal: goalRow._id, plpRecord: goalRow.plpRecord, student: ids.sami, assignedByTeacher: people.teacher._id,
            title: 'Share a book', status: 'assigned', createdAt: new Date('2026-10-06'), updatedAt: new Date('2026-10-06'), ...extra
        };
        db.seedRaw(PlpTask, row);
        return row;
    };
    const note = (extra = {}) => {
        const row = {
            _id: id(), school, plpRecord: ids.record1, student: ids.sami, teacher: people.teacher._id, class: ids.z, traitId: ids.kind,
            type: 'positive_example', visibility: 'family', reviewStatus: 'confirmed', note: 'Sami helped a friend.', createdAt: new Date('2026-10-10'), ...extra
        };
        db.seedRaw(PlpEvidence, row);
        return row;
    };
    return { db, ids, people, as, goal, task, note };
};
