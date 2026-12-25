import React from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import SupportLockNotice from '../../../../components/shared/SupportLockNotice';
import { PRACTICE_WITHDRAWN } from '../../../../store/slices/practiceSlice';
import usePracticeSessionData from './hooks/usePracticeSessionData';
import PracticeSessionHeader from './components/PracticeSessionHeader';
import StudentGuidanceCard from './components/StudentGuidanceCard';
import PracticeErrorState from './components/PracticeErrorState';
import PracticeInitialState from './components/PracticeInitialState';
import PracticeSessionComplete from './components/PracticeSessionComplete';
import PracticeQuestionCard from './components/PracticeQuestionCard';
import PracticeAnswerForm from './components/PracticeAnswerForm';
import PracticeResultFeedback from './components/PracticeResultFeedback';
import PracticeLoadingState from './components/PracticeLoadingState';
import './PracticeSessionPage.css';

const PracticeSession = () => {
    const {
        navigate,
        currentQuestion,
        lastResult,
        generating,
        submittingAnswer,
        sessionInfo,
        sessionAssignment,
        gradebookCategoryMeta,
        statusMessage,
        assignmentInstructions,
        suggestRemediation,
        sessionContext,
        practiceError,
        supportLock,
        selectedAnswer,
        setSelectedAnswer,
        shortAnswer,
        setShortAnswer,
        objectiveAnswer,
        setObjectiveAnswer,
        difficulty,
        setDifficulty,
        questionType,
        setQuestionType,
        finalizingAssessment,
        handleGenerate,
        handleSubmit,
        handleFinalizeAssessment,
        isMasteredResult,
        isSessionComplete,
        isAssessmentSession,
        assessmentAutoClosed,
        showQuestion,
        showFeedback,
        submitError,
        displayName,
        combinedAsked,
        combinedCorrect,
        sessionAccuracy,
        streakValue,
        streakLabel,
        usableTopics,
        showContextHints,
        questionLimit,
        currentSessionStep,
        activeQuestionGuidance,
    } = usePracticeSessionData();
    const { t } = useTranslation('studentPractice');
    const isWithdrawn = practiceError === PRACTICE_WITHDRAWN;

    return (
        <div className="practice-session">
            <PracticeSessionHeader
                onBack={() => navigate('/portal/practice')}
                assignment={sessionAssignment}
                categoryMeta={gradebookCategoryMeta}
            />

            {/* There is nothing to answer while the check is locked. */}
            {!supportLock && (
                <StudentGuidanceCard
                    activeQuestionGuidance={activeQuestionGuidance}
                    assignmentInstructions={assignmentInstructions}
                />
            )}
            {generating && !currentQuestion && <PracticeLoadingState />}

            {supportLock && !generating && (
                <div role="status">
                    <SupportLockNotice supportLock={supportLock} />
                </div>
            )}

            {practiceError && !supportLock && !generating && (
                <PracticeErrorState
                    error={isWithdrawn ? t('session.errors.withdrawn') : practiceError}
                    onRetry={handleGenerate}
                    showRetry={!currentQuestion && !isWithdrawn}
                />
            )}

            {!currentQuestion && !lastResult && !generating && !practiceError && !isSessionComplete && !isMasteredResult && (
                <PracticeInitialState
                    displayName={displayName}
                    difficulty={difficulty}
                    onDifficultyChange={setDifficulty}
                    questionType={questionType}
                    onQuestionTypeChange={setQuestionType}
                    sessionInfo={sessionInfo}
                    combinedAsked={combinedAsked}
                    combinedCorrect={combinedCorrect}
                    sessionAccuracy={sessionAccuracy}
                    onGenerate={handleGenerate}
                    isGenerating={generating}
                />
            )}

            {showFeedback && (
                <PracticeResultFeedback
                    lastResult={lastResult}
                    onNextQuestion={handleGenerate}
                    onNavigateToPractice={() => navigate('/portal/practice')}
                    onFinalizeAssessment={handleFinalizeAssessment}
                    isGenerating={generating}
                    isAssessmentSession={isAssessmentSession}
                    assessmentAutoClosed={assessmentAutoClosed}
                    finalizingAssessment={finalizingAssessment}
                />
            )}

            {(isMasteredResult || isSessionComplete) && !lastResult && !generating && (
                <PracticeSessionComplete
                    isMastered={isMasteredResult}
                    statusMessage={statusMessage}
                    sessionInfo={sessionInfo}
                    onNavigateToPractice={() => navigate('/portal/practice')}
                    onFinalizeAssessment={handleFinalizeAssessment}
                    finalizingAssessment={finalizingAssessment}
                    isAssessmentSession={isAssessmentSession}
                    showFinalizeAction={!assessmentAutoClosed}
                />
            )}

            {showQuestion && !generating && (
                <PracticeQuestionCard
                    currentQuestion={currentQuestion}
                    currentSessionStep={currentSessionStep}
                    questionLimit={questionLimit}
                    streakLabel={streakLabel}
                    streakValue={streakValue}
                    sessionAccuracy={sessionAccuracy}
                    suggestRemediation={suggestRemediation}
                    showContextHints={showContextHints}
                    usableTopics={usableTopics}
                    recentMistakes={sessionContext?.recentMistakes}
                    secondsRemaining={sessionInfo?.timeRemainingSeconds}
                >
                    <PracticeAnswerForm
                        question={currentQuestion}
                        questionType={currentQuestion.questionType}
                        options={currentQuestion.options}
                        selectedAnswer={selectedAnswer}
                        onSelectedAnswerChange={setSelectedAnswer}
                        shortAnswer={shortAnswer}
                        onShortAnswerChange={setShortAnswer}
                        objectiveAnswer={objectiveAnswer}
                        onObjectiveAnswerChange={setObjectiveAnswer}
                        submittingAnswer={submittingAnswer}
                        submitError={submitError}
                        onSubmit={handleSubmit}
                    />
                </PracticeQuestionCard>
            )}

        </div>
    );
};

/**
 * A locked quick check links to its practice, which changes only the id in the
 * address. The key starts the page again for the new assignment, so nothing
 * from the last one stays on screen.
 */
const PracticeSessionPage = () => {
    const { assignmentId } = useParams();
    return <PracticeSession key={assignmentId} />;
};

export default PracticeSessionPage;
