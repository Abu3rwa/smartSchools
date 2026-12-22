import { DIFFICULTY_OPTIONS, DEFAULT_QUESTION_TYPE_OPTIONS, GRAMMAR_LEVEL_OPTIONS } from '../constants';
import { formatStandardLabel } from '../../../../utils/standardLabel';

const translate = (t, key, defaultValue, options = {}) =>
    typeof t === 'function' ? t(key, { defaultValue, ...options }) : defaultValue;

export const getEntityId = (entity) => (entity?._id || entity?.id || entity || '').toString();

export const getTeacherUserId = (subjectEntry) =>
    (
        subjectEntry?.teacher?.user?._id ||
        subjectEntry?.teacher?.user?.id ||
        subjectEntry?.teacher?.user ||
        subjectEntry?.teacher?._id ||
        subjectEntry?.teacher?.id ||
        subjectEntry?.teacher ||
        ''
    ).toString();

export const getScopedClassSubjects = (schoolClass, isTeacher, userId) => {
    const classSubjectsRaw = Array.isArray(schoolClass?.subjects) ? schoolClass.subjects : [];
    
    // Determine if the current user is the class teacher
    const classTeacherId = getEntityId(schoolClass?.classTeacher?.user || schoolClass?.classTeacher);
    const isClassTeacher = classTeacherId && classTeacherId === getEntityId(userId);

    const scopedEntries = classSubjectsRaw.filter((entry) => {
        if (!entry?.subject) return false;
        
        // Admins and Class Teachers can see all subjects in the class
        if (!isTeacher || isClassTeacher) return true;
        
        // Subject teachers see only their assigned subjects
        return getTeacherUserId(entry) === getEntityId(userId);
    });

    const seen = new Set();
    return scopedEntries
        .map((entry) => entry.subject)
        .filter((subject) => {
            const subjectId = getEntityId(subject);
            if (!subjectId || seen.has(subjectId)) return false;
            seen.add(subjectId);
            return true;
        });
};

export const getStandardDescription = (standard, t) => {
    const description = (standard?.description || '').trim();
    if (description) return description;
    const fallbackName = (standard?.name || '').trim();
    if (fallbackName) return fallbackName;
    return translate(
        t,
        'standardAssign:standard.descriptionFallback',
        'No description available for this standard yet.'
    );
};

export const getStandardOptionLabel = (standard, t) => {
    const baseLabel = formatStandardLabel(standard) || `${standard?.code || 'STD'}`;
    const gradePart = `${translate(t, 'standardAssign:common.grade', 'Grade')} ${
        standard?.gradeLevel || '-'
    }`;
    return `${baseLabel} (${gradePart})`;
};

export const parseNullablePositiveInt = (value) => {
    const parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return parsed;
};

export const toDateInput = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
};

export const toDateTimeLocalInput = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
};

const normalizeAiLanguages = (value) => {
    const aliasMap = {
        english: 'en',
        arabic: 'ar',
        french: 'fr',
        spanish: 'es',
        portuguese: 'pt',
        turkish: 'tr',
        urdu: 'ur'
    };
    const raw = Array.isArray(value) ? value : [value];
    const normalized = raw
        .map((item) => String(item || '').trim().toLowerCase())
        .filter(Boolean)
        .map((item) => aliasMap[item] || item);
    const deduped = Array.from(new Set(normalized)).slice(0, 2);
    return deduped.length > 0 ? deduped : ['en'];
};

// The server names an assignment after its skill and class when the teacher
// leaves the name empty, so only forms without a skill need one typed.
export const canUseAutomaticTitle = ({ formData, grammarOnly = false }) => (
    !grammarOnly && !formData.generalTest && Boolean(formData.standardId)
);

export const buildAssignmentEditForm = (assignment, selectedSemester) => {
    const savedGrammarLevels = Array.isArray(assignment?.practiceConfig?.grammarLevels)
        ? assignment.practiceConfig.grammarLevels
        : [];
    const validGrammarLevels = GRAMMAR_LEVEL_OPTIONS.map((item) => item.value);
    const normalizedGrammarLevels = Array.from(
        new Set(savedGrammarLevels.filter((level) => validGrammarLevels.includes(level)))
    );
    const grammarLevelingEnabled = Boolean(assignment?.practiceConfig?.enableGrammarLeveling);
    const isGeneralTest = assignment?.standard?.category === 'general_assessment';

    return {
        title: assignment?.title || '',
        standardId: isGeneralTest
            ? ''
            : assignment?.standard?._id || assignment?.standard || '',
        generalTest: isGeneralTest,
        classId: assignment?.class?._id || assignment?.class || '',
        subjectId: assignment?.subject?._id || assignment?.subject || '',
        notifyParents: assignment?.notifyParents !== false,
        notifyStudents: assignment?.notifyStudents !== false,
        preGeneratedQuestionCount: String(
            assignment?.questionWorkflow?.preGeneratedQuestionCount || 10
        ),
        semester: assignment?.semester || selectedSemester || 1,
        students: Array.isArray(assignment?.students)
            ? assignment.students.map((student) => student?._id || student).filter(Boolean)
            : [],
        dueDate: toDateInput(assignment?.dueDate),
        instructions: assignment?.instructions || '',
        aiLanguages: normalizeAiLanguages(assignment?.questionWorkflow?.aiLanguages),
        gradebookCategory: assignment?.gradebookCategory || '',
        practiceConfig: {
            sessionType: assignment?.practiceConfig?.sessionType || 'practice',
            questionLimit: assignment?.practiceConfig?.questionLimit || '',
            timeLimitSeconds: assignment?.practiceConfig?.timeLimitSeconds
                ? Math.round(Number(assignment.practiceConfig.timeLimitSeconds) / 60)
                : '',
            allowedQuestionTypes: assignment?.practiceConfig?.allowedQuestionTypes?.length
                ? assignment.practiceConfig.allowedQuestionTypes
                : [...DEFAULT_QUESTION_TYPE_OPTIONS],
            allowedDifficulties: assignment?.practiceConfig?.allowedDifficulties?.length
                ? assignment.practiceConfig.allowedDifficulties
                : [...DIFFICULTY_OPTIONS],
            enableGrammarLeveling: grammarLevelingEnabled,
            grammarLevels: grammarLevelingEnabled
                ? (normalizedGrammarLevels.length > 0
                    ? normalizedGrammarLevels
                    : [...validGrammarLevels])
                : [],
            availability: {
                startAt: toDateTimeLocalInput(assignment?.practiceConfig?.availability?.startAt),
                endAt: toDateTimeLocalInput(assignment?.practiceConfig?.availability?.endAt)
            },
            lockStudentOptions: Boolean(assignment?.practiceConfig?.lockStudentOptions)
        },
        assessmentConfig: {
            maxMarks: String(assignment?.assessmentConfig?.maxMarks || 100),
            passMarks: String(assignment?.assessmentConfig?.passMarks || 50),
            resultsVisibility: assignment?.assessmentConfig?.resultsVisibility || 'immediate',
            resultsReleaseAt: toDateTimeLocalInput(assignment?.assessmentConfig?.resultsReleaseAt)
        }
    };
};

export const getMasteryColor = (pct) => {
    if (pct >= 80) return 'green';
    if (pct >= 40) return 'yellow';
    return 'red';
};

export const getProgressStatusDisplay = (status, t) => {
    const normalized = (status || '').toLowerCase();
    if (normalized === 'mastered') {
        return {
            label: translate(t, 'standardAssign:progressStatus.mastered', 'Mastered'),
            className: 'mastered'
        };
    }
    if (normalized === 'needs_review') {
        return {
            label: translate(t, 'standardAssign:progressStatus.needsReview', 'Needs Review'),
            className: 'needs-review'
        };
    }
    if (normalized === 'in_progress') {
        return {
            label: translate(t, 'standardAssign:progressStatus.inProgress', 'In Progress'),
            className: 'in-progress'
        };
    }
    return {
        label: translate(t, 'standardAssign:progressStatus.notStarted', 'Not Started'),
        className: 'not-started'
    };
};
