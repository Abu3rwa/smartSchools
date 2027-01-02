// A made-up school for SkillPath tests: one Grade 5 class with a teacher, two
// subjects and a few standards. No real names, codes or questions.
import Class from '../../models/Class.js';
import AssessmentStandardMap from '../../models/AssessmentStandardMap.js';
import AssessmentStandardScore from '../../models/AssessmentStandardScore.js';
import Assignment from '../../models/Assignment.js';
import CurriculumUnitAssessment from '../../models/CurriculumUnitAssessment.js';
import GoogleFormGrading from '../../models/GoogleFormGrading.js';
import GoogleFormQuestionStandard from '../../models/GoogleFormQuestionStandard.js';
import GoogleFormSubmission from '../../models/GoogleFormSubmission.js';
import Grade from '../../models/Grade.js';
import LiveResponse from '../../models/LiveResponse.js';
import LiveSession from '../../models/LiveSession.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import PracticeAttempt from '../../models/PracticeAttempt.js';
import PracticeSession from '../../models/PracticeSession.js';
import ReadingAssignment from '../../models/ReadingAssignment.js';
import ReadingCompletion from '../../models/ReadingCompletion.js';
import SimplifiedText from '../../models/SimplifiedText.js';
import School from '../../models/School.js';
import StandardEvidenceSetAside from '../../models/StandardEvidenceSetAside.js';
import StandardLevelOverride from '../../models/StandardLevelOverride.js';
import StandardQuestionFlag from '../../models/StandardQuestionFlag.js';
import StandardQuestionPool from '../../models/StandardQuestionPool.js';
import StandardTeacherCheck from '../../models/StandardTeacherCheck.js';
import StandardsGradebookEntry from '../../models/StandardsGradebookEntry.js';
import CurriculumMap from '../../models/CurriculumMap.js';
import GameAssignment from '../../models/GameAssignment.js';
import GameAttempt from '../../models/GameAttempt.js';
import GameClassSetting from '../../models/GameClassSetting.js';
import GamePack from '../../models/GamePack.js';
import GameProfile from '../../models/GameProfile.js';
import GameRewardEvent from '../../models/GameRewardEvent.js';
import GameSchoolSetting from '../../models/GameSchoolSetting.js';
import GameSession from '../../models/GameSession.js';
import GameSkill from '../../models/GameSkill.js';
import GameSkillProgress from '../../models/GameSkillProgress.js';
import GameStandardProgress from '../../models/GameStandardProgress.js';
import SchoolCalendarConfig from '../../models/SchoolCalendarConfig.js';
import SkillpathDraft from '../../models/SkillpathDraft.js';
import Standard from '../../models/Standard.js';
import StandardAssignment from '../../models/StandardAssignment.js';
import Student from '../../models/Student.js';
import Subject from '../../models/Subject.js';
import Teacher from '../../models/Teacher.js';
import { createMemoryDb, id } from './memoryDb.js';

// What the current status of a student is read from: today's practice follows it.
const EVIDENCE_MODELS = [
    AssessmentStandardMap, AssessmentStandardScore, Assignment, CurriculumUnitAssessment,
    GoogleFormGrading, GoogleFormQuestionStandard, GoogleFormSubmission, Grade,
    LiveResponse, LiveSession, PracticeAttempt, PracticeSession, ReadingAssignment, ReadingCompletion,
    ReteachCycle, SimplifiedText,
    School, StandardEvidenceSetAside, StandardLevelOverride, StandardQuestionFlag,
    StandardQuestionPool, StandardTeacherCheck, StandardsGradebookEntry
];

export const createSkillpathSchool = (extraModels = []) => {
    const db = createMemoryDb([...new Set([
        Class, CurriculumMap, GameAssignment, GameAttempt, GameClassSetting, GamePack, GameProfile, GameRewardEvent,
        GameSchoolSetting, GameSession, GameSkill, GameSkillProgress, GameStandardProgress, SchoolCalendarConfig, SkillpathDraft,
        Standard, StandardAssignment, Student, Subject, Teacher, ...EVIDENCE_MODELS, ...extraModels
    ])]);
    const ids = {
        school: id(), teacherUser: id(), teacher: id(), otherTeacherUser: id(), otherTeacher: id(), adminUser: id(),
        ela: id(), science: id(), five: id(), three: id(),
        nouns: id(), verbs: id(), commas: id(), plants: id(), gradeThree: id()
    };
    const students = [1, 2, 3].map((number) => ({ _id: id(), user: id(), number }));
    const reset = () => {
        db.clear();
        const school = ids.school;
        db.seedRaw(Subject,
            { _id: ids.ela, school, name: 'English', nameAr: 'الإنجليزية', code: 'ENG' },
            { _id: ids.science, school, name: 'Science', nameAr: 'العلوم', code: 'SCI' });
        db.seedRaw(Class,
            {
                _id: ids.five, school, name: '5-Z', grade: 5, academicYear: '2026-2027', isActive: true, classTeacher: null,
                subjects: [{ subject: ids.ela, teacher: ids.teacher }, { subject: ids.science, teacher: ids.otherTeacher }]
            },
            { _id: ids.three, school, name: '3-Z', grade: 3, academicYear: '2026-2027', isActive: true, subjects: [{ subject: ids.ela, teacher: ids.otherTeacher }] });
        db.seedRaw(Teacher,
            { _id: ids.teacher, school, user: ids.teacherUser, assignedClasses: [] },
            { _id: ids.otherTeacher, school, user: ids.otherTeacherUser, assignedClasses: [] });
        const standard = (_id, code, name, subject, gradeLevel, description) => ({ _id, school, code, name, description, subject, gradeLevel, isActive: true });
        db.seedRaw(Standard,
            standard(ids.nouns, 'DEMO.5.N.1', 'Nouns', ids.ela, 5, 'Find and use nouns, words that name a person, place or thing.'),
            standard(ids.verbs, 'DEMO.5.V.1', 'Past tense verbs', ids.ela, 5, 'Use regular and irregular past tense verbs.'),
            standard(ids.commas, 'DEMO.5.C.1', 'Commas in a list', ids.ela, 5, 'Use commas to separate items in a list.'),
            standard(ids.plants, 'DEMO.5.P.1', 'Plants', ids.science, 5, 'How plants make food.'),
            standard(ids.gradeThree, 'DEMO.3.N.1', 'Grade three nouns', ids.ela, 3, 'Nouns for younger students.'));
        db.seedRaw(Student, ...students.map((student) => ({
            _id: student._id, user: student.user, school, firstName: 'Student', lastName: String(student.number), status: 'active', currentClass: ids.five, enrolledClasses: [ids.five]
        })));
    };
    const as = (user, role) => (extra = {}) => ({ user: { _id: user, role }, schoolId: ids.school, school: {}, ...extra });
    return {
        db, ids, students, reset,
        teacher: as(ids.teacherUser, 'teacher'),
        otherTeacher: as(ids.otherTeacherUser, 'teacher'),
        admin: as(ids.adminUser, 'admin'),
        student: (index = 0) => as(students[index].user, 'student')
    };
};
