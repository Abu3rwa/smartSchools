import { useTranslation } from 'react-i18next';
import { HiOutlineCheckCircle, HiOutlineXCircle } from 'react-icons/hi';
import { formatAttemptDate, formatTimeSpent } from '../utils/practiceHistoryPresentation.js';

/**
 * Single history attempt item. Uses CSS: history-item, history-item-header, attempt-num, attempt-date, history-question, history-answers, label.
 */
export default function PracticeHistoryItem({ item }) {
    const { t, i18n } = useTranslation('studentPractice');
    const locale = i18n.language === 'ar' ? 'ar-EG' : 'en-GB';

    const iconStyle = { verticalAlign: 'middle', marginRight: 4 };
    const correctIcon = (
        <HiOutlineCheckCircle size={16} style={{ color: 'var(--success-500, #10b981)', ...iconStyle }} />
    );
    const incorrectIcon = (
        <HiOutlineXCircle size={16} style={{ color: 'var(--danger-500, #ef4444)', ...iconStyle }} />
    );

    // Not marked yet, so it is neither right nor wrong.
    const waiting = item.status === 'pending_review';
    const explanation =
        item.feedbackParts?.explanation ||
        item.feedbackParts?.reasonSummary ||
        item.explanation;

    return (
        <div
            key={item._id}
            className={`history-item ${waiting ? '' : item.isCorrect ? 'correct' : 'incorrect'}`}
        >
            <div className="history-item-header">
                <span className="attempt-num">
                    {waiting ? null : item.isCorrect ? correctIcon : incorrectIcon}
                    {t('history.question', { number: item.attemptNumber })}
                    {!waiting && ` · ${t(item.isCorrect ? 'history.right' : 'history.notRight')}`}
                </span>
                <span className="attempt-date">
                    {formatAttemptDate(item.answeredAt, locale)}
                    {formatTimeSpent(item.timeSpentSeconds)}
                </span>
            </div>
            <div className="history-question">{item.questionText}</div>
            <div className="history-answers">
                <div>
                    <span className="label">{t('history.yourAnswer')}: </span>
                    <span
                        style={{
                            color: waiting ? 'inherit' : item.isCorrect
                                ? 'var(--success-600, #059669)'
                                : 'var(--danger-600, #dc2626)',
                        }}
                    >
                        {item.studentAnswer}
                    </span>
                </div>
                {waiting && <div>{t('history.waiting')}</div>}
                {!waiting && !item.isCorrect && (
                    <div>
                        <span className="label">{t('history.correctAnswer')}: </span>
                        <span style={{ color: 'var(--success-600, #059669)' }}>
                            {item.correctAnswerDisplay || item.correctAnswer}
                        </span>
                    </div>
                )}
            </div>
            {explanation && (
                <p
                    style={{
                        fontSize: '0.8rem',
                        color: 'var(--text-muted)',
                        marginTop: 6,
                        fontStyle: 'italic',
                    }}
                >
                    {explanation}
                </p>
            )}
        </div>
    );
}
