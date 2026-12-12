/**
 * D1/D2/D6/D3: unit narratives that speak the evidence engine's own numbers.
 * The class summary and student summaries are assembled from the exact
 * standardSummaries/cells that the Academic Excellence screen renders; support
 * wording comes from buildCycleOutcomes, so "no new answers" is never written
 * as progress. AI polish is opt-in, number-locked, and stores nothing until
 * the teacher accepts. The parent sheet is a print-only view of those same
 * sentences and never receives staff notes.
 */

import { assertCondition } from '../curriculum/curriculumErrors.js';
import { assertClassSubjectStaffAccess } from './unitLookup.js';
import { resolveTeacherProfile, isTeacherAuthorizedForClassSubject } from '../../helpers/teacherScoping.js';
import { unitResultsService } from './unitResultsService.js';
import { buildCycleOutcomes, SUPPORT_OUTCOMES } from './decisions/supportOutcome.js';
import { buildClassSummary } from './narrative/classSummary.js';
import { buildStudentSummary } from './narrative/studentSummary.js';
import {
    lockSentences,
    tokenFingerprint,
    buildPolishPrompt,
    applyPolished
} from './narrative/aiPolish.js';
import { supportHelpLine } from './narrative/supportHelp.js';
import { buildParentSheetHtml } from './narrative/parentSheet.js';
import { connectAi } from '../../utils/connectAi.js';
import ReteachCycle from '../../models/ReteachCycle.js';
import UnitNarrative from '../../models/UnitNarrative.js';

const toId = (value) => (value ? String(value) : '');
const toText = (value) => String(value ?? '').trim();

const staffName = (user = {}) => {
    const full = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
    return full || toText(user?.name) || toText(user?.email);
};

const teacherNameFor = (user) => staffName(user) || 'Teacher';

const createNarrativeStore = ({ model = UnitNarrative } = {}) => ({
    async loadForUnit({ schoolId, classId, subjectId, academicYear, unitKey, lang = 'en' }) {
        const docs = await model.find({
            school: schoolId,
            class: classId,
            subject: subjectId,
            academicYear,
            unitKey
        }).lean();
        return {
            classDoc: docs.find((doc) => !doc.student && (!doc.lang || doc.lang === lang)) || null,
            studentDocs: docs.filter((doc) => doc.student)
        };
    },
    async saveClassWording({
        schoolId, classId, subjectId, academicYear, unitKey, lang, text, numbers, approvedBy, approvedAt
    }) {
        return model.findOneAndUpdate(
            {
                school: schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                unitKey,
                student: null,
                lang
            },
            { $set: { text, numbers, approvedBy, approvedAt } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        ).lean();
    },
    async saveStudentNextStep({
        schoolId, classId, subjectId, academicYear, unitKey, studentId, nextStep, phraseKey, lang
    }) {
        return model.findOneAndUpdate(
            {
                school: schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                unitKey,
                student: studentId
            },
            { $set: { nextStep, phraseKey, lang } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        ).lean();
    }
});

const defaultCyclesLoader = ({ req, classId, subjectId, academicYear, unitKey }) => ReteachCycle.find({
    school: req.schoolId,
    class: classId,
    subject: subjectId,
    academicYear,
    unitKey
}).sort({ createdAt: 1 }).lean();

/**
 * One pass over the unit's support cycles. Each student's latest outcome wins
 * for the class tally, so the four counts add up to the number supported;
 * every cycle still gets its own honest help line for the student summary.
 */
export const buildCycleViews = ({ cycles = [], results = {}, lang = 'en' } = {}) => {
    const cells = Array.isArray(results.cells) ? results.cells : [];
    const evidenceRows = Array.isArray(results.evidence?.rows) ? results.evidence.rows : [];
    const codeById = new Map(
        (Array.isArray(results.standards) ? results.standards : []).map((standard) => [toId(standard.id), standard.code])
    );

    const linesByStudent = new Map();
    const latestOutcome = new Map();
    let rounds = 0;

    for (const cycle of Array.isArray(cycles) ? cycles : []) {
        const studentIds = (Array.isArray(cycle.students) ? cycle.students : []).map(toId).filter(Boolean);
        // A move-on decision has no supported students; it is not a support round.
        if (studentIds.length === 0) continue;
        rounds += 1;

        const outcomes = buildCycleOutcomes({ cycle, cells, evidenceRows });
        const code = codeById.get(toId(cycle.standard)) || '';
        for (const entry of outcomes.students) {
            const line = {
                standardId: toId(cycle.standard),
                code,
                text: supportHelpLine({ lang, decision: cycle.decision, code, outcome: entry.outcome })
            };
            if (!linesByStudent.has(entry.studentId)) linesByStudent.set(entry.studentId, []);
            linesByStudent.get(entry.studentId).push(line);
            latestOutcome.set(entry.studentId, entry.outcome);
        }
    }

    let metAfter = 0;
    let still = 0;
    let noNew = 0;
    for (const outcome of latestOutcome.values()) {
        if (outcome === SUPPORT_OUTCOMES.MET_AFTER_SUPPORT) metAfter += 1;
        else if (outcome === SUPPORT_OUTCOMES.STILL_NOT_YET) still += 1;
        else noNew += 1;
    }

    return {
        support: { rounds, supported: latestOutcome.size, metAfter, still, noNew },
        linesByStudent
    };
};

export const createNarrativeService = ({
    resultsLoader = (payload) => unitResultsService.getUnitResults({ ...payload, includeEvidenceRows: true }),
    cyclesLoader = defaultCyclesLoader,
    narrativeStore = createNarrativeStore(),
    assertAccess = assertClassSubjectStaffAccess,
    resolveTeacher = resolveTeacherProfile,
    canTeach = isTeacherAuthorizedForClassSubject,
    ai = (prompt) => connectAi(prompt),
    now = () => new Date()
} = {}) => {
    const authorize = (scope) => assertAccess({ ...scope, resolveTeacher, canTeach });

    const assemble = async ({ req, classId, subjectId, academicYear, unitKey, lang = 'en' }) => {
        const table = lang === 'ar' ? 'ar' : 'en';
        const [results, cycles] = await Promise.all([
            resultsLoader({ req, classId, subjectId, academicYear, unitKey }),
            cyclesLoader({ req, classId, subjectId, academicYear, unitKey })
        ]);

        const { support, linesByStudent } = buildCycleViews({ cycles, results, lang: table });
        const standards = Array.isArray(results.standards) ? results.standards : [];
        const classSummary = buildClassSummary({
            lang: table,
            unitTitle: results.unit?.title || '',
            students: results.students,
            standards,
            standardSummaries: results.standardSummaries,
            support
        });

        const locked = lockSentences({
            texts: classSummary.sentences.map((sentence) => sentence.text),
            codes: standards.map((standard) => standard.code)
        });
        const numbers = tokenFingerprint(locked.tokens);

        const { classDoc, studentDocs } = await narrativeStore.loadForUnit({
            schoolId: req.schoolId,
            classId,
            subjectId,
            academicYear,
            unitKey,
            lang: table
        });

        const approved = classDoc && (!classDoc.lang || classDoc.lang === table)
            ? {
                text: String(classDoc.text || ''),
                approvedAt: classDoc.approvedAt || classDoc.updatedAt || null,
                stale: String(classDoc.numbers || '') !== numbers
            }
            : null;

        const students = (Array.isArray(results.students) ? results.students : []).map((student) => {
            const studentId = toId(student.id);
            const saved = studentDocs.find((doc) => toId(doc.student) === studentId) || null;
            const summary = buildStudentSummary({
                lang: table,
                studentId,
                standards,
                cells: results.cells,
                helpLines: linesByStudent.get(studentId) || [],
                saved: saved
                    ? { nextStep: saved.nextStep, phraseKey: saved.phraseKey }
                    : null
            });
            return { ...summary, name: student.name };
        });

        return {
            table,
            results,
            cycles,
            locked,
            classSummary: {
                ...classSummary,
                numbers,
                template: locked.template,
                approved,
                staleApproved: Boolean(approved?.stale)
            },
            students
        };
    };

    const getNarrative = async (scope) => {
        await authorize(scope);
        const assembled = await assemble(scope);
        return {
            unit: assembled.results.unit,
            lang: assembled.table,
            classSummary: assembled.classSummary,
            students: assembled.students
        };
    };

    const assertPolishOn = (req) => assertCondition(
        req?.user?.uiPreferences?.academicExcellenceNarrativePolish === true,
        403,
        'Turn on AI polish in your preferences before using it.',
        { code: 'NARRATIVE_AI_OFF' }
    );

    const polishClass = async (scope) => {
        await authorize(scope);
        assertPolishOn(scope.req);

        const assembled = await assemble(scope);
        const prompt = buildPolishPrompt({ lang: assembled.table, template: assembled.locked.template });
        const raw = await ai(prompt);
        const reply = (typeof raw === 'string' ? raw : String(raw?.text || '')).trim();

        // An empty reply keeps the app's own sentences; nothing is invented.
        if (!reply) {
            return {
                template: assembled.locked.template,
                appTemplate: assembled.locked.template,
                text: assembled.classSummary.text,
                numbers: assembled.classSummary.numbers,
                polished: false
            };
        }

        const applied = applyPolished({ tokens: assembled.locked.tokens, polished: reply });
        return {
            template: reply,
            appTemplate: assembled.locked.template,
            text: applied.text,
            numbers: assembled.classSummary.numbers,
            polished: true
        };
    };

    const acceptClassWording = async ({ template, ...scope }) => {
        await authorize(scope);
        const assembled = await assemble(scope);
        const applied = applyPolished({ tokens: assembled.locked.tokens, polished: String(template || '') });
        const numbers = tokenFingerprint(assembled.locked.tokens);

        await narrativeStore.saveClassWording({
            schoolId: scope.req.schoolId,
            classId: scope.classId,
            subjectId: scope.subjectId,
            academicYear: scope.academicYear,
            unitKey: scope.unitKey,
            lang: assembled.table,
            text: applied.text,
            numbers,
            approvedBy: scope.req.user?._id || null,
            approvedAt: now()
        });

        return { text: applied.text, numbers, lang: assembled.table };
    };

    const saveStudentSummary = async ({ studentId, nextStep, phraseKey = '', ...scope }) => {
        await authorize(scope);
        const assembled = await assemble(scope);
        const student = assembled.students.find((entry) => entry.studentId === toId(studentId));
        assertCondition(student, 404, 'The student is not in this class', { code: 'STUDENT_NOT_IN_CLASS' });

        const text = toText(nextStep);
        assertCondition(text.length <= 500, 400, 'The next step is too long', {
            code: 'NARRATIVE_NEXT_STEP_TOO_LONG'
        });

        await narrativeStore.saveStudentNextStep({
            schoolId: scope.req.schoolId,
            classId: scope.classId,
            subjectId: scope.subjectId,
            academicYear: scope.academicYear,
            unitKey: scope.unitKey,
            studentId: student.studentId,
            nextStep: text,
            phraseKey: toText(phraseKey),
            lang: assembled.table
        });

        return {
            studentId: student.studentId,
            nextStep: text
                ? { text, source: 'teacher', phraseKey: toText(phraseKey) }
                : { text: student.nextStepOptions[0]?.text || '', source: 'phrase', phraseKey: student.nextStepOptions[0]?.key || '' }
        };
    };

    const getParentSheet = async ({ studentId, ...scope }) => {
        await authorize(scope);
        const assembled = await assemble(scope);
        const student = assembled.students.find((entry) => entry.studentId === toId(studentId));
        assertCondition(student, 404, 'The student is not in this class', { code: 'STUDENT_NOT_IN_CLASS' });

        const { results } = assembled;
        const cells = Array.isArray(results.cells)
            ? results.cells.filter((cell) => toId(cell.studentId) === student.studentId)
            : [];
        const cellByStandard = new Map(cells.map((cell) => [toId(cell.standardId), cell]));
        const standards = (Array.isArray(results.standards) ? results.standards : []).map((standard) => ({
            code: standard.code,
            name: standard.name,
            level: cellByStandard.get(toId(standard.id))?.level || 'no_evidence'
        }));

        const recentAnswers = (Array.isArray(results.evidence?.rows) ? results.evidence.rows : [])
            .filter((row) => toId(row.studentId) === student.studentId)
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .slice(0, 4)
            .map((row) => ({
                date: row.date,
                title: row.sourceTitle || row.sourceType || '',
                percent: row.percent
            }));

        const html = buildParentSheetHtml({
            lang: assembled.table,
            school: scope.req.school || {},
            teacherName: teacherNameFor(scope.req.user),
            unitTitle: results.unit?.title || '',
            student: { id: student.studentId, name: student.name },
            standards,
            summary: student,
            recentAnswers,
            generatedAt: now()
        });

        return {
            html,
            studentId: student.studentId,
            studentName: student.name,
            lang: assembled.table,
            unit: results.unit
        };
    };

    return { getNarrative, polishClass, acceptClassWording, saveStudentSummary, getParentSheet };
};

export const narrativeService = createNarrativeService();

export default narrativeService;
