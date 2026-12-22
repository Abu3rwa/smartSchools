import { canUseAutomaticTitle } from '../../utils/standardAssignPagePresentation';

const StandardAssignStepCoreSetup = ({
    t,
    formData,
    setFormData,
    selectedClass,
    getStandardOptionLabel,
    getStandardDescription,
    selectedStandard,
    classes,
    handleClassChange,
    subjectOptions,
    subjects,
    isTeacher,
    classSubjects,
    getEntityId,
    standardPickerRef,
    isStandardMenuOpen,
    setIsStandardMenuOpen,
    standardSearch,
    setStandardSearch,
    filteredStandardOptions,
    selectedStandardLabel,
    isArabicOrIslamicSubjectName,
    grammarOnly = false,
    isEditing = false,
    errors = {}
}) => {
    const automaticTitle = !isEditing && canUseAutomaticTitle({ formData, grammarOnly });
    const renderError = (key) => (
        errors[key] ? <p className="assign-field-error" role="alert">{errors[key]}</p> : null
    );

    return (
    <section className="assign-step-section">
        <h4>{t('standardAssign:form.sections.what')}</h4>

        <div className="form-row">
            <div className="form-group">
                <label>{t('standardAssign:form.labels.classRequired')}</label>
                <select
                    value={formData.classId}
                    onChange={(event) => handleClassChange(event.target.value)}
                    data-field="classId"
                    aria-invalid={Boolean(errors.classId)}
                    required
                >
                    <option value="">{t('standardAssign:form.options.selectClass')}</option>
                    {classes.map((schoolClass) => (
                        <option key={schoolClass._id} value={schoolClass._id}>
                            {schoolClass.name}
                        </option>
                    ))}
                </select>
                {renderError('classId')}
            </div>
            <div className="form-group">
                <label>{t('standardAssign:form.labels.subjectRequired')}</label>
                <select
                    value={formData.subjectId}
                    onChange={(event) => {
                        const nextSubjectId = event.target.value;
                        const subjectEntry = subjectOptions.find(
                            (item) => getEntityId(item) === nextSubjectId
                        );
                        const fallbackSubject = subjects.find(
                            (item) => getEntityId(item) === nextSubjectId
                        );
                        const selectedSubjectName =
                            subjectEntry?.name || fallbackSubject?.name || '';
                        const nextAiLanguages =
                            isArabicOrIslamicSubjectName(selectedSubjectName) &&
                            (
                                !Array.isArray(formData.aiLanguages) ||
                                formData.aiLanguages.length === 0 ||
                                (
                                    formData.aiLanguages.length === 1 &&
                                    String(formData.aiLanguages[0]).toLowerCase() === 'en'
                                )
                            )
                                ? ['ar']
                                : formData.aiLanguages;
                        setFormData({
                            ...formData,
                            subjectId: nextSubjectId,
                            standardId: '',
                            aiLanguages: nextAiLanguages
                        });
                    }}
                    disabled={!formData.classId || subjectOptions.length === 0}
                    data-field="subjectId"
                    aria-invalid={Boolean(errors.subjectId)}
                    required
                >
                    <option value="">{t('standardAssign:form.options.selectSubject')}</option>
                    {subjectOptions.map((subject) => {
                        const subjectId = getEntityId(subject);
                        const subjectName =
                            subject?.name ||
                            subjects.find((item) => getEntityId(item) === subjectId)?.name ||
                            t('standardAssign:common.subject');
                        return (
                            <option key={subjectId} value={subjectId}>
                                {subjectName}
                            </option>
                        );
                    })}
                </select>
                {!selectedClass && isTeacher && (
                    <small className="text-muted">
                        {t('standardAssign:form.hints.selectClassForSubjects')}
                    </small>
                )}
                {selectedClass && isTeacher && classSubjects.length === 0 && subjectOptions.length === 0 && (
                    <small className="text-danger">
                        {t('standardAssign:form.hints.noSubjectsMapped')}
                    </small>
                )}
                {renderError('subjectId')}
            </div>
        </div>

        {!grammarOnly && (
            <div className="form-group">
                <label>
                    {formData.generalTest
                        ? t('standardAssign:form.labels.standardOptional')
                        : t('standardAssign:form.labels.standardRequired')}
                </label>
                {formData.generalTest ? (
                    <div className="assign-general-test">
                        <div className="assign-general-test-copy">
                            <strong>{t('standardAssign:form.generalTest.title')}</strong>
                            <small className="text-muted">
                                {t('standardAssign:form.generalTest.hint')}
                            </small>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="standard-picker" ref={standardPickerRef}>
                            <button
                                type="button"
                                className="standard-picker-trigger"
                                onClick={() => {
                                    if (!formData.classId || !formData.subjectId) return;
                                    setIsStandardMenuOpen((previous) => !previous);
                                }}
                                disabled={!formData.classId || !formData.subjectId}
                                aria-haspopup="listbox"
                                aria-expanded={isStandardMenuOpen}
                                data-field="standardId"
                                aria-invalid={Boolean(errors.standardId)}
                            >
                                <span
                                    className={`standard-picker-trigger-text ${
                                        formData.standardId ? '' : 'is-placeholder'
                                    }`}
                                >
                                    {formData.standardId
                                        ? selectedStandardLabel
                                        : t('standardAssign:form.options.selectStandard')}
                                </span>
                            </button>

                            {isStandardMenuOpen && (
                                <div className="standard-picker-menu" role="listbox">
                                    <div className="standard-picker-search-wrap">
                                        <input
                                            type="text"
                                            className="standard-picker-search"
                                            value={standardSearch}
                                            onChange={(event) => setStandardSearch(event.target.value)}
                                            placeholder={t('standardAssign:form.placeholders.searchStandard', {
                                                defaultValue: 'Search standards...'
                                            })}
                                            autoFocus
                                            onKeyDown={(event) => {
                                                if (event.key === 'Escape') {
                                                    setIsStandardMenuOpen(false);
                                                }
                                            }}
                                        />
                                    </div>

                                    <div className="standard-picker-options">
                                        {filteredStandardOptions.length === 0 ? (
                                            <div className="standard-picker-empty">
                                                {t('standardAssign:form.hints.noMatchingStandards', {
                                                    defaultValue: 'No standards match your search.'
                                                })}
                                            </div>
                                        ) : (
                                            filteredStandardOptions.map((standard) => {
                                                const isSelected = String(formData.standardId) === String(standard._id);
                                                return (
                                                    <button
                                                        key={standard._id}
                                                        type="button"
                                                        role="option"
                                                        aria-selected={isSelected}
                                                        className={`standard-picker-option ${isSelected ? 'is-selected' : ''}`}
                                                        onClick={() => {
                                                            setFormData({
                                                                ...formData,
                                                                standardId: standard._id,
                                                                title: getStandardOptionLabel(standard)
                                                            });
                                                            setIsStandardMenuOpen(false);
                                                        }}
                                                    >
                                                        <span className="standard-picker-option-label">
                                                            {getStandardOptionLabel(standard)}
                                                        </span>
                                                        <span className="standard-picker-option-meta">
                                                            {getStandardDescription(standard)}
                                                        </span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                        {formData.standardId && (
                            <small
                                className="text-muted assign-inline-hint assign-standard-description"
                                title={getStandardDescription(selectedStandard)}
                            >
                                {getStandardDescription(selectedStandard)}
                            </small>
                        )}
                    </>
                )}
                {renderError('standardId')}
            </div>
        )}

        <div className="form-group">
            <label>
                {t(automaticTitle
                    ? 'standardAssign:form.labels.assignmentNameOptional'
                    : 'standardAssign:form.labels.assignmentNameRequired')}
            </label>
            <input
                type="text"
                value={formData.title}
                onChange={(event) =>
                    setFormData({ ...formData, title: event.target.value })
                }
                placeholder={t(automaticTitle
                    ? 'standardAssign:form.placeholders.automaticName'
                    : 'standardAssign:form.placeholders.assignmentName')}
                data-field="title"
                aria-invalid={Boolean(errors.title)}
                required={!automaticTitle}
            />
            {renderError('title')}
        </div>
    </section>
    );
};

export default StandardAssignStepCoreSetup;
