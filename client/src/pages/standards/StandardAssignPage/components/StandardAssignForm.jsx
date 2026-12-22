import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    AI_STANDARD_LANGUAGE_OPTIONS,
    DEFAULT_PRACTICE_CONFIG,
    DEFAULT_ASSESSMENT_CONFIG,
    createInitialFormData
} from '../constants';
import { isArabicOrIslamicSubjectName } from './standardAssignForm/standardAssignFormUtils';
import StandardAssignKindPicker from './standardAssignForm/StandardAssignKindPicker';
import StandardAssignStepCoreSetup from './standardAssignForm/StandardAssignStepCoreSetup';
import StandardAssignStepAudience from './standardAssignForm/StandardAssignStepAudience';
import StandardAssignStepRules from './standardAssignForm/StandardAssignStepRules';
import { canUseAutomaticTitle } from '../utils/standardAssignPagePresentation';
import { isFreshlySaved } from '../utils/standardAssignDraft';
import { formatRelativeTime } from '../../../../utils/relativeTime';

const MORE_FIELDS = new Set(['importedQuestions', 'grammarLevels', 'timing', 'passMarks']);
const FIELD_ORDER = [
    'classId',
    'subjectId',
    'standardId',
    'title',
    'students',
    'importedQuestions',
    'grammarLevels',
    'timing',
    'passMarks'
];

const setsEqual = (left = [], right = []) => {
    if (left.length !== right.length) return false;
    return left.every((value) => right.includes(value));
};

const parseNumber = (value) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
};

const StandardAssignForm = ({
    formData,
    setFormData,
    selectedClass,
    availableStandards,
    getStandardOptionLabel,
    getStandardDescription,
    selectedStandard,
    classes,
    gradebookCategories = [],
    handleClassChange,
    subjectOptions,
    subjects,
    isTeacher,
    classSubjects,
    students,
    showAdvanced,
    setShowAdvanced,
    getEntityId,
    grammarOnly = false,
    isEditing = false,
    onSubmit,
    onClose,
    submitting = false,
    submitLabel,
    submitBusyLabel,
    draftStatus = 'idle',
    draftSavedAt = null,
    draftOmittedImportedQuestions = false,
    pendingDraft = null,
    onResumeDraft,
    onDiscardDraft
}) => {
    const { t, i18n } = useTranslation(['standardAssign']);
    const locale = i18n.resolvedLanguage === 'ar' ? 'ar' : undefined;
    const relativeLocale = i18n.resolvedLanguage === 'ar' ? 'ar' : 'en-GB';

    const formatQuestionType = (type) =>
        t(`standardAssign:questionTypes.${type}`, {
            defaultValue: type
                .split('_')
                .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                .join(' ')
        });

    const [studentScope, setStudentScope] = useState(
        Array.isArray(formData.students) && formData.students.length > 0 ? 'specific' : 'whole'
    );
    const [studentSearch, setStudentSearch] = useState('');
    const [standardSearch, setStandardSearch] = useState('');
    const [isStandardMenuOpen, setIsStandardMenuOpen] = useState(false);
    const [submitAttempted, setSubmitAttempted] = useState(false);
    const standardPickerRef = useRef(null);
    const bodyRef = useRef(null);
    const isGeneralTest = Boolean(formData.generalTest);

    const selectedStudents = Array.isArray(formData.students) ? formData.students : [];
    const selectedAiLanguages = Array.isArray(formData.aiLanguages)
        ? formData.aiLanguages.filter(Boolean).slice(0, 2)
        : ['en'];
    const selectedGrammarLevels = Array.isArray(formData.practiceConfig?.grammarLevels)
        ? formData.practiceConfig.grammarLevels.filter(Boolean)
        : [];
    const primaryAiLanguage = selectedAiLanguages[0] || 'en';
    const secondaryAiLanguage = selectedAiLanguages[1] || '';
    const isGradedKind = isGeneralTest || grammarOnly ||
        formData.practiceConfig.sessionType === 'assessment';

    const applyAiLanguages = (primary, secondary = '') => {
        const next = [primary, secondary].filter(Boolean);
        const deduped = Array.from(new Set(next)).slice(0, 2);
        setFormData({
            ...formData,
            aiLanguages: deduped.length > 0 ? deduped : ['en']
        });
    };

    useEffect(() => {
        setStudentSearch('');
        setStudentScope(selectedStudents.length > 0 ? 'specific' : 'whole');
    }, [formData.classId]);

    useEffect(() => {
        setIsStandardMenuOpen(false);
        setStandardSearch('');
    }, [formData.classId, formData.subjectId]);

    useEffect(() => {
        if (!isStandardMenuOpen) return undefined;

        const handleDocumentMouseDown = (event) => {
            if (!standardPickerRef.current?.contains(event.target)) {
                setIsStandardMenuOpen(false);
            }
        };

        document.addEventListener('mousedown', handleDocumentMouseDown);
        return () => {
            document.removeEventListener('mousedown', handleDocumentMouseDown);
        };
    }, [isStandardMenuOpen]);

    const visibleStudents = useMemo(() => {
        const query = studentSearch.trim().toLowerCase();
        if (!query) return students;

        return students.filter((student) => {
            const fullName = `${student.firstName || ''} ${student.lastName || ''}`
                .trim()
                .toLowerCase();
            const studentId = String(student.studentId || '').toLowerCase();
            return fullName.includes(query) || studentId.includes(query);
        });
    }, [students, studentSearch]);

    const studentMap = useMemo(() => {
        return students.reduce((accumulator, student) => {
            accumulator[student._id] = student;
            return accumulator;
        }, {});
    }, [students]);

    const selectedStudentsWithInfo = selectedStudents
        .map((studentId) => studentMap[studentId])
        .filter(Boolean);

    const selectedSubjectName = useMemo(() => {
        const inSubjectOptions = subjectOptions.find(
            (subject) => getEntityId(subject) === formData.subjectId
        );
        if (inSubjectOptions?.name) return inSubjectOptions.name;

        const inAllSubjects = subjects.find((subject) => getEntityId(subject) === formData.subjectId);
        return inAllSubjects?.name || t('standardAssign:common.notSelected');
    }, [subjectOptions, subjects, formData.subjectId, getEntityId, t]);

    const selectedStandardLabel = useMemo(() => {
        const standard = availableStandards.find((item) => item._id === formData.standardId);
        if (!standard) return t('standardAssign:common.notSelected');
        return getStandardOptionLabel(standard);
    }, [availableStandards, formData.standardId, getStandardOptionLabel, t]);

    const filteredStandardOptions = useMemo(() => {
        const query = standardSearch.trim().toLowerCase();
        if (!query) return availableStandards;

        return availableStandards.filter((standard) => {
            const optionLabel = String(getStandardOptionLabel(standard) || '').toLowerCase();
            const description = String(getStandardDescription(standard) || '').toLowerCase();
            const code = String(standard?.code || '').toLowerCase();

            return (
                optionLabel.includes(query) ||
                description.includes(query) ||
                code.includes(query)
            );
        });
    }, [availableStandards, standardSearch, getStandardOptionLabel, getStandardDescription]);

    const toggleStudent = (studentId) => {
        const alreadySelected = selectedStudents.includes(studentId);
        const nextStudents = alreadySelected
            ? selectedStudents.filter((id) => id !== studentId)
            : [...selectedStudents, studentId];
        setFormData({ ...formData, students: nextStudents });
    };

    const setWholeClassScope = () => {
        setStudentScope('whole');
        if (selectedStudents.length > 0) {
            setFormData({ ...formData, students: [] });
        }
    };

    const selectAllVisibleStudents = () => {
        const visibleIds = visibleStudents.map((student) => student._id);
        const merged = Array.from(new Set([...selectedStudents, ...visibleIds]));
        setFormData({ ...formData, students: merged });
    };

    const clearSelectedStudents = () => {
        setFormData({ ...formData, students: [] });
    };

    const importedCount = Array.isArray(formData.importedQuestions)
        ? formData.importedQuestions.length
        : 0;

    const importContext = useMemo(() => {
        const standard = availableStandards.find((item) => item._id === formData.standardId);
        return {
            subject: selectedSubjectName,
            grade: selectedClass?.grade || selectedClass?.name,
            standardCode: isGeneralTest ? '' : standard?.code,
            standardName: isGeneralTest
                ? t('standardAssign:form.generalTest.summaryLabel')
                : (standard ? getStandardDescription(standard) : ''),
            count: Number(formData.preGeneratedQuestionCount) || 10
        };
    }, [
        availableStandards,
        formData.standardId,
        formData.preGeneratedQuestionCount,
        selectedSubjectName,
        selectedClass?.grade,
        selectedClass?.name,
        getStandardDescription,
        isGeneralTest,
        t
    ]);

    const customSettingsCount = useMemo(() => {
        const practice = formData.practiceConfig || {};
        const assessment = formData.assessmentConfig || {};
        const initial = createInitialFormData();
        let count = 0;

        if (String(practice.questionLimit ?? '') !== String(DEFAULT_PRACTICE_CONFIG.questionLimit ?? '')) count += 1;
        if (String(practice.timeLimitSeconds ?? '') !== String(DEFAULT_PRACTICE_CONFIG.timeLimitSeconds ?? '')) count += 1;
        if (String(formData.preGeneratedQuestionCount ?? '') !== String(initial.preGeneratedQuestionCount)) count += 1;
        if (!setsEqual(practice.allowedQuestionTypes || [], DEFAULT_PRACTICE_CONFIG.allowedQuestionTypes)) count += 1;
        if (!setsEqual(practice.allowedDifficulties || [], DEFAULT_PRACTICE_CONFIG.allowedDifficulties)) count += 1;
        if (practice.lockStudentOptions) count += 1;
        if (practice.availability?.startAt || practice.availability?.endAt) count += 1;

        if (isGradedKind) {
            if (String(assessment.maxMarks ?? '') !== String(DEFAULT_ASSESSMENT_CONFIG.maxMarks)) count += 1;
            if (String(assessment.passMarks ?? '') !== String(DEFAULT_ASSESSMENT_CONFIG.passMarks)) count += 1;
            if (assessment.resultsVisibility !== DEFAULT_ASSESSMENT_CONFIG.resultsVisibility) count += 1;
            if (assessment.resultsReleaseAt) count += 1;
        }

        return count;
    }, [formData, isGradedKind]);

    const scrollToField = (field) => {
        const container = bodyRef.current;
        if (!container) return;
        const node = container.querySelector(`[data-field="${field}"]`);
        if (!node) return;
        node.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusable = node.matches('input, select, textarea, button')
            ? node
            : node.querySelector('input, select, textarea, button');
        if (focusable) focusable.focus({ preventScroll: true });
    };

    const collectErrors = () => {
        const nextErrors = {};

        if (!formData.classId) {
            nextErrors.classId = t('standardAssign:form.validation.classRequired');
        }

        if (!formData.subjectId) {
            nextErrors.subjectId = t('standardAssign:form.validation.subjectRequired');
        } else if (
            subjectOptions.length === 0 ||
            !subjectOptions.some(
                (subject) => getEntityId(subject) === getEntityId(formData.subjectId)
            )
        ) {
            nextErrors.subjectId = isTeacher && subjectOptions.length === 0
                ? t('standardAssign:form.hints.noSubjectsMapped')
                : t('standardAssign:form.validation.subjectUnavailable');
        }

        const needsStandard = !grammarOnly && !isGeneralTest;
        if (needsStandard && !formData.standardId) {
            nextErrors.standardId = t('standardAssign:form.validation.standardRequired');
        }

        if (!String(formData.title || '').trim() && (isEditing || !canUseAutomaticTitle({ formData, grammarOnly }))) {
            nextErrors.title = t('standardAssign:form.validation.titleRequired');
        }

        if (
            !isGeneralTest &&
            studentScope === 'specific' &&
            selectedStudents.length === 0
        ) {
            nextErrors.students = t('standardAssign:form.validation.studentsRequired');
        }

        if (isGeneralTest && importedCount === 0) {
            nextErrors.importedQuestions = t(
                'standardAssign:form.validation.importedQuestionsRequired'
            );
        }

        if (
            Boolean(formData.practiceConfig.enableGrammarLeveling) &&
            selectedGrammarLevels.length === 0
        ) {
            nextErrors.grammarLevels = t('standardAssign:form.validation.grammarLevelRequired');
        }

        const startAtRaw = formData.practiceConfig.availability?.startAt || '';
        const endAtRaw = formData.practiceConfig.availability?.endAt || '';
        const startAt = startAtRaw ? new Date(startAtRaw) : null;
        const endAt = endAtRaw ? new Date(endAtRaw) : null;
        if (startAt && endAt && endAt.getTime() < startAt.getTime()) {
            nextErrors.timing = t('standardAssign:form.validation.endAfterStart');
        }

        if (isGradedKind) {
            const maxMarks = parseNumber(formData.assessmentConfig.maxMarks);
            const passMarks = parseNumber(formData.assessmentConfig.passMarks);
            if (maxMarks !== null && passMarks !== null && passMarks > maxMarks) {
                nextErrors.passMarks = t('standardAssign:form.validation.passMarksTooHigh');
            }
        }

        return nextErrors;
    };

    const errors = submitAttempted ? collectErrors() : {};

    const handleSubmit = (event) => {
        event.preventDefault();
        if (submitting) return;

        // Validate on the first submit too, not only after submitAttempted flips.
        const nextErrors = collectErrors();
        setSubmitAttempted(true);
        const firstInvalid = FIELD_ORDER.find((field) => nextErrors[field]);
        if (firstInvalid) {
            if (MORE_FIELDS.has(firstInvalid)) {
                if (!showAdvanced) setShowAdvanced(true);
                window.setTimeout(() => scrollToField(firstInvalid), 80);
            } else {
                scrollToField(firstInvalid);
            }
            return;
        }

        onSubmit(event);
    };

    const handleModeChange = (mode) => {
        setFormData({
            ...formData,
            practiceConfig: {
                ...formData.practiceConfig,
                sessionType: mode
            }
        });
        if (mode === 'assessment' && !showAdvanced) {
            setShowAdvanced(true);
        }
    };

    const isJustSaved = isFreshlySaved(draftSavedAt);
    let draftLabel = '';
    if (!isEditing) {
        if (draftStatus === 'saving') {
            draftLabel = t('standardAssign:form.draft.saving');
        } else if (draftStatus === 'saved') {
            draftLabel = isJustSaved
                ? t('standardAssign:form.draft.savedJustNow')
                : t('standardAssign:form.draft.saved', {
                    time: formatRelativeTime(draftSavedAt, relativeLocale)
                });
        } else if (draftStatus === 'unavailable') {
            draftLabel = t('standardAssign:form.draft.unavailable');
        }
    }

    const pendingDraftTime = pendingDraft?.savedAt
        ? new Date(pendingDraft.savedAt).toLocaleString(locale === 'ar' ? 'ar' : 'en-GB', {
            dateStyle: 'medium',
            timeStyle: 'short'
        })
        : '';

    return (
        <form className="standard-assign-form" onSubmit={handleSubmit} noValidate>
            <div className="modal-body standard-assign-form-body" ref={bodyRef}>
                {pendingDraft ? (
                    <div className="assign-draft-banner" role="status">
                        <span>
                            {t('standardAssign:form.draft.banner', {
                                time: pendingDraftTime
                            })}
                        </span>
                        <span className="assign-draft-banner__actions">
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={onResumeDraft}
                            >
                                {t('standardAssign:form.draft.resume')}
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={onDiscardDraft}
                            >
                                {t('standardAssign:form.draft.discard')}
                            </button>
                        </span>
                    </div>
                ) : null}

                <StandardAssignKindPicker
                    t={t}
                    formData={formData}
                    setFormData={setFormData}
                    selectedClass={selectedClass}
                    showAdvanced={showAdvanced}
                    setShowAdvanced={setShowAdvanced}
                    grammarOnly={grammarOnly}
                />

                <StandardAssignStepCoreSetup
                    t={t}
                    isEditing={isEditing}
                    formData={formData}
                    setFormData={setFormData}
                    selectedClass={selectedClass}
                    getStandardOptionLabel={getStandardOptionLabel}
                    getStandardDescription={getStandardDescription}
                    selectedStandard={selectedStandard}
                    classes={classes}
                    handleClassChange={handleClassChange}
                    subjectOptions={subjectOptions}
                    subjects={subjects}
                    isTeacher={isTeacher}
                    classSubjects={classSubjects}
                    getEntityId={getEntityId}
                    standardPickerRef={standardPickerRef}
                    isStandardMenuOpen={isStandardMenuOpen}
                    setIsStandardMenuOpen={setIsStandardMenuOpen}
                    standardSearch={standardSearch}
                    setStandardSearch={setStandardSearch}
                    filteredStandardOptions={filteredStandardOptions}
                    selectedStandardLabel={selectedStandardLabel}
                    isArabicOrIslamicSubjectName={isArabicOrIslamicSubjectName}
                    grammarOnly={grammarOnly}
                    errors={errors}
                />

                <section className="assign-step-section">
                    <h4>{t('standardAssign:form.sections.mode')}</h4>
                    {grammarOnly || isGeneralTest ? (
                        <p className="assign-mode-readonly">
                            <span className="assign-mode-readonly__label">
                                {t('standardAssign:form.labels.assignmentModeRequired')}
                            </span>
                            <span className="assign-mode-readonly__value">
                                {t('standardAssign:form.options.gradedAssessmentSb')}
                            </span>
                        </p>
                    ) : (
                        <div
                            className="assign-mode-segment"
                            role="radiogroup"
                            aria-label={t('standardAssign:form.labels.assignmentModeRequired')}
                        >
                            <button
                                type="button"
                                role="radio"
                                aria-checked={formData.practiceConfig.sessionType !== 'assessment'}
                                className={`assign-mode-option ${
                                    formData.practiceConfig.sessionType !== 'assessment'
                                        ? 'is-selected'
                                        : ''
                                }`}
                                onClick={() => handleModeChange('practice')}
                            >
                                {t('standardAssign:form.options.practiceNotGraded')}
                            </button>
                            <button
                                type="button"
                                role="radio"
                                aria-checked={formData.practiceConfig.sessionType === 'assessment'}
                                className={`assign-mode-option ${
                                    formData.practiceConfig.sessionType === 'assessment'
                                        ? 'is-selected'
                                        : ''
                                }`}
                                onClick={() => handleModeChange('assessment')}
                            >
                                {t('standardAssign:form.options.gradedAssessmentSb')}
                            </button>
                        </div>
                    )}
                </section>

                <StandardAssignStepAudience
                    t={t}
                    formData={formData}
                    setFormData={setFormData}
                    students={students}
                    studentScope={studentScope}
                    setStudentScope={setStudentScope}
                    setWholeClassScope={setWholeClassScope}
                    studentSearch={studentSearch}
                    setStudentSearch={setStudentSearch}
                    visibleStudents={visibleStudents}
                    selectedStudents={selectedStudents}
                    selectedStudentsWithInfo={selectedStudentsWithInfo}
                    toggleStudent={toggleStudent}
                    selectAllVisibleStudents={selectAllVisibleStudents}
                    clearSelectedStudents={clearSelectedStudents}
                    generalTest={isGeneralTest}
                    errors={errors}
                />

                <section className="assign-step-section assign-more-section">
                    <button
                        type="button"
                        className="assign-more-toggle"
                        aria-expanded={Boolean(showAdvanced)}
                        onClick={() => setShowAdvanced(!showAdvanced)}
                    >
                        <span className="assign-more-toggle__label">
                            {t('standardAssign:form.sections.more')}
                        </span>
                        <span className="assign-more-toggle__summary">
                            {customSettingsCount > 0
                                ? t('standardAssign:form.more.customCount', {
                                    count: customSettingsCount
                                })
                                : t('standardAssign:form.more.defaultLine', {
                                    questions: formData.preGeneratedQuestionCount || 10
                                })}
                        </span>
                        <span className="assign-more-toggle__icon" aria-hidden="true">
                            {showAdvanced ? '−' : '+'}
                        </span>
                    </button>
                    {showAdvanced ? (
                        <div className="assign-more-panel">
                            <StandardAssignStepRules
                                t={t}
                                formData={formData}
                                setFormData={setFormData}
                                primaryAiLanguage={primaryAiLanguage}
                                secondaryAiLanguage={secondaryAiLanguage}
                                applyAiLanguages={applyAiLanguages}
                                formatQuestionType={formatQuestionType}
                                grammarOnly={grammarOnly}
                                isEditing={isEditing}
                                importContext={importContext}
                                gradebookCategories={gradebookCategories}
                                language={i18n.resolvedLanguage || 'en'}
                                errors={errors}
                            />
                        </div>
                    ) : null}
                </section>
            </div>

            <div className="modal-footer standard-assign-footer">
                <div className="standard-assign-footer__status">
                    {draftLabel ? <span>{draftLabel}</span> : null}
                    {draftOmittedImportedQuestions && !isEditing ? (
                        <small className="text-muted">
                            {t('standardAssign:form.draft.importedOmitted')}
                        </small>
                    ) : null}
                </div>
                <div className="standard-assign-footer__actions">
                    <button type="button" className="btn btn-secondary" onClick={onClose}>
                        {t('standardAssign:actions.cancel')}
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                        {submitting && submitBusyLabel ? submitBusyLabel : submitLabel}
                    </button>
                </div>
            </div>
        </form>
    );
};

export default StandardAssignForm;