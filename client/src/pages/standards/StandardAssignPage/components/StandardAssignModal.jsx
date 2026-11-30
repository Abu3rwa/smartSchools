import { useEffect, useRef } from 'react';
import StandardAssignForm from './StandardAssignForm';
import { useTranslation } from 'react-i18next';

const StandardAssignModal = ({
    showAssignModal,
    editingAssignmentId,
    onClose,
    onSubmit,
    submitting,
    formData,
    setFormData,
    selectedClass,
    availableStandards,
    getStandardOptionLabel,
    getStandardDescription,
    selectedStandard,
    classes,
    gradebookCategories,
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
    modalCreateTitle,
    modalEditTitle,
    submitCreateLabel,
    submitEditLabel,
    confirmDiscardMessage = '',
    draftStatus,
    draftSavedAt,
    draftOmittedImportedQuestions,
    pendingDraft,
    onResumeDraft,
    onDiscardDraft
}) => {
    const { t } = useTranslation(['standardAssign']);
    const dialogRef = useRef(null);
    const onCloseRef = useRef(onClose);
    const confirmDiscardRef = useRef(confirmDiscardMessage);
    const resolvedCreateTitle =
        modalCreateTitle || t('standardAssign:modal.assignStandardTitle');
    const resolvedEditTitle =
        modalEditTitle || t('standardAssign:modal.editAssignmentTitle');
    const resolvedCreateActionLabel =
        submitCreateLabel || t('standardAssign:actions.assignStandard');
    const resolvedEditActionLabel =
        submitEditLabel || t('standardAssign:actions.saveChanges');

    useEffect(() => {
        onCloseRef.current = onClose;
        confirmDiscardRef.current = confirmDiscardMessage;
    });

    const requestClose = () => {
        if (confirmDiscardRef.current && !window.confirm(confirmDiscardRef.current)) {
            return;
        }
        onCloseRef.current();
    };

    // onClose is re-created on every parent render; keeping it out of the deps
    // stops this effect from stealing focus back to the dialog on each keystroke.
    useEffect(() => {
        if (!showAssignModal) return undefined;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                if (confirmDiscardRef.current && !window.confirm(confirmDiscardRef.current)) {
                    return;
                }
                onCloseRef.current();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        dialogRef.current?.focus();
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [showAssignModal]);

    if (!showAssignModal) return null;

    return (
        <div className="modal-overlay" onClick={requestClose}>
            <div
                className="modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="standard-assign-modal-title"
                tabIndex={-1}
                ref={dialogRef}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="modal-header">
                    <h3 id="standard-assign-modal-title">
                        {editingAssignmentId
                            ? resolvedEditTitle
                            : resolvedCreateTitle}
                    </h3>
                    <button
                        type="button"
                        className="modal-close"
                        onClick={requestClose}
                        aria-label={t('standardAssign:actions.close')}
                    >
                        &times;
                    </button>
                </div>
                <StandardAssignForm
                    formData={formData}
                    setFormData={setFormData}
                    selectedClass={selectedClass}
                    availableStandards={availableStandards}
                    getStandardOptionLabel={getStandardOptionLabel}
                    getStandardDescription={getStandardDescription}
                    selectedStandard={selectedStandard}
                    classes={classes}
                    gradebookCategories={gradebookCategories}
                    handleClassChange={handleClassChange}
                    subjectOptions={subjectOptions}
                    subjects={subjects}
                    isTeacher={isTeacher}
                    classSubjects={classSubjects}
                    students={students}
                    showAdvanced={showAdvanced}
                    setShowAdvanced={setShowAdvanced}
                    getEntityId={getEntityId}
                    grammarOnly={grammarOnly}
                    isEditing={Boolean(editingAssignmentId)}
                    onSubmit={onSubmit}
                    onClose={requestClose}
                    submitting={submitting}
                    submitLabel={
                        editingAssignmentId
                            ? resolvedEditActionLabel
                            : resolvedCreateActionLabel
                    }
                    submitBusyLabel={
                        editingAssignmentId
                            ? t('standardAssign:actions.saving')
                            : t('standardAssign:actions.assigning')
                    }
                    draftStatus={draftStatus}
                    draftSavedAt={draftSavedAt}
                    draftOmittedImportedQuestions={draftOmittedImportedQuestions}
                    pendingDraft={pendingDraft}
                    onResumeDraft={onResumeDraft}
                    onDiscardDraft={onDiscardDraft}
                />
            </div>
        </div>
    );
};

export default StandardAssignModal;