import { useTranslation } from 'react-i18next';

/** The words on the real cards, windows and buttons, so the guide always says what the screen says. */
const useGuideNames = () => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement' });
    const { t: tSupport } = useTranslation('respond');
    return {
        showDay: t('day.show'),
        sitWith: t('nextClass.sitWith'),
        people: t('checkIn.title'),
        support: t('checkIn.actions.support'),
        remind: t('checkIn.actions.remind'),
        praise: t('checkIn.actions.praise'),
        mark: t('checkIn.actions.mark'),
        helpAgain: t('checkIn.actions.help_again'),
        notThere: t('checkIn.reasons.support', { count: 3 }),
        practiceLate: t('checkIn.reasons.remind'),
        passedQuiz: t('checkIn.reasons.praise'),
        quizNotPassed: t('checkIn.reasons.help_again'),
        skills: t('doNext.title'),
        group: t('doNext.decisions.small_group'),
        teach: t('doNext.respond.teach'),
        allRounds: t('support.all'),
        how: tSupport('student.how'),
        explain: tSupport('explain.title'),
        explainText: tSupport('student.explainText'),
        practice: tSupport('practice.title'),
        practiceText: tSupport('student.practiceText'),
        ask: tSupport('explain.ask'),
        gotIt: tSupport('explain.gotIt'),
        notYet: tSupport('explain.notYet'),
        reportQuiz: tSupport('quiz.title'),
        quizCounts: tSupport('quiz.counts'),
        sendQuiz: tSupport('quiz.send')
    };
};

export default useGuideNames;
