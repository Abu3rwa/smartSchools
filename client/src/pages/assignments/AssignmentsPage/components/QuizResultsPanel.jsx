import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    HiOutlineCheck,
    HiOutlineChevronDown,
    HiOutlineClock,
    HiOutlineRefresh,
    HiOutlineSearch,
    HiOutlineX
} from 'react-icons/hi';
import { filterStudents, resultTone, sortStudents } from '../utils/quizResultsView';
import './QuizResultsPanel.css';

const scoreText = (score, maxScore) => (
    score == null ? '–' : `${score}${maxScore != null ? `/${maxScore}` : ''}`
);

const averagePercent = (students) => {
    const scored = students.filter((student) => (
        student.score != null && Number(student.maxScore) > 0
    ));
    if (!scored.length) return null;
    return Math.round(scored.reduce(
        (sum, student) => sum + (Number(student.score) / Number(student.maxScore)) * 100,
        0
    ) / scored.length);
};

const QuizResultsPanel = ({ assignment, results, loading, error, onClose, onRetry }) => {
    const { t } = useTranslation(['assignments']);
    const panelRef = useRef(null);
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const [sort, setSort] = useState('name');
    const [expandedIds, setExpandedIds] = useState(() => new Set());
    const [selectedQuestion, setSelectedQuestion] = useState(null);
    const [activeAnswer, setActiveAnswer] = useState(null);

    // The panel stays mounted on the Assignments page and renders nothing
    // until a quiz is picked, so lock the page scroll only while it is open.
    const isOpen = Boolean(assignment);
    useEffect(() => {
        if (!isOpen) return undefined;
        const timer = window.setTimeout(() => panelRef.current?.focus(), 0);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            window.clearTimeout(timer);
            document.body.style.overflow = previousOverflow;
        };
    }, [isOpen]);

    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') onClose();
            if (event.key !== 'Tab') return;
            const focusable = [...panelRef.current?.querySelectorAll(
                'button:not([disabled]), input, select, [tabindex="0"]'
            ) || []];
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panelRef.current)) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    const data = results || {};
    const students = useMemo(() => data.students || [], [data.students]);
    const questions = useMemo(() => data.questions || [], [data.questions]);
    const summaries = useMemo(() => data.questionSummary || [], [data.questionSummary]);
    const stats = useMemo(() => ({
        submitted: students.filter((student) => ['submitted', 'released', 'needs_review'].includes(student.status)).length,
        notStarted: students.filter((student) => student.status === 'not_started').length,
        needsReview: students.filter((student) => student.status === 'needs_review').length,
        average: averagePercent(students),
    }), [students]);
    const visibleStudents = useMemo(() => {
        const term = search.trim().toLocaleLowerCase();
        return sortStudents(filterStudents(students, filter).filter((student) => (
            !term || String(student.fullName || '').toLocaleLowerCase().includes(term)
        )), sort);
    }, [students, filter, search, sort]);

    if (!assignment) return null;
    const summaryByKey = new Map(summaries.map((summary) => [summary.questionKey, summary]));
    const kindLabel = data.kind === 'google_form'
        ? t('assignments:quizResults.kinds.googleForm')
        : t('assignments:quizResults.kinds.inAppQuiz');
    const filterOptions = ['all', 'needs_review', 'not_started'];
    const currentQuestion = questions.find((question) => question.key === selectedQuestion);

    const toggleExpanded = (id) => {
        setExpandedIds((previous) => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const resultLabel = (result) => t(`assignments:quizResults.results.${resultTone(result)}`);
    const answerLabel = (question, answer) => t('assignments:quizResults.cellLabel', {
        n: question.index + 1,
        result: resultLabel(answer?.result),
        answer: answer?.answerText || '–',
    });

    const ResultIcon = ({ result }) => {
        const tone = resultTone(result);
        if (tone === 'correct') return <HiOutlineCheck aria-hidden="true" />;
        if (tone === 'wrong') return <HiOutlineX aria-hidden="true" />;
        if (tone === 'pending') return <HiOutlineClock aria-hidden="true" />;
        return <span aria-hidden="true">–</span>;
    };

    const renderAnswer = (question, answer) => {
        const tone = resultTone(answer?.result);
        return (
            <button
                type="button"
                className={`qr-answer qr-answer--${tone}`}
                aria-label={answerLabel(question, answer)}
                title={answer?.answerText || '–'}
                onFocus={() => setActiveAnswer({ question, answer })}
                onClick={() => setActiveAnswer({ question, answer })}
                onBlur={() => setActiveAnswer(null)}
            >
                <ResultIcon result={tone} />
            </button>
        );
    };

    const renderMobileAnswers = (student) => (
        <ul className="qr-mobile__answers">
            {questions.map((question) => {
                const answer = student.answers.find((entry) => entry.questionKey === question.key);
                const tone = resultTone(answer?.result);
                return (
                    <li key={question.key} className={`qr-mobile__answer qr-answer--${tone}`}>
                        <div className="qr-mobile__answer-heading">
                            <span>{t('assignments:quizResults.question', { n: question.index + 1 })}</span>
                            <span className="qr-mobile__result"><ResultIcon result={tone} />{resultLabel(tone)}</span>
                        </div>
                        <p dir="auto">{answer?.answerText || '–'}</p>
                    </li>
                );
            })}
        </ul>
    );

    return (
        <>
            <div
                className="quiz-results-overlay"
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget) onClose();
                }}
                aria-hidden="true"
            />
            <section
                ref={panelRef}
                className="quiz-results"
                role="dialog"
                aria-modal="true"
                aria-labelledby="quiz-results-title"
                tabIndex={-1}
            >
                <header className="qr-head">
                    <div className="qr-head__title">
                        <span className="qr-eyebrow">{kindLabel}</span>
                        <h3 id="quiz-results-title" title={assignment.title} dir="auto">{assignment.title}</h3>
                    </div>
                    {!loading && !error && (
                        <div className="qr-stats">
                            <div><span>{t('assignments:quizResults.stats.submitted')}</span><strong>{stats.submitted}</strong></div>
                            <div><span>{t('assignments:quizResults.stats.notStarted')}</span><strong>{stats.notStarted}</strong></div>
                            <div><span>{t('assignments:quizResults.stats.needsReview')}</span><strong>{stats.needsReview}</strong></div>
                            <div><span>{t('assignments:quizResults.stats.average')}</span><strong>{stats.average == null ? '–' : `${stats.average}%`}</strong></div>
                        </div>
                    )}
                    <button type="button" className="assignments-icon-btn qr-head__close" onClick={onClose} aria-label={t('assignments:quizResults.close')}>
                        <HiOutlineX aria-hidden="true" />
                    </button>
                </header>

                {loading ? (
                    <div className="qr-state" role="status">{t('assignments:quizResults.loading')}</div>
                ) : error ? (
                    <div className="qr-state qr-state--error" role="alert">
                        <p>{error}</p>
                        <button type="button" className="btn btn-secondary" onClick={onRetry}>
                            <HiOutlineRefresh aria-hidden="true" />{t('assignments:quizResults.retry')}
                        </button>
                    </div>
                ) : (
                    <>
                        {students.length === 0 ? (
                            <div className="qr-state">{t('assignments:quizResults.empty')}</div>
                        ) : (
                            <>
                                <div className="qr-toolbar">
                                    <label className="qr-search">
                                        <HiOutlineSearch aria-hidden="true" />
                                        <input
                                            type="search"
                                            value={search}
                                            onChange={(event) => setSearch(event.target.value)}
                                            placeholder={t('assignments:quizResults.search')}
                                            aria-label={t('assignments:quizResults.search')}
                                        />
                                    </label>
                                    <div className="qr-filters" role="group" aria-label={t('assignments:quizResults.filters.label')}>
                                        {filterOptions.map((key) => (
                                            <button
                                                type="button"
                                                key={key}
                                                className={filter === key ? 'is-active' : ''}
                                                aria-pressed={filter === key}
                                                onClick={() => setFilter(key)}
                                            >
                                                {t(`assignments:quizResults.filters.${key}`)}
                                            </button>
                                        ))}
                                    </div>
                                    <label className="qr-sort">
                                        <span>{t('assignments:quizResults.sort.label')}</span>
                                        <select value={sort} onChange={(event) => setSort(event.target.value)}>
                                            <option value="name">{t('assignments:quizResults.sort.name')}</option>
                                            <option value="score_low">{t('assignments:quizResults.sort.scoreLow')}</option>
                                            <option value="score_high">{t('assignments:quizResults.sort.scoreHigh')}</option>
                                        </select>
                                    </label>
                                </div>

                                {stats.notStarted === students.length && (
                                    <div className="qr-notice">{t('assignments:quizResults.noneStarted')}</div>
                                )}

                                {questions.length > 0 && (
                                    <div className="qr-summary">
                                        {questions.map((question) => {
                                            const summary = summaryByKey.get(question.key);
                                            const percent = summary?.percentCorrect;
                                            const band = percent == null ? 'unmarked' : percent < 50 ? 'low' : percent < 80 ? 'medium' : 'high';
                                            return (
                                                <button
                                                    type="button"
                                                    key={question.key}
                                                    className={selectedQuestion === question.key ? 'is-selected' : ''}
                                                    onClick={() => setSelectedQuestion((previous) => previous === question.key ? null : question.key)}
                                                    aria-expanded={selectedQuestion === question.key}
                                                    aria-label={`${t('assignments:quizResults.question', { n: question.index + 1 })}: ${question.text}. ${percent == null ? t('assignments:quizResults.notMarked') : t('assignments:quizResults.percentCorrect', { percent })}`}
                                                >
                                                    <span>{t('assignments:quizResults.shortQuestion', { n: question.index + 1 })}</span>
                                                    <strong>{percent == null ? '–' : `${percent}%`}</strong>
                                                    <span className={`qr-bar qr-bar--${band}`} aria-hidden="true"><span style={{ inlineSize: `${percent || 0}%` }} /></span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                                {currentQuestion && (
                                    <div className="qr-question-text" dir="auto">
                                        <strong>{t('assignments:quizResults.shortQuestion', { n: currentQuestion.index + 1 })}</strong> {currentQuestion.text}
                                    </div>
                                )}

                                <div className="qr-desktop">
                                    {activeAnswer && (
                                        <div className="qr-answer-preview" dir="auto" role="status">
                                            <strong>{t('assignments:quizResults.shortQuestion', { n: activeAnswer.question.index + 1 })}</strong> {activeAnswer.answer?.answerText || '–'}
                                        </div>
                                    )}
                                    {visibleStudents.length === 0 ? (
                                        <div className="qr-state">{t('assignments:quizResults.noMatches')}</div>
                                    ) : (
                                        <div className="qr-grid-scroll" tabIndex={0} aria-label={t('assignments:quizResults.gridLabel')}>
                                            <table className="qr-grid">
                                                <thead>
                                                    <tr>
                                                        <th scope="col">{t('assignments:quizResults.student')}</th>
                                                        {questions.map((question) => (
                                                            <th scope="col" key={question.key} title={question.text}>{t('assignments:quizResults.shortQuestion', { n: question.index + 1 })}</th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {visibleStudents.map((student) => (
                                                        <tr key={student.id}>
                                                            <th scope="row">
                                                                <span className="qr-student__name">{student.fullName}</span>
                                                                <span className="qr-student__meta">
                                                                    <strong dir="ltr">{scoreText(student.score, student.maxScore)}</strong>
                                                                    <span className={`qr-chip qr-chip--${student.status}`}>{t(`assignments:quizResults.statuses.${student.status}`)}</span>
                                                                </span>
                                                            </th>
                                                            {questions.map((question) => (
                                                                <td key={question.key}>
                                                                    {renderAnswer(question, student.answers.find((answer) => answer.questionKey === question.key))}
                                                                </td>
                                                            ))}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>

                                <div className="qr-mobile">
                                    {visibleStudents.length === 0 ? (
                                        <div className="qr-state">{t('assignments:quizResults.noMatches')}</div>
                                    ) : visibleStudents.map((student) => {
                                        const expanded = expandedIds.has(student.id);
                                        return (
                                            <article className="qr-mobile__card" key={student.id}>
                                                <button
                                                    type="button"
                                                    className="qr-mobile__toggle"
                                                    aria-expanded={expanded}
                                                    aria-controls={`qr-student-${student.id}`}
                                                    onClick={() => toggleExpanded(student.id)}
                                                >
                                                    <span className="qr-student__name">{student.fullName}</span>
                                                    <span className="qr-student__meta">
                                                        <strong dir="ltr">{scoreText(student.score, student.maxScore)}</strong>
                                                        <span className={`qr-chip qr-chip--${student.status}`}>{t(`assignments:quizResults.statuses.${student.status}`)}</span>
                                                    </span>
                                                    <HiOutlineChevronDown className={expanded ? 'is-open' : ''} aria-hidden="true" />
                                                </button>
                                                {expanded && <div id={`qr-student-${student.id}`}>{renderMobileAnswers(student)}</div>}
                                            </article>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                    </>
                )}
            </section>
        </>
    );
};

export default QuizResultsPanel;
