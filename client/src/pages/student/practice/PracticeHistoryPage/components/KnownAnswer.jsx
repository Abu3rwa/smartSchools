import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import MarkedText from '../../../../../components/student/question/MarkedText';
import AnswerMark from '../../../../../components/student/answers/AnswerMark';
import AnswerWords from '../../../../../components/student/answers/AnswerWords';
import { questionWords, studentWords, timeText } from '../../../../../components/student/answers/answerText';
import { Why } from './AnswerCard';

/** A question the student got right: a short row that opens. */
const KnownAnswer = ({ answer, open, onToggle, buttonRef }) => {
    const { t } = useTranslation('studentPractice');
    const { item, number } = answer;
    const bodyId = useId();
    const time = timeText(item.timeSpentSeconds, t);
    return (
        <li className={`pah-known${open ? ' is-open' : ''}`}>
            <button ref={buttonRef} type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
                <AnswerMark state="right" size={30} />
                <span className="pah-known__words">
                    <span className="sa-state is-right">{t('history.state.right', { number })}</span>
                    <span className="pah-known__question" dir="auto"><MarkedText>{questionWords(item)}</MarkedText></span>
                </span>
                <svg className="pah-known__arrow" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </button>
            <div id={bodyId} className="pah-known__body" hidden={!open}>
                <div className="pah-box is-right">
                    <p className="pah-box__label">{t('history.yourAnswerRight')}</p>
                    <AnswerWords words={studentWords(item)} />
                </div>
                <Why item={item} />
                {time ? <p className="pah-time">{time}</p> : null}
            </div>
        </li>
    );
};

export default KnownAnswer;
