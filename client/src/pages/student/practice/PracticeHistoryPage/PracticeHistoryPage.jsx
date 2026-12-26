import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePracticeHistoryData } from './hooks/usePracticeHistoryData.js';
import { groupAnswers } from './utils/practiceAnswers.js';
import AnswerCard from './components/AnswerCard.jsx';
import HistoryTop from './components/HistoryTop.jsx';
import KnownAnswer from './components/KnownAnswer.jsx';
import '../../../../components/student/studentPortal.css';
import '../../../../components/student/question/question.css';
import '../../../../components/student/answers/studentAnswers.css';
import './PracticeHistoryPage.css';

const Group = ({ id, title, line, children }) => (
    <section aria-labelledby={id}>
        <h2 id={id}>{title}</h2>
        <p className="pah-line">{line}</p>
        {children}
    </section>
);

/** Every answer: the ones to look at again, the ones that are right, and the ones without a mark. */
const Answers = ({ groups, open, onToggle, places }) => {
    const { t } = useTranslation('studentPractice');
    const { again, right, waiting, allRight } = groups;
    const place = (id) => (element) => {
        if (element) places.current.set(id, element);
        else places.current.delete(id);
    };
    const cards = (answers) => (
        <ul className="pah-cards">
            {answers.map((answer) => <AnswerCard key={answer.id} answer={answer} headingRef={place(answer.id)} />)}
        </ul>
    );
    return (
        <>
            {allRight ? <p className="pah-good">{t('history.allRight')}</p> : null}
            {again.length ? (
                <Group id="pah-again" title={t('history.again', { count: again.length })} line={t('history.againLine')}>{cards(again)}</Group>
            ) : null}
            {right.length ? (
                <Group id="pah-right" title={t('history.known', { count: right.length })} line={t('history.knownLine')}>
                    <ul className="pah-rows">
                        {right.map((answer) => (
                            <KnownAnswer key={answer.id} answer={answer} open={open.has(answer.id)} onToggle={() => onToggle(answer.id)} buttonRef={place(answer.id)} />
                        ))}
                    </ul>
                </Group>
            ) : null}
            {waiting.length ? (
                <Group id="pah-waiting" title={t('history.waitingTitle', { count: waiting.length })} line={t('history.waitingLine')}>{cards(waiting)}</Group>
            ) : null}
        </>
    );
};

const PracticeHistory = () => {
    const { t, i18n } = useTranslation('studentPractice');
    const { assignmentId, assignment, history, isFinished, resultsVisible, loading, error, reload } = usePracticeHistoryData();
    const groups = useMemo(() => groupAnswers(history), [history]);
    const hasAnswers = !loading && !error && resultsVisible && groups.answers.length > 0;

    const [open, setOpen] = useState(() => new Set());
    const [target, setTarget] = useState(null);
    const places = useRef(new Map());

    const toggle = (id) => setOpen((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
    });
    const goTo = ({ id, state }) => {
        if (state === 'right') setOpen((current) => new Set(current).add(id));
        // A new object each time, so the same circle works twice.
        setTarget({ id });
    };
    // After the question has opened, so the page stops at its real place.
    useEffect(() => {
        const element = target && places.current.get(target.id);
        if (!element) return;
        element.closest('li').scrollIntoView({ block: 'start' });
        element.focus({ preventScroll: true });
    }, [target]);

    let body;
    if (loading) {
        body = <div className="sp-loading" role="status" aria-label={t('history.loading')}><span /><span /><span /></div>;
    } else if (error) {
        body = (
            <div className="sp-note" role="alert">
                <p>{t('history.error')}</p>
                <button type="button" className="sp-button" onClick={reload}>{t('question.tryAgain')}</button>
            </div>
        );
    } else if (!resultsVisible) {
        body = <p className="sp-note">{t('history.hidden')}</p>;
    } else if (!hasAnswers) {
        body = (
            <div className="sp-note">
                <p>{t('history.empty')}</p>
                <Link className="sp-button" to={`/portal/practice/${assignmentId}`}>{t('history.startPracticing')}</Link>
            </div>
        );
    } else {
        body = <Answers groups={groups} open={open} onToggle={toggle} places={places} />;
    }

    return (
        <div className="sp-page sp-headings sq sa pah" dir={i18n.dir()}>
            <HistoryTop assignment={assignment} isFinished={isFinished} groups={hasAnswers ? groups : null} history={history} onGo={goTo} />
            <div className="sa-body">
                {body}
                {hasAnswers ? <Link className="sp-button sa-main" to="/portal/my-assignments">{t('history.back')}</Link> : null}
            </div>
        </div>
    );
};

/**
 * Practice answers. Student role only. Route: /portal/practice/:assignmentId/history.
 * The key starts the page again for another practice.
 */
export default function PracticeHistoryPage() {
    const { assignmentId } = useParams();
    return <PracticeHistory key={assignmentId} />;
}
