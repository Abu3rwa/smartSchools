import React from 'react';
import { useTranslation } from 'react-i18next';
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

const PracticeSessionPage = () => {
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

            <StudentGuidanceCard
                activeQuestionGuidance={activeQuestionGuidance}
                assignmentInstructions={assignmentInstructions}
            />
            {generating && !currentQuestion && <PracticeLoadingState />}

            {practiceError && !generating && (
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

export default PracticeSessionPage;
