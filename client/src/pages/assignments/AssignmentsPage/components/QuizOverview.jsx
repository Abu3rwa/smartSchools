import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    HiOutlineCheck,
    HiOutlineChevronDown,
    HiOutlineClock,
    HiOutlineRefresh,
    HiOutlineSearch,
    HiOutlineX
} from 'react-icons/hi';
import { filterStudents, overviewStats, resultTone, sortStudents } from '../utils/quizResultsView';
import './QuizOverview.css';

const scoreText = (score, maxScore) => (
    score == null ? '–' : `${score}${maxScore != null ? `/${maxScore}` : ''}`
);

/**
 * The whole class at a glance: every assigned student against every question,
 * the same for in-app quizzes and Google Forms.
 */
const QuizOverview = ({ results, loading, error, onRetry, onOpenStudent = null }) => {
    const { t } = useTranslation(['assignments']);
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const [sort, setSort] = useState('name');
    const [expandedIds, setExpandedIds] = useState(() => new Set());
    const [selectedQuestion, setSelectedQuestion] = useState(null);
    const [activeAnswer, setActiveAnswer] = useState(null);

    const data = results || {};
    const students = useMemo(() => data.students || [], [data.students]);
    const questions = useMemo(() => data.questions || [], [data.questions]);
    const summaries = useMemo(() => data.questionSummary || [], [data.questionSummary]);
    const stats = useMemo(() => overviewStats(students), [students]);
    const visibleStudents = useMemo(() => {
        const term = search.trim().toLocaleLowerCase();
        return sortStudents(filterStudents(students, filter).filter((student) => (
            !term || String(student.fullName || '').toLocaleLowerCase().includes(term)
        )), sort);
    }, [students, filter, search, sort]);

    const summaryByKey = new Map(summaries.map((summary) => [summary.questionKey, summary]));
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
        if (tone === 'partial') return <span aria-hidden="true">◐</span>;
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

    const canOpen = (student) => Boolean(onOpenStudent) && student.status !== 'not_started';

    return (
        <section className="qr-overview">
            {loading && !results ? (
                <div className="qr-state" role="status">{t('assignments:quizResults.loading')}</div>
            ) : error && !results ? (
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
                                                            {canOpen(student) ? (
                                                                <button
                                                                    type="button"
                                                                    className="qr-student__name qr-student__open"
                                                                    dir="auto"
                                                                    aria-label={t('assignments:quizResponses.openPaper', { name: student.fullName })}
                                                                    onClick={() => onOpenStudent(student.id)}
                                                                >
                                                                    {student.fullName}
                                                                </button>
                                                            ) : <span className="qr-student__name" dir="auto">{student.fullName}</span>}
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
                                                aria-controls={`qr-overview-${student.id}`}
                                                onClick={() => toggleExpanded(student.id)}
                                            >
                                                <span className="qr-student__name">{student.fullName}</span>
                                                <span className="qr-student__meta">
                                                    <strong dir="ltr">{scoreText(student.score, student.maxScore)}</strong>
                                                    <span className={`qr-chip qr-chip--${student.status}`}>{t(`assignments:quizResults.statuses.${student.status}`)}</span>
                                                </span>
                                                <HiOutlineChevronDown className={expanded ? 'is-open' : ''} aria-hidden="true" />
                                            </button>
                                            {expanded && (
                                                <div id={`qr-overview-${student.id}`}>
                                                    {renderMobileAnswers(student)}
                                                    {canOpen(student) && (
                                                        <button type="button" className="btn btn-outline qr-mobile__open" onClick={() => onOpenStudent(student.id)}>
                                                            {t('assignments:quizResponses.openMarked')}
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </article>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </>
            )}
        </section>
    );
};

export default QuizOverview;
