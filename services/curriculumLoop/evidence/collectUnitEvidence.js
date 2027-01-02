import { getUnitStandards } from '../unitLookup.js';
import { listClassStudents } from '../../classworkSelfCheckService.js';
import { resolveAcademicYearDateRange } from '../../../utils/academicYear.js';
import { getEffectiveEvidenceSettings } from '../../academicExcellenceSettingsService.js';
import CurriculumUnitAssessment from '../../../models/CurriculumUnitAssessment.js';
import { resolveEvidencePurpose } from './evidenceRow.js';
import { standardsTestEvidenceSource } from './standardsTestEvidenceSource.js';
import { standardsPracticeEvidenceSource } from './standardsPracticeEvidenceSource.js';
import { gradebookEvidenceSource } from './gradebookEvidenceSource.js';
import { googleFormEvidenceSource } from './googleFormEvidenceSource.js';
import { inAppQuizEvidenceSource } from './inAppQuizEvidenceSource.js';
import { liveLessonEvidenceSource } from './liveLessonEvidenceSource.js';
import { readingLessonEvidenceSource } from './readingLessonEvidenceSource.js';
import { teacherCheckEvidenceSource } from './teacherCheckEvidenceSource.js';
import { shareStandardAssignments } from './standardAssignmentsLoader.js';
import { setAsideKeyOf } from '../setAsideKey.js';
import { countsForReport } from '../decisions/standardLevelPolicy.js';
import { readingMarks } from '../quizMarks.js';
import { applyQuestionFlagsToRow } from './questionFlags.js';
import StandardEvidenceSetAside from '../../../models/StandardEvidenceSetAside.js';
import StandardQuestionFlag from '../../../models/StandardQuestionFlag.js';
import StandardAssignment from '../../../models/StandardAssignment.js';
import Standard from '../../../models/Standard.js';

const toId = (value) => (value ? String(value) : '');

export const linkKeyFor = (sourceType, sourceId) => {
    // An in-app quiz is a StandardAssignment (a "General test"), so it links to a
    // unit through the same standard_assignment id as a Standards test.
    if (sourceType === 'standards_test') return `standard_assignment:${toId(sourceId)}`;
    if (sourceType === 'standards_practice') return `standard_assignment:${toId(sourceId)}`;
    if (sourceType === 'in_app_quiz') return `standard_assignment:${toId(sourceId)}`;
    if (sourceType === 'google_form') return `google_form:${toId(sourceId)}`;
    if (sourceType === 'live_lesson') return `live_lesson:${toId(sourceId)}`;
    if (sourceType === 'reading_lesson') return `reading_lesson:${toId(sourceId)}`;
    if (sourceType === 'teacher_check') return `teacher_check:${toId(sourceId)}`;
    return `gradebook_assessment:${toId(sourceId)}`;
};

const rowLinkKey = (row) => linkKeyFor(row.sourceType, row.sourceId);

const sourceLinkKey = (source) => linkKeyFor(source.sourceType, source.sourceId);

const toDate = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};

// Each source already stamps the correct purpose from the assessment's own type
// or grade category (test vs quiz, live weight, form). An unlinked row keeps
// that purpose; a stored unit role is the only thing that overrides it.
const resolveRowPurpose = (row, role) => {
    if (role) return resolveEvidencePurpose({ role });
    if (row.purpose) return row.purpose;
    return resolveEvidencePurpose({ sourceType: row.sourceType });
};

export const createCollectUnitEvidence = ({
    testSource = standardsTestEvidenceSource,
    practiceSource = standardsPracticeEvidenceSource,
    quizSource = gradebookEvidenceSource,
    formSource = googleFormEvidenceSource,
    inAppQuizSource = inAppQuizEvidenceSource,
    liveLessonSource = liveLessonEvidenceSource,
    readingLessonSource = readingLessonEvidenceSource,
    teacherCheckSource = teacherCheckEvidenceSource,
    loadRoster = listClassStudents,
    evidenceSettingsLoader = getEffectiveEvidenceSettings,
    models = { CurriculumUnitAssessment, StandardEvidenceSetAside, StandardQuestionFlag, StandardAssignment, Standard }
} = {}) => {
    /**
     * `includesDate` keeps only the work of one period, and may be a promise.
     * `onStudents` is told the class list as soon as it is known, so the caller
     * can load more about those students while the evidence is read.
     */
    const collectUnitEvidence = async ({
        schoolId,
        classId,
        subjectId,
        academicYear,
        unit,
        school = null,
        studentIds: onlyStudentIds = null,
        includesDate: periodFilter = null,
        onStudents = null
    }) => {
        const standards = getUnitStandards(unit);
        const standardIds = standards.map((standard) => toId(standard.id)).filter(Boolean);

        const requestedIds = Array.isArray(onlyStudentIds) && onlyStudentIds.length > 0
            ? new Set(onlyStudentIds.map(toId).filter(Boolean))
            : null;

        const [roster, evidence] = await Promise.all([
            loadRoster({ schoolId, classId }),
            evidenceSettingsLoader(schoolId)
        ]);
        const students = roster
            .filter((student) => !requestedIds || requestedIds.has(toId(student._id)))
            .map((student) => ({
                id: toId(student._id),
                name: [student.firstName, student.lastName].filter(Boolean).join(' ').trim()
            }));
        const studentIds = students.map((student) => student.id).filter(Boolean);
        onStudents?.(students);

        if (standardIds.length === 0 || studentIds.length === 0) {
            return { standards, students, rows: [], analysisRows: [], sources: [], questionFlags: [] };
        }

        const unitKey = String(unit?.unitKey || unit?.key || '');
        const academicYearDateRange = resolveAcademicYearDateRange(academicYear, school);
        const scope = {
            schoolId,
            classId,
            subjectId,
            academicYear,
            standardIds,
            studentIds,
            evidence,
            academicYearDateRange,
            readAssignments: shareStandardAssignments({ models, schoolId, classId, subjectId, academicYear })
        };

        const [includesDate, testResult, practiceResult, quizResult, formResult, inAppQuizResult, liveLessonResult, readingLessonResult, teacherCheckResult, setAsides, links, questionFlags] = await Promise.all([
            periodFilter,
            testSource.collect(scope),
            practiceSource.collect(scope),
            quizSource.collect(scope),
            formSource.collect(scope),
            inAppQuizSource.collect(scope),
            liveLessonSource.collect(scope),
            readingLessonSource.collect(scope),
            teacherCheckSource.collect(scope),
            models.StandardEvidenceSetAside.find({
                school: schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                standard: { $in: standardIds },
                student: { $in: studentIds },
                restored: false
            })
                .select('student standard sourceType sourceId')
                .lean(),
            models.CurriculumUnitAssessment.find({
                school: schoolId,
                class: classId,
                subject: subjectId,
                academicYear,
                unitKey
            })
                .select('role sourceType standardAssignment assessmentGroupId googleFormAssignment')
                .lean(),
            models.StandardQuestionFlag
                ? models.StandardQuestionFlag.find({
                    school: schoolId,
                    class: classId,
                    subject: subjectId,
                    academicYear,
                    standard: { $in: standardIds },
                    restored: false
                })
                    .select('_id standard questionKey questionText reason flaggedByName flaggedAt')
                    .lean()
                : Promise.resolve([])
        ]);

        // An answer set the teacher set aside is skipped for every count,
        // decision and reported level — this is the single place that rule is
        // applied.
        const setAsideKeys = new Set((Array.isArray(setAsides) ? setAsides : []).map((entry) => setAsideKeyOf({
            studentId: entry.student,
            standardId: entry.standard,
            sourceType: entry.sourceType,
            sourceId: entry.sourceId
        })));

        const roleByLinkKey = new Map();
        for (const link of links) {
            const sourceId = link.sourceType === 'standard_assignment'
                ? link.standardAssignment
                : link.sourceType === 'google_form'
                    ? link.googleFormAssignment
                    : link.assessmentGroupId;
            roleByLinkKey.set(`${toId(link.sourceType)}:${toId(sourceId)}`, link.role);
        }

        // A flagged question is skipped for scoring and mastery — this is the
        // single place that rule is applied. The flag record stays for display
        // and undo, and the analysis rows keep the question visible.
        const activeFlags = Array.isArray(questionFlags) ? questionFlags : [];
        const flagMapByStandard = new Map();
        for (const flag of activeFlags) {
            const standardId = toId(flag.standard);
            const questionKey = String(flag.questionKey || '').trim();
            if (!standardId || !questionKey) continue;
            if (!flagMapByStandard.has(standardId)) flagMapByStandard.set(standardId, new Map());
            flagMapByStandard.get(standardId).set(questionKey, flag);
        }

        const scored = [
            ...testResult.rows,
            ...practiceResult.rows,
            ...quizResult.rows,
            ...formResult.rows,
            ...inAppQuizResult.rows,
            ...liveLessonResult.rows,
            ...readingLessonResult.rows,
            ...teacherCheckResult.rows
        ]
            .map((row) => {
                const role = roleByLinkKey.get(rowLinkKey(row)) || null;
                return {
                    ...row,
                    role,
                    purpose: resolveRowPurpose(row, role)
                };
            })
            .filter((row) => !setAsideKeys.has(setAsideKeyOf(row)))
            .filter((row) => !includesDate || includesDate(row.date))
            .sort((a, b) => b.date - a.date);

        const rows = [];
        const analysisRows = [];
        for (const row of scored) {
            const flagMap = flagMapByStandard.get(toId(row.standardId));
            const { scoringRow, analysisRow } = applyQuestionFlagsToRow(row, flagMap);
            if (scoringRow) rows.push(scoringRow);
            analysisRows.push(analysisRow);
        }

        // Carry the row's derived purpose onto its source so the hub can label an
        // assessment's purpose without re-deriving it from a bare source type.
        const purposeBySourceKey = new Map();
        const standardsBySourceKey = new Map();
        const reportSourceKeys = new Set();
        for (const row of rows) {
            const key = rowLinkKey(row);
            if (!purposeBySourceKey.has(key)) purposeBySourceKey.set(key, row.purpose);
            if (countsForReport(row)) reportSourceKeys.add(key);
            const standardId = toId(row.standardId);
            if (!standardId) continue;
            if (!standardsBySourceKey.has(key)) standardsBySourceKey.set(key, new Set());
            standardsBySourceKey.get(key).add(standardId);
        }

        // The gradebook has no marks for a reading, so they come from its answers.
        const readingMarksOf = readingMarks(rows.filter(countsForReport));

        const sourceByKey = new Map();
        for (const source of [
            ...testResult.sources,
            ...practiceResult.sources,
            ...quizResult.sources,
            ...formResult.sources,
            ...inAppQuizResult.sources,
            ...liveLessonResult.sources,
            ...readingLessonResult.sources,
            ...teacherCheckResult.sources
        ]) {
            const key = sourceLinkKey(source);
            if (sourceByKey.has(key) || (includesDate && !includesDate(source.date))) continue;
            sourceByKey.set(key, {
                sourceType: source.sourceType,
                sourceId: toId(source.sourceId),
                title: String(source.title || ''),
                date: toDate(source.date),
                role: roleByLinkKey.get(key) || null,
                purpose: purposeBySourceKey.get(key) || resolveEvidencePurpose({ sourceType: source.sourceType }),
                countsForReport: reportSourceKeys.has(key),
                workType: String(source.workType || ''),
                linked: roleByLinkKey.has(key),
                standardIds: [...(standardsBySourceKey.get(key) || [])],
                ...(readingMarksOf(source) ? { marks: readingMarksOf(source) } : {})
            });
        }

        const sources = [...sourceByKey.values()]
            .sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));

        const serializedFlags = activeFlags
            .filter((flag) => toId(flag.standard) && String(flag.questionKey || '').trim())
            .map((flag) => ({
                id: toId(flag._id || flag.id),
                standardId: toId(flag.standard),
                questionKey: String(flag.questionKey || '').trim(),
                questionText: String(flag.questionText || ''),
                reason: String(flag.reason || ''),
                flaggedByName: String(flag.flaggedByName || ''),
                flaggedAt: flag.flaggedAt || null
            }));

        return { standards, students, rows, analysisRows, sources, questionFlags: serializedFlags };
    };

    return { collectUnitEvidence };
};

export const { collectUnitEvidence } = createCollectUnitEvidence();

export default collectUnitEvidence;
