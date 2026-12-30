import { useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SupportLockNotice from '../../../../components/shared/SupportLockNotice';
import FeedbackCard from '../../../../components/student/question/FeedbackCard';
import QuestionTop from '../../../../components/student/question/QuestionTop';
import MarkedText from '../../../../components/student/question/MarkedText';
import ReadingText from '../../../../components/student/question/ReadingText';
import { splitLongQuestion } from '../../../../components/student/question/readingParagraphs';
import { canLookBack } from '../../../../utils/practiceFeedbackState';
import AnswerArea from './components/AnswerArea';
import Countdown from './components/Countdown';
import { DonePage, NoticePage, StartPage } from './components/PracticePages';
import useIntegrityLog from './hooks/useIntegrityLog';
import usePracticeSession from './hooks/usePracticeSession';
import { answerToSend, canSendAtTimeUp, isAnswerReady, lookBackOf } from './utils/practiceAnswerDraft';
import '../../../../components/student/studentPortal.css';
import '../../../../components/student/question/question.css';

const PracticeSession = ({ assignmentId }) => {
    const { t, i18n } = useTranslation('studentPractice');
    const { flow, state, answer, setAnswer } = usePracticeSession(assignmentId);
    const { phase, question, card, isQuiz, number } = state;
    useIntegrityLog(assignmentId, question?.attemptId);

    // A new question starts at the top, with the keyboard on it.
    const heading = useRef(null);
    const seen = useRef(null);
    const key = question?.key;
    useEffect(() => {
        if (key && seen.current && seen.current !== key) {
            window.scrollTo({ top: 0 });
            heading.current?.focus({ preventScroll: true });
        }
        if (key) seen.current = key;
    }, [key]);

    const look = canLookBack(card) && card.question ? lookBackOf(card) : null;
    const page = (content) => (
        <div className="sp-page sp-headings sq" dir={i18n.dir()}>{content}</div>
    );

    if (phase === 'ready') return page(<StartPage title={state.title} start={state.start} isQuiz={isQuiz} onBegin={flow.begin} />);
    if (phase === 'done') return page(<DonePage outcome={state.outcome} card={card} look={look} />);
    if (phase === 'locked') return page(<div className="sq-end" role="status"><SupportLockNotice supportLock={state.supportLock} /></div>);
    if (phase === 'withdrawn') return page(<NoticePage title={t('session.errors.withdrawn')} />);
    if (phase === 'updating') return page(<NoticePage title={t('session.errors.updating')} />);
    if (phase === 'closed') return page(<NoticePage title={t('question.closed')} />);
    if (phase === 'failed') {
        return page(<NoticePage title={t('question.failed.title')} text={t('question.failed.text')} onRetry={flow.reload} back={t('question.stop')} />);
    }
    if (!question) return page(<p className="sq-loading" role="status">{t('question.loading')}</p>);

    const shown = splitLongQuestion(question);
    const { questionType, passage } = shown;
    const ready = isAnswerReady(question, answer);
    const button = t(isQuiz ? 'question.submit' : 'question.check');
    const send = () => {
        if (ready) flow.submit(answerToSend(answer));
    };
    const onTimeUp = () => {
        if (canSendAtTimeUp(question, answer) && !state.locked) flow.submit(answerToSend(answer), { isLast: true });
        else flow.timeUp();
    };

    return (
        <form
            className={`sp-page sp-headings sq${passage?.text ? ' has-text' : ''}`}
            dir={i18n.dir()}
            onSubmit={(event) => {
                event.preventDefault();
                send();
            }}
        >
            <QuestionTop stopTo="/portal/my-assignments" number={number} total={state.total} done={number - 1} isQuiz={isQuiz}>
                {state.endsAt ? <Countdown endsAt={state.endsAt} onEnd={onTimeUp} /> : null}
            </QuestionTop>
            <FeedbackCard card={card} look={look} checking={state.checking} unsaved={state.unsaved} onRetry={flow.retry} />
            <div className="sq-main">
                {/* The key is the text, so the same text keeps its place for the next question. */}
                {passage?.text ? <ReadingText key={passage.text} passage={passage} /> : null}
                <section className="sq-question">
                    {state.instructions ? <p className="sq-note">{t('question.teacher')} <bdi>{state.instructions}</bdi></p> : null}
                    {shown.instruction ? <p className="sq-note" dir="auto"><MarkedText>{shown.instruction}</MarkedText></p> : null}
                    <h1 ref={heading} tabIndex={-1} dir="auto">
                        {/* The blanks show the sentence itself. */}
                        {questionType === 'fill_in_blank' ? t('question.blank.title') : <MarkedText>{shown.questionText}</MarkedText>}
                    </h1>
                    <fieldset key={key} className="sq-answer" disabled={state.locked}>
                        <AnswerArea question={shown} value={answer} onChange={setAnswer} />
                    </fieldset>
                </section>
            </div>
            <footer className="sq-foot">
                <p>{state.locked ? t('question.saving') : t(`question.help.${questionType}`, { button })}</p>
                <button type="submit" className="sq-button" disabled={!ready || state.locked}>{button}</button>
            </footer>
        </form>
    );
};

/**
 * A locked quick check links to its practice, which changes only the id in the
 * address. The key starts the page again for the new assignment, so nothing
 * from the last one stays on screen.
 */
const PracticeSessionPage = () => {
    const { assignmentId } = useParams();
    return <PracticeSession key={assignmentId} assignmentId={assignmentId} />;
};

export default PracticeSessionPage;
