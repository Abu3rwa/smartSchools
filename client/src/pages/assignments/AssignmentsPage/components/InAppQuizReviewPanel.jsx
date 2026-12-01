import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineChevronDown, HiOutlineX } from 'react-icons/hi';

const InAppQuizReviewPanel = ({ assignment, items, loading, onClose, onGrade, onApprove }) => {
    const { t } = useTranslation(['assignments']);
    const [busy, setBusy] = useState('');
    const [error, setError] = useState('');
    const [drafts, setDrafts] = useState({});
    const [open, setOpen] = useState(() => new Set());

    useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    const rows = useMemo(() => (items || []).map((row) => ({
        ...row,
        name: [row.student?.firstName, row.student?.lastName].filter(Boolean).join(' '),
    })), [items]);

    const toggle = (id) => setOpen((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    const patch = (attemptId, value) => setDrafts((current) => ({ ...current, [attemptId]: value }));
    const scoreFor = (attempt) => drafts[attempt._id]?.score
        ?? attempt.rubricReview?.approvedScore
        ?? attempt.rubricReview?.suggestedScore
        ?? '';
    const feedbackFor = (attempt) => drafts[attempt._id]?.feedback
        ?? attempt.rubricReview?.approvedFeedback
        ?? attempt.rubricReview?.suggestedFeedback
        ?? '';

    const run = async (key, action) => {
        setBusy(key);
        setError('');
        try { await action(); } catch (err) {
            setError(err.response?.data?.message || err.message || t('assignments:inAppQuiz.reviewFailed'));
        } finally { setBusy(''); }
    };

    const approve = (row) => run(`approve-${row.student?._id}`, () => onApprove(assignment.inAppQuiz.standardAssignmentId, {
        studentId: row.student?._id,
        questions: row.attempts.map((attempt) => ({
            attemptId: attempt._id,
            score: scoreFor(attempt),
            feedback: feedbackFor(attempt),
        })),
    }));

    return (
        <div className="quiz-review-backdrop" role="presentation" onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
        }}>
            <section className="quiz-review" role="dialog" aria-modal="true" aria-labelledby="quiz-review-title">
                <header className="quiz-review__head">
                    <div>
                        <h2 id="quiz-review-title">{t('assignments:inAppQuiz.reviewTitle')}</h2>
                        <p>{assignment.title}</p>
                    </div>
                    <button type="button" className="assignments-icon-btn" onClick={onClose} aria-label={t('assignments:drawer.close')}>
                        <HiOutlineX aria-hidden="true" />
                    </button>
                </header>
                <p className="quiz-review__help">{t('assignments:inAppQuiz.reviewHelp')}</p>
                {error && <p className="quiz-review__error" role="alert">{error}</p>}
                {loading ? <p>{t('assignments:inAppQuiz.reviewLoading')}</p> : rows.length === 0 ? (
                    <p>{t('assignments:inAppQuiz.reviewEmpty')}</p>
                ) : (
                    <div className="quiz-review__list">
                        {rows.map((row) => {
                            const expanded = open.has(row.student?._id);
                            const pending = row.pendingReviewCount > 0;
                            return (
                                <article className="quiz-review__student" key={row.student?._id}>
                                    <div className="quiz-review__student-head">
                                        <button type="button" className="quiz-review__toggle" onClick={() => toggle(row.student?._id)} aria-expanded={expanded}>
                                            <HiOutlineChevronDown aria-hidden="true" />
                                            <strong dir="auto">{row.name}</strong>
                                            <span className={pending ? 'is-pending' : 'is-approved'}>
                                                {t(pending ? 'assignments:inAppQuiz.needsReview' : 'assignments:inAppQuiz.approved')}
                                            </span>
                                        </button>
                                        {pending && (
                                            <button type="button" className="btn btn-outline btn-sm" disabled={Boolean(busy)} onClick={() => run(`grade-${row.student?._id}`, () => onGrade(assignment.inAppQuiz.standardAssignmentId, row.student?._id))}>
                                                {busy === `grade-${row.student?._id}` ? t('assignments:inAppQuiz.grading') : t('assignments:inAppQuiz.gradeWithAi')}
                                            </button>
                                        )}
                                    </div>
                                    {expanded && row.attempts.map((attempt, index) => (
                                        <div className="quiz-review__answer" key={attempt._id}>
                                            <strong>{index + 1}. {attempt.questionText}</strong>
                                            <p dir="auto" className="quiz-review__student-answer">{attempt.studentAnswer || t('assignments:googleForms.notAnswered')}</p>
                                            <details>
                                                <summary>{t('assignments:inAppQuiz.teacherReference')}</summary>
                                                <p dir="auto">{attempt.modelAnswer}</p>
                                                <p dir="auto">{attempt.rubric}</p>
                                            </details>
                                            {attempt.rubricReview?.error && <p role="alert" className="quiz-review__error">{attempt.rubricReview.error}</p>}
                                            <div className="quiz-review__fields">
                                                <label className="quiz-field">
                                                    <span>{t('assignments:inAppQuiz.scoreOutOfOne')}</span>
                                                    <input type="number" min="0" max="1" step="0.01" value={scoreFor(attempt)} onChange={(event) => patch(attempt._id, { score: event.target.value, feedback: feedbackFor(attempt) })} />
                                                </label>
                                                <label className="quiz-field">
                                                    <span>{t('assignments:inAppQuiz.feedback')}</span>
                                                    <textarea rows={2} maxLength={1000} value={feedbackFor(attempt)} onChange={(event) => patch(attempt._id, { score: scoreFor(attempt), feedback: event.target.value })} />
                                                </label>
                                            </div>
                                        </div>
                                    ))}
                                    {expanded && (
                                        <button type="button" className="btn btn-primary btn-sm quiz-review__approve" disabled={Boolean(busy)} onClick={() => approve(row)}>
                                            {busy === `approve-${row.student?._id}` ? t('assignments:common.saving') : t('assignments:inAppQuiz.approve')}
                                        </button>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>
        </div>
    );
};

export default InAppQuizReviewPanel;
