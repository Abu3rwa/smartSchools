import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import StandardAssignPageHeader from './components/StandardAssignPageHeader';
import StandardAssignFiltersBar from './components/StandardAssignFiltersBar';
import StandardAssignList from './components/StandardAssignList';
import StandardAssignModal from './components/StandardAssignModal';
import StandardAssignProgressModal from './components/StandardAssignProgressModal';
import AssessmentGradebookModal from './components/AssessmentGradebookModal';
import QuestionPoolEditorModal from './components/QuestionPoolEditorModal';
import useStandardAssignPageData from './hooks/useStandardAssignPageData';
import '../standardsWorkspace.css';
import './StandardAssignPage.css';

const StandardAssignPage = ({
    embedded,
    registerHeaderAction,
    grammarOnly = false,
    headerTitle,
    headerSubtitle,
    createButtonLabel,
    modalCreateTitle,
    modalEditTitle,
    modalCreateActionLabel,
    modalEditActionLabel
}) => {
    const { t } = useTranslation(['standardAssign']);
    const {
        assignments: _assignments,
        filteredAssignments,
        filters,
        handleFilterChange,
        filterOptions,
        loading,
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
        draftStatus,
        draftSavedAt,
        draftOmittedImportedQuestions,
        pendingDraft,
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
        assignmentProgress,
        assignmentProgressLoading,
        standardsError,
        subjects,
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
    } = useStandardAssignPageData({ grammarOnly });

    const openCreateRef = useRef(openCreateModal);
    const createActionLabel = createButtonLabel || t('standardAssign:actions.newAssignment');

    useEffect(() => {
        openCreateRef.current = openCreateModal;
    });

    useEffect(() => {
        if (!embedded || !registerHeaderAction) return undefined;
        registerHeaderAction({ label: createActionLabel, onClick: () => openCreateRef.current() });
        return () => registerHeaderAction(null);
    }, [embedded, registerHeaderAction, createActionLabel]);

    return (
        <div className={embedded ? 'assign-page assign-page--embedded' : 'assign-page'}>
            {!embedded && (
                <StandardAssignPageHeader
                    onCreate={openCreateModal}
                    title={headerTitle}
                    subtitle={headerSubtitle}
                    createLabel={createButtonLabel}
                />
            )}
            <StandardAssignFiltersBar 
                filters={filters} 
                onFilterChange={handleFilterChange} 
                options={filterOptions} 
            />

            <StandardAssignList
                loading={loading}
                assignments={filteredAssignments}
                academicYear={academicYear}
                selectedSemester={selectedSemester}
                isAdmin={isAdmin}
                user={user}
                onViewProgress={handleViewProgress}
                onEdit={handleEdit}
                onManageQuestionPool={handleManageQuestionPool}
                onViewAssessmentGradebook={handleViewAssessmentGradebook}
                onDelete={handleDelete}
                onReviewQuestionPool={handleReviewQuestionPool}
                onApproveQuestionPool={handleApproveQuestionPool}
                onPublishQuestionPool={handlePublishQuestionPool}
                canApproveQuestionPool={canApproveQuestionPool}
                isTeacher={isTeacher}
                poolActionLoadingId={poolActionLoadingId}
                getStandardDescription={getStandardDescription}
            />

            <StandardAssignModal
                showAssignModal={showAssignModal}
                editingAssignmentId={editingAssignmentId}
                onClose={closeAssignModal}
                onSubmit={handleAssign}
                submitting={submitting}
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
                confirmDiscardMessage={confirmDiscardMessage}
                draftStatus={draftStatus}
                draftSavedAt={draftSavedAt}
                draftOmittedImportedQuestions={draftOmittedImportedQuestions}
                pendingDraft={pendingDraft}
                onResumeDraft={handleResumeDraft}
                onDiscardDraft={handleDiscardDraft}
                modalCreateTitle={modalCreateTitle}
                modalEditTitle={modalEditTitle}
                submitCreateLabel={modalCreateActionLabel}
                submitEditLabel={modalEditActionLabel}
            />

            <StandardAssignProgressModal
                show={showProgressModal}
                onClose={closeProgressModal}
                assignmentProgressLoading={assignmentProgressLoading}
                assignmentProgress={assignmentProgress}
                standardsError={standardsError}
                onRetry={retryProgressLoad}
                progressAssignmentId={progressAssignmentId}
                getProgressStatusDisplay={getProgressStatusDisplay}
                getMasteryColor={getMasteryColor}
            />

            <AssessmentGradebookModal
                show={showAssessmentGradebookModal}
                onClose={closeAssessmentGradebookModal}
                assessmentGradebookLoading={assessmentGradebookLoading}
                assessmentGradebookError={assessmentGradebookError}
                assessmentGradebookData={assessmentGradebookData}
                assessmentStandardAverageLoading={assessmentStandardAverageLoading}
                assessmentStandardAverageError={assessmentStandardAverageError}
                assessmentStandardAverageData={assessmentStandardAverageData}
                assessmentGradebookAssignmentId={assessmentGradebookAssignmentId}
                releasingAssessmentResults={releasingAssessmentResults}
                onRetry={retryAssessmentGradebookLoad}
                onRelease={handleReleaseAssessmentResults}
                onScoreOverride={handleScoreOverride}
                onGradeChanged={refreshAssessmentGradebook}
            />

            <QuestionPoolEditorModal
                show={showQuestionPoolModal}
                onClose={closeQuestionPoolModal}
                loading={questionPoolLoading}
                error={questionPoolError}
                data={questionPoolData}
                assignmentId={questionPoolAssignmentId}
                saving={savingQuestionPool}
                regeneratingQuestionIndex={regeneratingQuestionIndex}
                onRetry={retryQuestionPoolLoad}
                onSave={handleSaveQuestionPool}
                onRegenerateQuestion={handleRegenerateQuestionPoolQuestion}
            />
        </div>
    );
};

export default StandardAssignPage;
