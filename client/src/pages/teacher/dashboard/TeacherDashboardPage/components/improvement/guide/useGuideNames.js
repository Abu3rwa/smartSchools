import { useTranslation } from 'react-i18next';

/** The names on the real cards and buttons, so the guide says what the screen says. */
const useGuideNames = () => {
    const { t } = useTranslation('dashboard', { keyPrefix: 'teacherDashboard.improvement' });
    const { t: tGuide } = useTranslation('teacherGuide', { keyPrefix: 'names' });
    return {
        showDay: t('day.show'),
        people: t('checkIn.title'),
        skills: t('doNext.title'),
        support: t('checkIn.actions.support'),
        remind: t('checkIn.actions.remind'),
        praise: t('checkIn.actions.praise'),
        practice: t('doNext.respond.practice'),
        teach: t('doNext.respond.teach'),
        group: t('doNext.decisions.small_group'),
        sitWith: t('nextClass.sitWith'),
        allRounds: t('support.all'),
        explain: tGuide('explain'),
        gotIt: tGuide('gotIt'),
        notYet: tGuide('notYet'),
        reportQuiz: tGuide('reportQuiz'),
        sendQuiz: tGuide('sendQuiz'),
        helpAgain: tGuide('helpAgain'),
        helped: tGuide('helped'),
        passed: tGuide('passed')
    };
};

export default useGuideNames;
