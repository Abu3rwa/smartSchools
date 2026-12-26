import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MarkedText from '../../../../../components/student/question/MarkedText';
import AnswerMark from '../../../../../components/student/answers/AnswerMark';
import AnswerWords from '../../../../../components/student/answers/AnswerWords';
import {
    choicesOf, isWaiting, questionWords, reasonOf, rightWords, studentWords, timeText
} from '../../../../../components/student/answers/answerText';

export const Why = ({ item }) => {
    const { t } = useTranslation('studentPractice');
    const reason = reasonOf(item);
    if (!reason) return null;
    return (
        <div className="pah-why">
            <strong>{t('history.why')}</strong> <span dir="auto"><MarkedText>{reason}</MarkedText></span>
        </div>
    );
};

/** The choices as they were on the question, with the student's and the right one marked. */
const Choices = ({ choices }) => {
    const { t } = useTranslation('studentPractice');
    const [open, setOpen] = useState(false);
    const listId = useId();
    return (
        <>
            <button type="button" className="sq-link" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
                {t(open ? 'history.hideChoices' : 'history.seeChoices')}
            </button>
            <ul id={listId} className="sq-choices" hidden={!open}>
                {choices.map((choice) => (
                    <li key={choice.id} className={`sq-choice is-still${choice.right ? ' is-right' : choice.mine ? ' is-missed' : ''}`}>
                        <span className="sq-choice__text" dir="auto"><MarkedText>{choice.text}</MarkedText></span>
                        {choice.mine ? <span className="sq-tag is-mine">{t('history.yourAnswer')}</span> : null}
                        {choice.right ? <span className="sq-tag is-right">{t('history.rightAnswer')}</span> : null}
                    </li>
                ))}
            </ul>
        </>
    );
};

/** A question to look at again, or one that has no mark yet. */
const AnswerCard = ({ answer, headingRef }) => {
    const { t } = useTranslation('studentPractice');
    const { item, number, state } = answer;
    const waiting = state === 'waiting';
    const right = rightWords(item);
    const choices = choicesOf(item);
    return (
        <li className="pah-card">
            <div className="pah-card__top">
                <span className={`sa-state is-${state}`}>
                    <AnswerMark state={state} />
                    {t(`history.state.${state}`, { number })}
                </span>
                <span className="pah-time">{timeText(item.timeSpentSeconds, t)}</span>
            </div>
            <h3 ref={headingRef} tabIndex={-1} dir="auto"><MarkedText>{questionWords(item)}</MarkedText></h3>
            <div className="pah-pair">
                <div className={`pah-box ${waiting ? 'is-waiting' : 'is-mine'}`}>
                    <p className="pah-box__label">{t('history.yourAnswer')}</p>
                    <AnswerWords words={studentWords(item)} />
                </div>
                {right ? (
                    <div className="pah-box is-right">
                        <p className="pah-box__label">{t('history.rightAnswer')}</p>
                        <AnswerWords words={right} />
                    </div>
                ) : null}
            </div>
            {isWaiting(item) ? <p className="pah-why">{t('history.waiting')}</p> : <Why item={item} />}
            {choices.length ? <Choices choices={choices} /> : null}
        </li>
    );
};

export default AnswerCard;
