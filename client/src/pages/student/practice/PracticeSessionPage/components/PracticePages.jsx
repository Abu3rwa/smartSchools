import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import FeedbackCard from '../../../../../components/student/question/FeedbackCard';
import { IslandScene, RaftScene } from '../../../../../components/student/question/Scenes';

const MY_WORK = '/portal/my-assignments';

const Title = ({ children }) => {
    const heading = useRef(null);
    useEffect(() => { heading.current?.focus(); }, []);
    return <h1 ref={heading} tabIndex={-1}>{children}</h1>;
};

/** Before a timed quiz: its name, how many questions, and the time. */
export const StartPage = ({ title, start, isQuiz, onBegin }) => {
    const { t } = useTranslation('studentPractice');
    return (
        <div className="sq-end is-quiz">
            <Title><span dir="auto">{title || t(isQuiz ? 'session.sessionTypes.assessment' : 'session.sessionTypes.practice')}</span></Title>
            <p>
                {[
                    start?.questions ? t('question.start.questions', { count: start.questions }) : '',
                    t('question.start.minutes', { count: Math.max(1, Math.round((start?.seconds || 0) / 60)) })
                ].filter(Boolean).join(' · ')}
            </p>
            <p>{t('question.start.clock')}</p>
            <div className="sq-end__actions">
                <button type="button" className="sq-button" onClick={onBegin}>{t('question.start.begin')}</button>
                <Link className="sq-link" to={MY_WORK}>{t('question.back')}</Link>
            </div>
        </div>
    );
};

export const DonePage = ({ outcome, card, look }) => {
    const { t } = useTranslation('studentPractice');
    const { isQuiz, resultsVisible, result, right, answered, timeUp, teacherReads } = outcome;
    let score = '';
    if (result) score = t('question.done.mark', { score: result.score, max: result.maxScore });
    else if (right !== null) score = t('question.done.score', { right, count: answered });
    return (
        <div className={`sq-end${isQuiz ? ' is-quiz' : ''}`}>
            {isQuiz ? null : <div className="sq-scene"><IslandScene /></div>}
            <FeedbackCard card={card} look={look} />
            <Title>{t(isQuiz ? 'question.done.quiz' : 'question.done.practice')}</Title>
            {timeUp ? <p>{t('question.done.timeUp')}</p> : null}
            {resultsVisible && score ? <p className="sq-end__score">{score}</p> : null}
            {resultsVisible && teacherReads ? <p>{t('question.done.teacherReads')}</p> : null}
            <p>{t(resultsVisible ? 'question.done.saved' : 'question.done.hidden')}</p>
            <div className="sq-end__actions">
                <Link className="sq-button" to={MY_WORK}>{t('question.back')}</Link>
            </div>
        </div>
    );
};

/** Nothing to answer: the question did not load, or the work is not open. */
export const NoticePage = ({ title, text, onRetry, back }) => {
    const { t } = useTranslation('studentPractice');
    return (
        <div className="sq-end" role="alert">
            <div className="sq-scene"><RaftScene /></div>
            <Title>{title}</Title>
            {text ? <p>{text}</p> : null}
            <div className="sq-end__actions">
                {onRetry ? <button type="button" className="sq-button is-sun" onClick={onRetry}>{t('question.tryAgain')}</button> : null}
                <Link className={onRetry ? 'sq-button is-outline' : 'sq-button'} to={MY_WORK}>{back || t('question.back')}</Link>
            </div>
        </div>
    );
};
