import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import api from '../../../../config/api';
import gradebookConfigService from '../../../../services/gradebookConfigService';
import curriculumLoopService from '../../../../services/curriculumLoopService';
import {
    clearAssignmentProgress,
    createAssignment,
    deleteAssignment,
    fetchAssignmentProgress,
    fetchAssignments,
    fetchStandards,
    selectAssignmentProgress,
    selectAssignmentProgressLoading,
    selectAssignments,
    selectStandards,
    selectStandardsError,
    selectStandardsLoading,
    updateAssignment
} from '../../../../store/slices/standardSlice';
import { selectSubjects } from '../../../../store/slices/subjectSlice';
import { selectUser } from '../../../../store/slices/authSlice';
import {
    selectCurrentAcademicYear,
    selectSelectedSemester
} from '../../../../store/slices/uiSlice';
import {
    createInitialFormData,
    DEFAULT_QUESTION_TYPE_OPTIONS,
    GRAMMAR_LEVEL_OPTIONS
} from '../constants';
import {
    buildAssignmentEditForm,
    canUseAutomaticTitle,
    getEntityId,
    getMasteryColor,
    getProgressStatusDisplay as getProgressStatusDisplayBase,
    getScopedClassSubjects,
    getStandardDescription as getStandardDescriptionBase,
    getStandardOptionLabel as getStandardOptionLabelBase,
    parseNullablePositiveInt
} from '../utils/standardAssignPagePresentation';
import { readReteachAssignParams } from '../../../../utils/reteachPrefill';
import useStandardAssignDraft from './useStandardAssignDraft';

const useStandardAssignPageData = (options = {}) => {
    const { grammarOnly = false } = options;
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { t } = useTranslation(['standardAssign']);
    const standards = useSelector(selectStandards);
    const assignments = useSelector(selectAssignments);
    const assignmentProgress = useSelector(selectAssignmentProgress);
    const assignmentProgressLoading = useSelector(selectAssignmentProgressLoading);
    const loading = useSelector(selectStandardsLoading);
    const standardsError = useSelector(selectStandardsError);
    const subjects = useSelector(selectSubjects);
    const user = useSelector(selectUser);
    const academicYear = useSelector(selectCurrentAcademicYear);
    const selectedSemester = useSelector(selectSelectedSemester);

    const [showAssignModal, setShowAssignModal] = useState(false);
    const [showProgressModal, setShowProgressModal] = useState(false);
    const [progressAssignmentId, setProgressAssignmentId] = useState(null);
    const [showAssessmentGradebookModal, setShowAssessmentGradebookModal] = useState(false);
    const [assessmentGradebookAssignmentId, setAssessmentGradebookAssignmentId] = useState(null);
    const [assessmentGradebookLoading, setAssessmentGradebookLoading] = useState(false);
    const [assessmentGradebookError, setAssessmentGradebookError] = useState('');
    const [assessmentGradebookData, setAssessmentGradebookData] = useState(null);
    const [assessmentStandardAverageLoading, setAssessmentStandardAverageLoading] = useState(false);
    const [assessmentStandardAverageError, setAssessmentStandardAverageError] = useState('');
    const [assessmentStandardAverageData, setAssessmentStandardAverageData] = useState(null);
    const [releasingAssessmentResults, setReleasingAssessmentResults] = useState(false);
    const [showQuestionPoolModal, setShowQuestionPoolModal] = useState(false);
    const [questionPoolAssignmentId, setQuestionPoolAssignmentId] = useState(null);
    const [questionPoolLoading, setQuestionPoolLoading] = useState(false);
    const [questionPoolError, setQuestionPoolError] = useState('');
    const [questionPoolData, setQuestionPoolData] = useState(null);
    const [savingQuestionPool, setSavingQuestionPool] = useState(false);
    const [regeneratingQuestionIndex, setRegeneratingQuestionIndex] = useState(null);
    const [classes, setClasses] = useState([]);
    const [gradebookCategories, setGradebookCategories] = useState([]);
    const [students, setStudents] = useState([]);
    const [submitting, setSubmitting] = useState(false);
    const [editingAssignmentId, setEditingAssignmentId] = useState(null);
    const [formData, setFormData] = useState(() => {
        const base = createInitialFormData(selectedSemester);
        if (!grammarOnly) return base;

        return {
            ...base,
            practiceConfig: {
                ...base.practiceConfig,
                sessionType: 'assessment',
                enableGrammarLeveling: true,
                grammarLevels: GRAMMAR_LEVEL_OPTIONS.map((item) => item.value),
                allowedQuestionTypes: DEFAULT_QUESTION_TYPE_OPTIONS
            }
        };
    });
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [poolActionLoadingId, setPoolActionLoadingId] = useState(null);
    const initialEditFormDataRef = useRef(null);
    const [searchParams, setSearchParams] = useSearchParams();
    const reteachPrefillAppliedRef = useRef(false);
    const pendingReteachRef = useRef(null);
    // A form opened for one standard keeps its own draft, so it never meets an
    // unfinished assignment about something else.
    const [prefilledScope, setPrefilledScope] = useState('');

    const draft = useStandardAssignDraft({
        userId: user?._id || user?.id || '',
        scope: prefilledScope || (grammarOnly ? 'grammar' : 'standard'),
        open: showAssignModal,
        enabled: showAssignModal && !editingAssignmentId,
        formData
    });

    // Filters state
    const [filters, setFilters] = useState({
        classId: '',
        subjectId: '',
        semester: '',
        academicYear: '',
        kind: '',
        search: ''
    });

    const handleFilterChange = (key, value) => {
        setFilters(prev => ({ ...prev, [key]: value }));
    };

    // Grammar level tests live on their own page; the standards list shows the
    // rest so the two views never offer each other's mode.
    const assignmentsForView = useMemo(() => {
        if (grammarOnly) {
            return assignments.filter((assignment) =>
                Boolean(assignment?.practiceConfig?.enableGrammarLeveling)
            );
        }
        return assignments.filter((assignment) =>
            !assignment?.practiceConfig?.enableGrammarLeveling
        );
    }, [assignments, grammarOnly]);

    const filterOptions = useMemo(() => {
        const classesMap = new Map();
        const subjectsMap = new Map();
        const semestersSet = new Set();
        const yearsSet = new Set();

        assignmentsForView.forEach(a => {
            if (a.class?._id) classesMap.set(a.class._id, a.class.name);
            if (a.subject?._id) subjectsMap.set(a.subject._id, a.subject.name);
            if (a.semester) semestersSet.add(a.semester);
            if (a.academicYear) yearsSet.add(a.academicYear);
        });

        return {
            classes: Array.from(classesMap.entries()).map(([id, name]) => ({ id, name })),
            subjects: Array.from(subjectsMap.entries()).map(([id, name]) => ({ id, name })),
            semesters: Array.from(semestersSet).sort(),
            academicYears: Array.from(yearsSet).sort()
        };
    }, [assignmentsForView]);

    const filteredAssignments = useMemo(() => {
        const search = String(filters.search || '').trim().toLowerCase();
        return assignmentsForView.filter(a => {
            if (filters.classId && a.class?._id !== filters.classId) return false;
            if (filters.subjectId && a.subject?._id !== filters.subjectId) return false;
            if (filters.semester && String(a.semester) !== String(filters.semester)) return false;
            if (filters.academicYear && a.academicYear !== filters.academicYear) return false;
            if (filters.kind && a.assessmentKind !== filters.kind) return false;
            if (search) {
                const haystack = [
                    a.title,
                    a.standard?.code,
                    a.standard?.name,
                    a.subject?.name,
                    a.class?.name
                ].filter(Boolean).join(' ').toLowerCase();
                if (!haystack.includes(search)) return false;
            }
            return true;
        });
    }, [assignmentsForView, filters]);


    const isAdmin = user?.role === 'admin';
    const isTeacher = user?.role === 'teacher';
    const isDepartmentPrincipal = user?.role === 'department_principal';
    const hasAllSubjectAccess =
        isAdmin ||
        isDepartmentPrincipal ||
        (Array.isArray(user?.permissions) && user.permissions.includes('assign_any_class_subject'));

    // Define canApproveQuestionPool: allow admins, department principals, or users with explicit permission
    const canApproveQuestionPool =
        isAdmin ||
        isDepartmentPrincipal ||
        (Array.isArray(user?.permissions) && user.permissions.includes('approve_question_pool'));

    const selectedClass = classes.find((schoolClass) => schoolClass._id === formData.classId);
    const isEnglishSubjectName = (value = '') => {
        const normalized = String(value || '').toLowerCase();
        return (
            normalized.includes('english')
            || normalized.includes('language art')
            || normalized.includes('ela')
            || normalized.includes('grammar')
        );
    };
    // Only allow teachers to see their own class+subjects unless they have higher privileges
    const classSubjects = getScopedClassSubjects(selectedClass, !hasAllSubjectAccess && isTeacher, user?._id || user?.id);
    const scopedSubjectOptions = selectedClass
        ? classSubjects.length > 0
            ? classSubjects
            : hasAllSubjectAccess
                ? subjects
                : []
        : hasAllSubjectAccess
            ? subjects
            : [];
    const subjectOptions = grammarOnly
        ? (() => {
            const englishCandidates = scopedSubjectOptions.filter((subject) =>
                isEnglishSubjectName(subject?.name || '') || isEnglishSubjectName(subject?.code || '')
            );
            return englishCandidates.length > 0 ? englishCandidates : scopedSubjectOptions;
        })()
        : scopedSubjectOptions;

    const availableStandards = standards.filter((standard) => {
        if (selectedClass?.grade && Number(standard.gradeLevel) !== Number(selectedClass.grade)) {
            return false;
        }
        const subjectId = getEntityId(standard.subject);
        if (formData.subjectId && subjectId !== getEntityId(formData.subjectId)) return false;
        return true;
    });

    const selectedStandard = standards.find(
        (standard) => getEntityId(standard._id) === getEntityId(formData.standardId)
    );
    const getStandardDescription = (standard) => getStandardDescriptionBase(standard, t);
    const getStandardOptionLabel = (standard) => getStandardOptionLabelBase(standard, t);
    const getProgressStatusDisplay = (status) => getProgressStatusDisplayBase(status, t);

    const loadClasses = async () => {
        try {
            const response = await api.get('/classes', { params: { academicYear } });
            setClasses(response.data.data?.classes || []);
        } catch (error) {
            console.error('Failed to load classes', error);
        }
    };

    useEffect(() => {
        dispatch(fetchStandards({ limit: 2000, isActive: true }));
        dispatch(fetchAssignments({ academicYear, semester: selectedSemester }));
        loadClasses();
    }, [dispatch, academicYear, selectedSemester]);

    // A General test's released score lands in the school's gradebook, so the
    // category choices come from the school's real configuration.
    useEffect(() => {
        let cancelled = false;
        gradebookConfigService
            .getCategories(academicYear)
            .then((payload) => {
                if (cancelled) return;
                const categories = Array.isArray(payload?.data)
                    ? payload.data
                    : Array.isArray(payload?.data?.categories)
                        ? payload.data.categories
                        : [];
                setGradebookCategories(categories);
            })
            .catch(() => {
                if (cancelled) return;
                setGradebookCategories([]);
            });
        return () => {
            cancelled = true;
        };
    }, [academicYear]);

    useEffect(() => {
        if (editingAssignmentId) return;
        setFormData((previous) => ({
            ...previous,
            semester: selectedSemester || previous.semester || 1
        }));
    }, [selectedSemester, editingAssignmentId]);

    const loadStudents = useCallback(async (classId) => {
        if (!classId) {
            setStudents([]);
            return;
        }
        try {
            const response = await api.get('/students', { params: { classId, academicYear, status: 'active' } });
            setStudents(response.data.data?.students || []);
        } catch (error) {
            console.error('Failed to load students', error);
        }
    }, [academicYear]);

    // A reteach action hands off a pre-built cycle: open the existing create
    // modal with its standard and students, and attach the new assignment to
    // that cycle after it is saved.
    useEffect(() => {
        if (reteachPrefillAppliedRef.current) return;
        const plan = readReteachAssignParams(searchParams);
        if (!plan.active) return;

        reteachPrefillAppliedRef.current = true;
        pendingReteachRef.current = plan;
        setPrefilledScope(`reteach:${plan.formData.standardId}:${plan.actionType}`);
        setEditingAssignmentId(null);
        setFormData((previous) => ({
            ...previous,
            ...plan.formData,
            practiceConfig: {
                ...previous.practiceConfig,
                ...plan.formData.practiceConfig
            }
        }));
        if (plan.formData.practiceConfig.sessionType === 'assessment') {
            setShowAdvanced(true);
        }
        if (plan.formData.classId) {
            loadStudents(plan.formData.classId);
        }
        setShowAssignModal(true);
        setSearchParams({}, { replace: true });
    }, [searchParams, setSearchParams, loadStudents]);

    const resetAssignModalState = () => {
        pendingReteachRef.current = null;
        setPrefilledScope('');
        const base = createInitialFormData(selectedSemester);
        const nextFormData = grammarOnly
            ? {
                ...base,
                practiceConfig: {
                    ...base.practiceConfig,
                    sessionType: 'assessment',
                    enableGrammarLeveling: true,
                    grammarLevels: GRAMMAR_LEVEL_OPTIONS.map((item) => item.value),
                    allowedQuestionTypes: DEFAULT_QUESTION_TYPE_OPTIONS
                }
            }
            : base;

        setEditingAssignmentId(null);
        setFormData(nextFormData);
        setShowAdvanced(Boolean(grammarOnly));
        setStudents([]);
        initialEditFormDataRef.current = null;
    };

    const openCreateModal = () => {
        resetAssignModalState();
        setShowAssignModal(true);
    };

    const closeAssignModal = () => {
        setShowAssignModal(false);
        resetAssignModalState();
    };

    const subjectsAvailableForClass = (classId) => {
        const schoolClass = classes.find((item) => item._id === classId);
        if (!schoolClass) return [];
        const scoped = getScopedClassSubjects(
            schoolClass,
            !hasAllSubjectAccess && isTeacher,
            user?._id || user?.id
        );
        if (scoped.length > 0) return scoped;
        return hasAllSubjectAccess ? subjects : [];
    };

    const isStandardAvailableFor = (standardId, classId, subjectId) => {
        const schoolClass = classes.find((item) => item._id === classId);
        const standard = standards.find((item) => String(item._id) === String(standardId));
        if (!standard) return false;
        if (schoolClass?.grade && Number(standard.gradeLevel) !== Number(schoolClass.grade)) {
            return false;
        }
        const standardSubjectId = getEntityId(standard.subject);
        return !subjectId || standardSubjectId === getEntityId(subjectId);
    };

    const hasCustomDraftState = (data) => Boolean(
        data.practiceConfig?.questionLimit ||
        data.practiceConfig?.timeLimitSeconds ||
        data.practiceConfig?.availability?.startAt ||
        data.practiceConfig?.availability?.endAt ||
        data.practiceConfig?.lockStudentOptions ||
        String(data.gradebookCategory || '') !== '' ||
        (Array.isArray(data.importedQuestions) && data.importedQuestions.length > 0) ||
        (data.assessmentConfig && (
            String(data.assessmentConfig.maxMarks ?? '') !== '100' ||
            String(data.assessmentConfig.passMarks ?? '') !== '50' ||
            data.assessmentConfig.resultsVisibility !== 'immediate' ||
            Boolean(data.assessmentConfig.resultsReleaseAt)
        ))
    );

    const handleResumeDraft = () => {
        const draftData = draft.resumeDraft();
        const saved = draftData?.formData;
        if (!saved) return;

        const base = createInitialFormData(selectedSemester);
        const restored = {
            ...base,
            ...saved,
            students: Array.isArray(saved.students) ? saved.students : [],
            practiceConfig: {
                ...base.practiceConfig,
                ...saved.practiceConfig,
                availability: {
                    ...base.practiceConfig.availability,
                    ...(saved.practiceConfig?.availability || {})
                }
            },
            assessmentConfig: {
                ...base.assessmentConfig,
                ...(saved.assessmentConfig || {})
            }
        };

        const clearedFields = [];
        if (restored.classId && !classes.some((item) => item._id === restored.classId)) {
            restored.classId = '';
            restored.subjectId = '';
            restored.standardId = '';
            restored.students = [];
            clearedFields.push(t('standardAssign:form.draft.clearedClass'));
        }

        if (restored.classId && restored.subjectId) {
            const allowedSubjects = subjectsAvailableForClass(restored.classId);
            const subjectStillAllowed = allowedSubjects.some(
                (item) => getEntityId(item) === getEntityId(restored.subjectId)
            );
            if (!subjectStillAllowed) {
                restored.subjectId = '';
                restored.standardId = '';
                restored.students = [];
                clearedFields.push(t('standardAssign:form.draft.clearedSubject'));
            }
        }

        if (
            !restored.generalTest &&
            restored.standardId &&
            !isStandardAvailableFor(restored.standardId, restored.classId, restored.subjectId)
        ) {
            restored.standardId = '';
            clearedFields.push(t('standardAssign:form.draft.clearedStandard'));
        }

        setFormData(restored);
        setStudents([]);
        if (restored.classId) {
            loadStudents(restored.classId);
        }
        setShowAdvanced(hasCustomDraftState(restored));

        if (clearedFields.length > 0) {
            toast(t('standardAssign:form.draft.clearedNotice', {
                fields: clearedFields.join(', ')
            }));
        }
        if (draftData.omittedImportedQuestions) {
            toast.error(t('standardAssign:form.draft.importedOmitted'));
        }
    };

    const handleDiscardDraft = () => {
        draft.discardDraft();
    };

    const confirmDiscardMessage =
        editingAssignmentId &&
        initialEditFormDataRef.current &&
        !submitting &&
        JSON.stringify(formData) !== JSON.stringify(initialEditFormDataRef.current)
            ? t('standardAssign:confirm.discardUnsavedChanges')
            : '';

    const handleClassChange = (classId) => {
        const schoolClass = classes.find((item) => item._id === classId);
        const scopedSubjects = getScopedClassSubjects(schoolClass, isTeacher, user?._id);
        const fallbackSubjects = scopedSubjects.length > 0 ? scopedSubjects : subjects;
        const autoSubjectId = fallbackSubjects.length === 1 ? getEntityId(fallbackSubjects[0]) : '';

        setFormData({
            ...formData,
            classId,
            students: [],
            subjectId: autoSubjectId,
            standardId: ''
        });
        loadStudents(classId);
    };

    const handleEdit = async (assignment) => {
        const nextForm = buildAssignmentEditForm(assignment, selectedSemester);
        const nextFormResolved = grammarOnly
            ? {
                ...nextForm,
                practiceConfig: {
                    ...nextForm.practiceConfig,
                    sessionType: 'assessment',
                    enableGrammarLeveling: true,
                    allowedQuestionTypes: DEFAULT_QUESTION_TYPE_OPTIONS,
                    grammarLevels:
                        Array.isArray(nextForm.practiceConfig?.grammarLevels)
                        && nextForm.practiceConfig.grammarLevels.length > 0
                            ? nextForm.practiceConfig.grammarLevels
                            : GRAMMAR_LEVEL_OPTIONS.map((item) => item.value)
                }
            }
            : nextForm;
        setEditingAssignmentId(assignment?._id || null);
        setFormData(nextFormResolved);
        initialEditFormDataRef.current = nextFormResolved;
        if (nextFormResolved.classId) {
            await loadStudents(nextFormResolved.classId);
        }
        setShowAdvanced(true);
        setShowAssignModal(true);
    };

    const handleAssign = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        const title = (formData.title || '').trim();
        const isGeneralTest = Boolean(formData.generalTest);

        if (!formData.subjectId) {
            toast.error(t('standardAssign:toasts.selectSubjectBeforeAssigning'));
            setSubmitting(false);
            return;
        }

        if (!title && (editingAssignmentId || !canUseAutomaticTitle({ formData, grammarOnly }))) {
            toast.error(t('standardAssign:toasts.assignmentNameRequired'));
            setSubmitting(false);
            return;
        }

        if (
            isGeneralTest &&
            (!Array.isArray(formData.importedQuestions) || formData.importedQuestions.length === 0)
        ) {
            toast.error(t('standardAssign:toasts.generalTestNeedsQuestions', {
                defaultValue: 'Import at least one question to build a general test.'
            }));
            setSubmitting(false);
            return;
        }

        if (isTeacher && formData.classId && subjectOptions.length === 0) {
            toast.error(t('standardAssign:toasts.noSubjectMappingForClass'));
            setSubmitting(false);
            return;
        }

        const isSubjectAllowed = subjectOptions.some(
            (subject) => getEntityId(subject) === getEntityId(formData.subjectId)
        );
        if (!isSubjectAllowed) {
            toast.error(t('standardAssign:toasts.subjectNotAvailableForClass'));
            setSubmitting(false);
            return;
        }

        if (formData.practiceConfig.enableGrammarLeveling) {
            const allowedLevels = new Set(GRAMMAR_LEVEL_OPTIONS.map((item) => item.value));
            const selectedLevels = Array.isArray(formData.practiceConfig.grammarLevels)
                ? formData.practiceConfig.grammarLevels.filter((level) => allowedLevels.has(level))
                : [];
            if (selectedLevels.length === 0) {
                toast.error(
                    t('standardAssign:toasts.selectAtLeastOneGrammarLevel', {
                        defaultValue: 'Please select at least one grammar level.'
                    })
                );
                setSubmitting(false);
                return;
            }
        }

        const startAtRaw = formData.practiceConfig.availability?.startAt || '';
        const endAtRaw = formData.practiceConfig.availability?.endAt || '';
        const startAt = startAtRaw ? new Date(startAtRaw) : null;
        const endAt = endAtRaw ? new Date(endAtRaw) : null;

        if (startAt && endAt && endAt.getTime() < startAt.getTime()) {
            toast.error(t('standardAssign:toasts.endAfterStart'));
            setSubmitting(false);
            return;
        }

        const maxMarks = parseNullablePositiveInt(formData.assessmentConfig.maxMarks) || 100;
        const passMarks = parseNullablePositiveInt(formData.assessmentConfig.passMarks) || 50;
        if (passMarks > maxMarks) {
            toast.error(t('standardAssign:toasts.passMarksGreaterThanMax'));
            setSubmitting(false);
            return;
        }

        const payload = {
            ...formData,
            generalTest: isGeneralTest,
            gradebookCategory:
                isGeneralTest && formData.gradebookCategory
                    ? formData.gradebookCategory
                    : null,
            questionPoolSource: Array.isArray(formData.importedQuestions) && formData.importedQuestions.length > 0
                ? 'imported'
                : 'generated',
            aiLanguages: (() => {
                const normalized = Array.from(
                    new Set(
                        (Array.isArray(formData.aiLanguages) ? formData.aiLanguages : ['en'])
                            .map((item) => String(item || '').trim().toLowerCase())
                            .filter(Boolean)
                    )
                ).slice(0, 2);
                return normalized.length > 0 ? normalized : ['en'];
            })(),
            title,
            preGeneratedQuestionCount:
                parseNullablePositiveInt(formData.preGeneratedQuestionCount) || 10,
            semester: parseNullablePositiveInt(formData.semester) || selectedSemester || 1,
            practiceConfig: {
                ...formData.practiceConfig,
                sessionType: grammarOnly || isGeneralTest
                    ? 'assessment'
                    : formData.practiceConfig.sessionType,
                questionLimit: parseNullablePositiveInt(formData.practiceConfig.questionLimit),
                timeLimitSeconds:
                    (parseNullablePositiveInt(formData.practiceConfig.timeLimitSeconds) || 0) * 60 ||
                    null,
                allowedQuestionTypes: grammarOnly
                    ? DEFAULT_QUESTION_TYPE_OPTIONS
                    : formData.practiceConfig.allowedQuestionTypes,
                enableGrammarLeveling: grammarOnly
                    ? true
                    : Boolean(formData.practiceConfig.enableGrammarLeveling),
                grammarLevels: (grammarOnly || Boolean(formData.practiceConfig.enableGrammarLeveling))
                    ? Array.from(
                        new Set(
                            (Array.isArray(formData.practiceConfig.grammarLevels)
                                ? formData.practiceConfig.grammarLevels
                                : []
                            ).filter((level) =>
                                GRAMMAR_LEVEL_OPTIONS.some((item) => item.value === level)
                            )
                        )
                    )
                    : undefined,
                availability: {
                    startAt: startAt ? startAt.toISOString() : null,
                    endAt: endAt ? endAt.toISOString() : null
                }
            },
            assessmentConfig: {
                maxMarks,
                passMarks,
                resultsVisibility: formData.assessmentConfig.resultsVisibility || 'immediate',
                resultsReleaseAt: formData.assessmentConfig.resultsReleaseAt
                    ? new Date(formData.assessmentConfig.resultsReleaseAt).toISOString()
                    : null
            }
        };

        // Teacher-imported questions are the pool; the server skips generation
        // whenever they are present, in grammar mode too.
        if (editingAssignmentId || !Array.isArray(payload.importedQuestions) || payload.importedQuestions.length === 0) {
            delete payload.importedQuestions;
        }

        try {
            const action = editingAssignmentId
                ? updateAssignment({ id: editingAssignmentId, data: payload })
                : createAssignment(payload);
            const result = await dispatch(action);
            const success = editingAssignmentId
                ? updateAssignment.fulfilled.match(result)
                : createAssignment.fulfilled.match(result);

            if (success) {
                if (!editingAssignmentId) {
                    draft.clearDraft();
                }
                toast.success(
                    editingAssignmentId
                        ? (grammarOnly
                            ? t('standardAssign:toasts.grammarAssessmentUpdated', {
                                defaultValue: 'Grammar assessment updated successfully!'
                            })
                            : isGeneralTest
                                ? t('standardAssign:toasts.generalTestUpdated')
                                : t('standardAssign:toasts.assignmentUpdated'))
                        : (grammarOnly
                            ? t('standardAssign:toasts.grammarAssessmentCreated', {
                                defaultValue: 'Grammar assessment created successfully!'
                            })
                            : isGeneralTest
                                ? t('standardAssign:toasts.generalTestCreated')
                                : t('standardAssign:toasts.standardAssigned'))
                );

                const created = result.payload?.assignment;
                if (
                    !editingAssignmentId
                    && created?.practiceConfig?.sessionType !== 'assessment'
                    && created?.questionWorkflow?.status === 'draft'
                ) {
                    toast(t('standardAssign:toasts.checkThenOpen'), { duration: 8000 });
                }

                const pendingReteach = pendingReteachRef.current;
                pendingReteachRef.current = null;
                const createdAssignmentId = result.payload?.assignment?._id;
                if (!editingAssignmentId && pendingReteach && createdAssignmentId) {
                    try {
                        await curriculumLoopService.recordRoundAction({
                            cycleId: pendingReteach.cycleId,
                            plannedRound: pendingReteach.plannedRound,
                            type: pendingReteach.actionType,
                            refId: createdAssignmentId,
                            refModel: 'StandardAssignment'
                        });
                    } catch {
                        toast.error(t('standardAssign:toasts.reteachLinkFailed'));
                    }
                }

                setShowAssignModal(false);
                resetAssignModalState();
                if (pendingReteach?.returnTo) {
                    navigate(pendingReteach.returnTo);
                    return;
                }
                dispatch(fetchAssignments({ academicYear, semester: selectedSemester }));
            } else {
                toast.error(
                    result.payload ||
                        (editingAssignmentId
                            ? (grammarOnly
                                ? t('standardAssign:toasts.failedToUpdateGrammarAssessment', {
                                    defaultValue: 'Failed to update grammar assessment'
                                })
                                : isGeneralTest
                                    ? t('standardAssign:toasts.failedToUpdateGeneralTest')
                                    : t('standardAssign:toasts.failedToUpdateAssignment'))
                            : (grammarOnly
                                ? t('standardAssign:toasts.failedToCreateGrammarAssessment', {
                                    defaultValue: 'Failed to create grammar assessment'
                                })
                                : isGeneralTest
                                    ? t('standardAssign:toasts.failedToCreateGeneralTest')
                                    : t('standardAssign:toasts.failedToAssign')))
                );
            }
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (id) => {
        if (window.confirm(t('standardAssign:confirm.removeAssignment'))) {
            const result = await dispatch(deleteAssignment(id));
            if (deleteAssignment.fulfilled.match(result)) {
                toast.success(t('standardAssign:toasts.assignmentRemoved'));
            } else {
                toast.error(result.payload || t('standardAssign:toasts.failedToRemove'));
            }
        }
    };

    const handleViewProgress = (assignmentId) => {
        setProgressAssignmentId(assignmentId);
        dispatch(fetchAssignmentProgress(assignmentId));
        setShowProgressModal(true);
    };

    const closeProgressModal = () => {
        setShowProgressModal(false);
        setProgressAssignmentId(null);
        dispatch(clearAssignmentProgress());
    };

    const retryProgressLoad = () => {
        if (!progressAssignmentId) return;
        dispatch(fetchAssignmentProgress(progressAssignmentId));
    };

    const loadAssessmentStandardAverage = async ({ classId, subjectId, standardId }) => {
        if (!classId || !subjectId || !standardId) {
            setAssessmentStandardAverageData(null);
            setAssessmentStandardAverageError('');
            return;
        }
        setAssessmentStandardAverageLoading(true);
        setAssessmentStandardAverageError('');
        try {
            const response = await api.get('/practice/assessment/standard-average', {
                params: { classId, subjectId, standardId, academicYear, semester: selectedSemester }
            });
            setAssessmentStandardAverageData(response?.data?.data || null);
        } catch (error) {
            setAssessmentStandardAverageError(
                error?.response?.data?.message || t('standardAssign:error.unableToLoadStandardAverage')
            );
            setAssessmentStandardAverageData(null);
        } finally {
            setAssessmentStandardAverageLoading(false);
        }
    };

    const loadAssessmentGradebook = async (assignmentId) => {
        setAssessmentGradebookLoading(true);
        setAssessmentGradebookError('');
        setAssessmentGradebookData(null);
        setAssessmentStandardAverageData(null);
        setAssessmentStandardAverageError('');
        try {
            const response = await api.get(`/practice/assignment/${assignmentId}/gradebook`);
            const payload = response.data.data || null;
            setAssessmentGradebookData(payload);

            const classId = getEntityId(payload?.assignment?.class?._id || payload?.assignment?.class);
            const subjectId = getEntityId(
                payload?.assignment?.subject?._id || payload?.assignment?.subject
            );
            const standardId = getEntityId(
                payload?.assignment?.standard?._id || payload?.assignment?.standard
            );
            if (payload?.assignment?.practiceConfig?.sessionType === 'assessment') {
                await loadAssessmentStandardAverage({ classId, subjectId, standardId });
            } else {
                setAssessmentStandardAverageData(null);
                setAssessmentStandardAverageError('');
            }
        } catch (error) {
            setAssessmentGradebookError(
                error?.response?.data?.message || t('standardAssign:error.unableToLoadSbGradebook')
            );
            setAssessmentStandardAverageData(null);
            setAssessmentStandardAverageError('');
        } finally {
            setAssessmentGradebookLoading(false);
        }
    };

    const handleViewAssessmentGradebook = async (assignmentId) => {
        setAssessmentGradebookAssignmentId(assignmentId);
        setShowAssessmentGradebookModal(true);
        await loadAssessmentGradebook(assignmentId);
    };

    // "Mark" on the dashboard opens this page on one quiz's results.
    const resultsToOpen = searchParams.get('results');
    const openResults = useRef(handleViewAssessmentGradebook);
    openResults.current = handleViewAssessmentGradebook;
    useEffect(() => {
        if (!resultsToOpen) return;
        openResults.current(resultsToOpen);
        setSearchParams((params) => {
            const next = new URLSearchParams(params);
            next.delete('results');
            return next;
        }, { replace: true });
    }, [resultsToOpen, setSearchParams]);

    const closeAssessmentGradebookModal = () => {
        setShowAssessmentGradebookModal(false);
        setAssessmentGradebookAssignmentId(null);
        setAssessmentGradebookData(null);
        setAssessmentGradebookError('');
        setAssessmentStandardAverageData(null);
        setAssessmentStandardAverageError('');
    };

    const retryAssessmentGradebookLoad = () => {
        if (!assessmentGradebookAssignmentId) return;
        loadAssessmentGradebook(assessmentGradebookAssignmentId);
    };

    // A review changes the counts behind the table, so refresh it in place instead of
    // closing the gradebook: the teacher keeps their place and the row shows the new total.
    const refreshAssessmentGradebook = async () => {
        if (!assessmentGradebookAssignmentId) return;
        try {
            const response = await api.get(
                `/practice/assignment/${assessmentGradebookAssignmentId}/gradebook`
            );
            const payload = response.data.data || null;
            setAssessmentGradebookData(payload);
            if (payload?.assignment?.practiceConfig?.sessionType === 'assessment') {
                await loadAssessmentStandardAverage({
                    classId: getEntityId(payload?.assignment?.class?._id || payload?.assignment?.class),
                    subjectId: getEntityId(payload?.assignment?.subject?._id || payload?.assignment?.subject),
                    standardId: getEntityId(payload?.assignment?.standard?._id || payload?.assignment?.standard),
                });
            }
        } catch (error) {
            // The review already saved; keep the last good table rather than flashing an error.
        }
    };

    const handleReleaseAssessmentResults = async () => {
        if (!assessmentGradebookAssignmentId) return;
        const isManualRelease =
            assessmentGradebookData?.assignment?.assessmentConfig?.resultsVisibility ===
            'manual_release';
        if (!isManualRelease) {
            toast(t('standardAssign:toasts.resultsAlreadyVisibleImmediately'));
            return;
        }
        const submittedCount = Number(assessmentGradebookData?.summary?.submitted || 0);
        if (submittedCount <= 0) {
            toast(t('standardAssign:toasts.noSubmittedPendingRelease'));
            return;
        }
        if (
            !window.confirm(t('standardAssign:confirm.releaseSubmittedResults', { count: submittedCount }))
        ) {
            return;
        }
        setReleasingAssessmentResults(true);
        try {
            const response = await api.post(
                `/practice/assessment/${assessmentGradebookAssignmentId}/release`
            );
            toast.success(response?.data?.message || t('standardAssign:toasts.assessmentResultsReleased'));
            await loadAssessmentGradebook(assessmentGradebookAssignmentId);
        } catch (error) {
            toast.error(
                error?.response?.data?.message || t('standardAssign:toasts.failedToReleaseAssessmentResults')
            );
        } finally {
            setReleasingAssessmentResults(false);
        }
    };

    const handleScoreOverride = async (studentId, score) => {
        if (!assessmentGradebookData?.assignment) return;
        const { standard, class: cls, subject, academicYear: assignAY, semester } = assessmentGradebookData.assignment;
        try {
            await api.put('/practice/sb-gradebook/manual-score', {
                studentId,
                standardId: standard?._id,
                classId: cls?._id,
                subjectId: subject?._id,
                score,
                academicYear: assignAY || academicYear,
                semester: semester || selectedSemester || null
            });
            // Update local state immediately
            setAssessmentGradebookData(prev => {
                if (!prev) return prev;
                const updatedRows = prev.rows.map(row => {
                    if ((row.student?._id || row.student?.studentId) !== studentId) return row;
                    return { ...row, scale4: score, isManualEntry: score != null };
                });
                return { ...prev, rows: updatedRows };
            });
            toast.success(score != null ? t('standardAssign:toasts.scoreOverridden', { defaultValue: 'Score updated' }) : t('standardAssign:toasts.scoreCleared', { defaultValue: 'Score cleared' }));
        } catch (error) {
            toast.error(error?.response?.data?.message || t('standardAssign:toasts.scoreOverrideFailed', { defaultValue: 'Failed to update score' }));
        }
    };

    const loadQuestionPool = async (assignmentId) => {
        setQuestionPoolLoading(true);
        setQuestionPoolError('');
        setQuestionPoolData(null);
        try {
            const response = await api.get(`/standard-assignments/${assignmentId}/question-pool`);
            setQuestionPoolData(response?.data?.data || null);
        } catch (error) {
            setQuestionPoolError(
                error?.response?.data?.message || t('standardAssign:error.unableToLoadQuestionPool')
            );
        } finally {
            setQuestionPoolLoading(false);
        }
    };

    const handleManageQuestionPool = async (assignmentId) => {
        setQuestionPoolAssignmentId(assignmentId);
        setShowQuestionPoolModal(true);
        await loadQuestionPool(assignmentId);
    };

    const closeQuestionPoolModal = () => {
        setShowQuestionPoolModal(false);
        setQuestionPoolAssignmentId(null);
        setQuestionPoolData(null);
        setQuestionPoolError('');
        setSavingQuestionPool(false);
        setRegeneratingQuestionIndex(null);
    };

    const retryQuestionPoolLoad = () => {
        if (!questionPoolAssignmentId) return;
        loadQuestionPool(questionPoolAssignmentId);
    };

    const handleSaveQuestionPool = async (questions, changeSummary = '') => {
        if (!questionPoolAssignmentId) return;
        setSavingQuestionPool(true);
        try {
            const response = await api.put(
                `/standard-assignments/${questionPoolAssignmentId}/question-pool`,
                { questions, changeSummary }
            );
            toast.success(response?.data?.message || t('standardAssign:toasts.questionPoolSaved'));
            await loadQuestionPool(questionPoolAssignmentId);
            dispatch(fetchAssignments({ academicYear, semester: selectedSemester }));
        } catch (error) {
            toast.error(error?.response?.data?.message || t('standardAssign:toasts.failedToSaveQuestionPool'));
        } finally {
            setSavingQuestionPool(false);
        }
    };

    const handleRegenerateQuestionPoolQuestion = async ({
        questionIndex,
        questionType,
        difficulty,
        grammarLevel
    }) => {
        if (!questionPoolAssignmentId) return;
        setRegeneratingQuestionIndex(questionIndex);
        try {
            const response = await api.post(
                `/standard-assignments/${questionPoolAssignmentId}/question-pool/regenerate`,
                {
                    questionIndex,
                    questionType,
                    difficulty,
                    grammarLevel
                }
            );
            toast.success(
                response?.data?.message ||
                    t('standardAssign:toasts.questionRegenerated', {
                        defaultValue: 'Question regenerated successfully'
                    })
            );
            await loadQuestionPool(questionPoolAssignmentId);
            dispatch(fetchAssignments({ academicYear, semester: selectedSemester }));
        } catch (error) {
            toast.error(
                error?.response?.data?.message ||
                    t('standardAssign:toasts.failedToRegenerateQuestion', {
                        defaultValue: 'Failed to regenerate question'
                    })
            );
        } finally {
            setRegeneratingQuestionIndex(null);
        }
    };

    const runQuestionPoolAction = async (assignmentId, action) => {
        setPoolActionLoadingId(assignmentId);
        try {
            const response = await api.post(
                `/standard-assignments/${assignmentId}/question-pool/${action}`
            );
            toast.success(response?.data?.message || t('standardAssign:toasts.questionPoolUpdated'));
            if (questionPoolAssignmentId === assignmentId) {
                await loadQuestionPool(assignmentId);
            }
            dispatch(fetchAssignments({ academicYear, semester: selectedSemester }));
        } catch (error) {
            toast.error(
                error?.response?.data?.message || t('standardAssign:toasts.failedToUpdateQuestionPool')
            );
            // The editor marks the questions that stopped the publishing.
            if (error?.response?.data?.code === 'POOL_HAS_FILLER') handleManageQuestionPool(assignmentId);
        } finally {
            setPoolActionLoadingId(null);
        }
    };

    const handleReviewQuestionPool = async (assignmentId) =>
        runQuestionPoolAction(assignmentId, 'review');
    const handleApproveQuestionPool = async (assignmentId) =>
        runQuestionPoolAction(assignmentId, 'approve');
    const handlePublishQuestionPool = async (assignmentOrId) => {
        const assignmentId = typeof assignmentOrId === 'string'
            ? assignmentOrId
            : assignmentOrId?._id;
        const initialStatus = String(
            typeof assignmentOrId === 'string'
                ? ''
                : (assignmentOrId?.questionWorkflow?.status || '')
        ).toLowerCase();

        if (!assignmentId) return;

        // Fallback for call sites that only pass assignment id.
        if (!initialStatus) {
            await runQuestionPoolAction(assignmentId, 'publish');
            return;
        }

        if (initialStatus === 'published') {
            toast.success(t('standardAssign:toasts.questionPoolUpdated'));
            return;
        }

        setPoolActionLoadingId(assignmentId);
        try {
            const requiresApproval =
                typeof assignmentOrId === 'string' ||
                assignmentOrId?.questionWorkflow?.requireApprovalBeforeStudentAccess === true;
            // Review/approve only exist for assignments with the approval workflow (assessments).
            let status = requiresApproval ? initialStatus : 'approved';

            if (status === 'draft') {
                await api.post(`/standard-assignments/${assignmentId}/question-pool/review`);
                status = 'reviewed';
            }
            if (status === 'reviewed') {
                await api.post(`/standard-assignments/${assignmentId}/question-pool/approve`);
                status = 'approved';
            }
            if (status === 'approved') {
                await api.post(`/standard-assignments/${assignmentId}/question-pool/publish`);
            }

            toast.success(t('standardAssign:toasts.questionPoolUpdated'));
            if (questionPoolAssignmentId === assignmentId) {
                await loadQuestionPool(assignmentId);
            }
            dispatch(fetchAssignments({ academicYear, semester: selectedSemester }));
        } catch (error) {
            toast.error(
                error?.response?.data?.message || t('standardAssign:toasts.failedToUpdateQuestionPool')
            );
            // The editor marks the questions that stopped the publishing.
            if (error?.response?.data?.code === 'POOL_HAS_FILLER') handleManageQuestionPool(assignmentId);
        } finally {
            setPoolActionLoadingId(null);
        }
    };

    return {
        standards,
        assignments,
        filteredAssignments,
        filters,
        handleFilterChange,
        filterOptions,
        assignmentProgress,
        assignmentProgressLoading,
        loading,
        standardsError,
        subjects,
        user,
        academicYear,
        selectedSemester,
        showAssignModal,
        showProgressModal,
        progressAssignmentId,
        showAssessmentGradebookModal,
        assessmentGradebookAssignmentId,
        assessmentGradebookLoading,
        assessmentGradebookError,
        assessmentGradebookData,
        assessmentStandardAverageLoading,
        assessmentStandardAverageError,
        assessmentStandardAverageData,
        releasingAssessmentResults,
        showQuestionPoolModal,
        questionPoolAssignmentId,
        questionPoolLoading,
        questionPoolError,
        questionPoolData,
        savingQuestionPool,
        regeneratingQuestionIndex,
        classes,
        gradebookCategories,
        students,
        submitting,
        editingAssignmentId,
        formData,
        setFormData,
        showAdvanced,
        setShowAdvanced,
        confirmDiscardMessage,
        draftStatus: draft.status,
        draftSavedAt: draft.lastSavedAt,
        draftOmittedImportedQuestions: draft.omittedImportedQuestions,
        pendingDraft: draft.pendingDraft,
        handleResumeDraft,
        handleDiscardDraft,
        poolActionLoadingId,
        isAdmin,
        isTeacher,
        canApproveQuestionPool,
        selectedClass,
        classSubjects,
        subjectOptions,
        availableStandards,
        selectedStandard,
        openCreateModal,
        closeAssignModal,
        handleClassChange,
        handleEdit,
        handleAssign,
        handleDelete,
        handleViewProgress,
        closeProgressModal,
        retryProgressLoad,
        handleViewAssessmentGradebook,
        closeAssessmentGradebookModal,
        retryAssessmentGradebookLoad,
        refreshAssessmentGradebook,
        handleReleaseAssessmentResults,
        handleScoreOverride,
        handleManageQuestionPool,
        closeQuestionPoolModal,
        retryQuestionPoolLoad,
        handleSaveQuestionPool,
        handleRegenerateQuestionPoolQuestion,
        handleReviewQuestionPool,
        handleApproveQuestionPool,
        handlePublishQuestionPool,
        getEntityId,
        getMasteryColor,
        getProgressStatusDisplay,
        getStandardDescription,
        getStandardOptionLabel
    };
};

export default useStandardAssignPageData;
