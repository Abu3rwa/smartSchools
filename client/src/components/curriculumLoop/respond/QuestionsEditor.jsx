import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import curriculumLoopService from '../../../services/curriculumLoopService';
import QuestionForm from './QuestionForm';
import QuestionImport from './QuestionImport';
import useMistakes from './useMistakes';
import { answerView, createKey, defaultLanguage, toEntries } from './respondModel';

const NEW_QUESTION = 'new';
const DEFAULT_COUNT = 6;

export const AnswerLines = ({ question, t }) => {
    const { choices, answers } = answerView(question);
    if (choices.length === 0) {
        return <p className="rs-answer">{t('question.answer')} <bdi>{answers.join('; ')}</bdi></p>;
    }
    return (
        <ul className="rs-answers">
            {choices.map((choice, index) => (
                <li key={index} className={choice.right ? 'right' : ''}>
                    <bdi>{choice.isWord ? t(`words.${choice.text}`) : choice.text}</bdi>
                    {choice.right && <span>{` ✓ ${t('question.right')}`}</span>}
                </li>
            ))}
        </ul>
    );
};

const reasonText = (reason, soloName, t) => {
    const text = reason.kind === 'choice' ? reason.choice : reason.question;
    if (soloName) return t(`question.soloReason.${reason.kind}`, { name: soloName, text });
    return t(`question.reason.${reason.kind}`, { missed: reason.count, answered: reason.answered, text });
};

const QuestionRow = ({ entry, number, soloName, onEdit, onRemove, t }) => {
    const { question, source, reason } = entry;
    return (
        <details className="rs-question">
            <summary data-focus={entry.key}>
                <i>{number}</i>
                <span><bdi>{question.questionText}</bdi></span>
                {source !== 'ready' && <em className={`rs-source ${source}`}>{t(`question.sources.${source}`)}</em>}
            </summary>
            <div className="rs-question-body">
                {question.passageText && (
                    <p className="rs-hint"><bdi>{question.passageTitle || t('question.hasText')}</bdi></p>
                )}
                {question.instruction && <p className="rs-hint"><bdi>{question.instruction}</bdi></p>}
                <AnswerLines question={question} t={t} />
                {reason && <p className="rs-why">{reasonText(reason, soloName, t)}</p>}
                <div className="rs-row-actions">
                    <button type="button" className="rs-link" onClick={onEdit} aria-label={t('question.editNumber', { number })}>
                        {t('question.edit')}
                    </button>
                    <button type="button" className="rs-link danger" onClick={onRemove} aria-label={t('question.removeNumber', { number })}>
                        {t('question.remove')}
                    </button>
                </div>
            </div>
        </details>
    );
};

const MistakesView = ({ mistakes, studentCount, soloName, t }) => (
    <details className="rs-more" onToggle={(event) => event.currentTarget.open && mistakes.load()}>
        <summary>{t('mistakes.see')}</summary>
        {mistakes.error && (
            <p className="rs-problem">
                {t('mistakes.failed')} <button type="button" className="rs-link" onClick={mistakes.retry}>{t('retry')}</button>
            </p>
        )}
        {!mistakes.data && !mistakes.error && <p className="rs-hint" role="status">{t('mistakes.loading')}</p>}
        {mistakes.data && (
            <ul className="rs-mistakes">
                <li><b>{t('mistakes.skill')}</b> <bdi>{mistakes.data.standard.name}</bdi></li>
                {mistakes.data.mistakes.length === 0 && <li>{t('mistakes.onlyTotals')}</li>}
                {mistakes.data.mistakes.map((mistake) => (
                    <li key={mistake.ref}>
                        <b>{t('mistakes.missed')}</b> <bdi>{mistake.question}</bdi>
                        {mistake.choices.map((choice) => (
                            <span key={choice.text}>
                                {soloName
                                    ? t('question.soloChose', { name: soloName, text: choice.text })
                                    : t('question.chose', { missed: choice.count, answered: mistake.answered, text: choice.text })}
                            </span>
                        ))}
                    </li>
                ))}
                <li><b>{t('mistakes.names')}</b> {t('mistakes.noNames', { count: studentCount })}</li>
            </ul>
        )}
    </details>
);

/**
 * The questions to send: read, edit, remove or add them. Used for a group, for
 * one student and for a live lesson. `onBlocked` tells the window why Send has
 * to wait, for example while a question is being edited.
 */
const QuestionsEditor = ({
    title,
    entries,
    onChange,
    onAdd,
    onBlocked,
    scope,
    studentIds,
    subject,
    soloName = '',
    missing = 0,
    writeNote = '',
    avoid,
    hint = '',
    disabled = false
}) => {
    const { t } = useTranslation('respond');
    const rootRef = useRef(null);
    const nextFocus = useRef('');
    const alive = useRef(true);
    const [view, setView] = useState('list');
    const [editing, setEditing] = useState('');
    const [removed, setRemoved] = useState(null);
    const [shortfall, setShortfall] = useState(null);
    const [language, setLanguage] = useState(() => defaultLanguage(subject));
    const [chosenCount, setChosenCount] = useState(0);
    const [importReady, setImportReady] = useState(false);
    const mistakes = useMistakes({ scope, studentIds });
    const count = chosenCount || missing || DEFAULT_COUNT;

    let blocked = '';
    if (view === 'writing') blocked = 'writing';
    else if (editing) blocked = 'editing';
    else if (view === 'import' && importReady) blocked = 'addImported';

    useEffect(() => {
        onBlocked(blocked);
    }, [blocked, onBlocked]);

    useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; };
    }, []);

    useEffect(() => {
        if (!nextFocus.current) return;
        rootRef.current?.querySelector(`[data-focus="${nextFocus.current}"]`)?.focus();
        nextFocus.current = '';
    });

    const show = (nextView, focus) => {
        nextFocus.current = focus;
        setRemoved(null);
        setView(nextView);
    };
    const showList = (focus = 'add') => {
        setChosenCount(0);
        show('list', focus);
    };
    const startImport = () => {
        mistakes.load();
        show('import', 'import');
    };
    const onPending = useCallback((pending) => setImportReady(pending), []);

    const add = (questions, source, options) => {
        const added = toEntries(questions, source);
        setShortfall(null);
        onAdd(added, options);
        showList(added[0].key);
    };

    const write = async () => {
        setShortfall(null);
        show('writing', 'writing');
        try {
            const { questions, requested } = await curriculumLoopService.writeQuestions({
                scope, studentIds, count, language, avoid
            });
            if (!alive.current) return;
            add(questions, 'ai');
            if (questions.length < requested) setShortfall({ written: questions.length, requested });
        } catch {
            if (!alive.current) return;
            setShortfall({ written: 0, requested: count });
            showList('add');
        }
    };

    const saveNew = (question) => {
        const entry = { key: createKey(), source: 'mine', reason: null, question };
        onChange([...entries, entry]);
        setEditing('');
        nextFocus.current = entry.key;
    };
    const saveEdit = (question) => {
        onChange(entries.map((entry) => (entry.key === editing ? { ...entry, question } : entry)));
        nextFocus.current = editing;
        setEditing('');
    };
    const cancelEdit = () => {
        nextFocus.current = editing === NEW_QUESTION ? 'add' : editing;
        setEditing('');
    };
    const edit = (key) => {
        setView('list');
        setRemoved(null);
        setEditing(key);
        nextFocus.current = 'form';
    };
    const remove = (index) => {
        setRemoved({ index, entry: entries[index] });
        onChange(entries.filter((_, position) => position !== index));
        nextFocus.current = 'undo';
    };
    const undoRemove = () => {
        onChange([...entries.slice(0, removed.index), removed.entry, ...entries.slice(removed.index)]);
        nextFocus.current = removed.entry.key;
        setRemoved(null);
    };

    const isEmpty = entries.length === 0;
    const showAdders = view === 'add' || (view === 'list' && isEmpty && !editing);

    return (
        <section className="rs-section" ref={rootRef} aria-label={title}>
            <h3>
                <span>{title}{!isEmpty && ` (${entries.length})`}</span>
                {!isEmpty && view === 'list' && !editing && (
                    <button type="button" className="rs-link" data-focus="add" onClick={() => show('add', 'first-way')}>{t('add.open')}</button>
                )}
            </h3>

            {shortfall && view !== 'writing' && (
                <div className="rs-box error" role="alert">
                    <b>{t(shortfall.written > 0 ? 'writing.some' : 'writing.none', shortfall)}</b>
                    {t(shortfall.written > 0 ? 'writing.someText' : 'writing.noneText')}
                    <button type="button" className="rs-btn small" onClick={write}>{t('retry')}</button>
                </div>
            )}

            {view === 'writing' && (
                <div className="rs-box" role="status" tabIndex={-1} data-focus="writing">
                    <b>{t('writing.title', { count })}</b>
                    {t('writing.text')}
                    <div className="rs-bar"><i /></div>
                </div>
            )}

            {view === 'import' && (
                <QuestionImport
                    mistakes={mistakes}
                    count={count}
                    onCount={setChosenCount}
                    language={language}
                    onLanguage={setLanguage}
                    existingCount={entries.length}
                    onAdd={(questions, options) => add(questions, 'csv', options)}
                    onBack={() => showList()}
                    onPending={onPending}
                />
            )}

            {showAdders && (
                <div className="rs-ways">
                    {isEmpty && <div className="rs-box"><b>{t('add.noneTitle')}</b>{t('add.noneText')}</div>}
                    <div className="rs-two">
                        <span className="rs-label rs-inline">{t('import.language')}</span>
                        <div className="rs-seg" role="group" aria-label={t('import.language')}>
                            {['en', 'ar'].map((value) => (
                                <button key={value} type="button" aria-pressed={language === value} onClick={() => setLanguage(value)}>
                                    {t(`languages.${value}`)}
                                </button>
                            ))}
                        </div>
                    </div>
                    <button type="button" className="rs-way" data-focus="first-way" onClick={write} disabled={disabled}>
                        <b>{soloName ? t('add.writeSolo', { count, name: soloName }) : t('add.write', { count })}</b>
                        <span>{writeNote} {t('add.writeText')}</span>
                    </button>
                    <MistakesView mistakes={mistakes} studentCount={studentIds.length} soloName={soloName} t={t} />
                    <button type="button" className="rs-way" onClick={startImport} disabled={disabled}>
                        <b>{t('add.import')}</b><span>{t('add.importText')}</span>
                    </button>
                    <button type="button" className="rs-way" data-focus={isEmpty ? 'add' : undefined} onClick={() => edit(NEW_QUESTION)}>
                        <b>{t('add.own')}</b><span>{t('add.ownText')}</span>
                    </button>
                    {!isEmpty && <button type="button" className="rs-link" onClick={() => showList()}>{t('cancel')}</button>}
                </div>
            )}

            {removed && (
                <div className="rs-removed" role="status">
                    <span>{t('question.removed')}</span>
                    <button type="button" className="rs-link" data-focus="undo" onClick={undoRemove}>{t('undo')}</button>
                </div>
            )}

            {entries.map((entry, index) => (editing === entry.key ? (
                <QuestionForm key={entry.key} question={entry.question} number={index + 1} onSave={saveEdit} onCancel={cancelEdit} />
            ) : (
                <QuestionRow
                    key={entry.key}
                    entry={entry}
                    number={index + 1}
                    soloName={soloName}
                    onEdit={() => edit(entry.key)}
                    onRemove={() => remove(index)}
                    t={t}
                />
            )))}
            {editing === NEW_QUESTION && <QuestionForm onSave={saveNew} onCancel={cancelEdit} />}
            {!isEmpty && view === 'list' && !editing && missing > 0 && <p className="rs-hint">{t('add.fewer')}</p>}
            {!isEmpty && view === 'list' && !editing && hint && <p className="rs-hint">{hint}</p>}
        </section>
    );
};

export default QuestionsEditor;
