const StandardAssignKindPicker = ({
    t,
    formData,
    setFormData,
    selectedClass,
    showAdvanced,
    setShowAdvanced,
    grammarOnly = false
}) => {
    if (grammarOnly) return null;

    const isGeneralTest = Boolean(formData.generalTest);

    const chooseStandard = () => {
        if (!isGeneralTest) return;
        setFormData({
            ...formData,
            generalTest: false,
            standardId: ''
        });
    };

    const chooseGeneralTest = () => {
        if (isGeneralTest) return;
        const defaultTitle = [
            t('standardAssign:form.generalTest.defaultTitle'),
            selectedClass?.name
        ].filter(Boolean).join(' - ');
        setFormData({
            ...formData,
            generalTest: true,
            standardId: '',
            title: String(formData.title || '').trim()
                ? formData.title
                : defaultTitle,
            practiceConfig: {
                ...formData.practiceConfig,
                sessionType: 'assessment'
            }
        });
        if (!showAdvanced) setShowAdvanced(true);
    };

    return (
        <section className="assign-step-section assign-kind-section">
            <h4>{t('standardAssign:form.sections.kind')}</h4>
            <div className="assign-kind-grid" role="radiogroup" aria-label={t('standardAssign:form.sections.kind')}>
                <button
                    type="button"
                    role="radio"
                    aria-checked={!isGeneralTest}
                    className={`assign-kind-card ${isGeneralTest ? '' : 'is-selected'}`}
                    onClick={chooseStandard}
                >
                    <span className="assign-kind-card__title">
                        {t('standardAssign:form.kind.standardsTitle')}
                    </span>
                    <span className="assign-kind-card__description">
                        {t('standardAssign:form.kind.standardsDescription')}
                    </span>
                </button>
                <button
                    type="button"
                    role="radio"
                    aria-checked={isGeneralTest}
                    className={`assign-kind-card ${isGeneralTest ? 'is-selected' : ''}`}
                    onClick={chooseGeneralTest}
                >
                    <span className="assign-kind-card__title">
                        {t('standardAssign:form.kind.generalTitle')}
                    </span>
                    <span className="assign-kind-card__description">
                        {t('standardAssign:form.kind.generalDescription')}
                    </span>
                </button>
            </div>
        </section>
    );
};

export default StandardAssignKindPicker;