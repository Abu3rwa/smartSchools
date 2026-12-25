import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { copyText } from '../../../utils/copyText';
import { buildTemplateCsv } from '../../../utils/questionImportCsv';
import {
    LANGUAGE_NAMES,
    MAX_QUESTIONS,
    buildMistakePrompt,
    isFileTooLarge,
    readQuestions
} from './respondModel';
import { readTextFile } from '../../../utils/questionCsvTable';

const COPIED_MS = 2500;

const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', buildTemplateCsv()], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'question-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
};

const PromptStep = ({ mistakes, count, onCount, language, onLanguage, t }) => {
    const [copied, setCopied] = useState('');
    const prompt = mistakes.data ? buildMistakePrompt({ context: mistakes.data, count, language }) : '';

    useEffect(() => {
        if (copied !== 'yes') return undefined;
        const timer = setTimeout(() => setCopied(''), COPIED_MS);
        return () => clearTimeout(timer);
    }, [copied]);

    const copy = async () => setCopied(await copyText(prompt) ? 'yes' : 'failed');
    const counts = [...new Set([4, 6, 10, count])].sort((a, b) => a - b);

    return (
        <li>
            <h4>{t('import.copyTitle')}</h4>
            <p className="rs-hint">{t('import.copyText')}</p>
            <div className="rs-two">
                <label>
                    <span className="rs-label">{t('import.howMany')}</span>
                    <select className="rs-input" value={count} onChange={(event) => onCount(Number(event.target.value))}>
                        {counts.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                </label>
                <label>
                    <span className="rs-label">{t('import.language')}</span>
                    <select className="rs-input" value={language} onChange={(event) => onLanguage(event.target.value)}>
                        {Object.keys(LANGUAGE_NAMES).map((value) => <option key={value} value={value}>{t(`languages.${value}`)}</option>)}
                    </select>
                </label>
            </div>
            {mistakes.error ? (
                <div className="rs-box error" role="alert">
                    <b>{t('mistakes.failed')}</b>
                    <button type="button" className="rs-btn small" onClick={mistakes.retry}>{t('retry')}</button>
                </div>
            ) : (
                <button type="button" className="rs-btn" data-focus="import" onClick={copy} disabled={!prompt}>
                    {!prompt && t('import.preparing')}
                    {prompt && (copied === 'yes' ? t('import.copied') : t('import.copy'))}
                </button>
            )}
            <span className="rs-sr" role="status">{copied === 'yes' ? t('import.copied') : ''}</span>
            {copied === 'failed' && <p className="rs-problem" role="alert">{t('import.copyFailed')}</p>}
            {prompt && (
                <details className="rs-more" open={copied === 'failed' || undefined}>
                    <summary>{t('import.seePrompt')}</summary>
                    <pre tabIndex={0} dir="ltr">{prompt}</pre>
                </details>
            )}
        </li>
    );
};

const ResultList = ({ result, t }) => (
    <ul className="rs-results">
        {[...result.problems, ...result.ready].map(({ line, question, errors }) => (
            <li key={line} className={errors.length > 0 ? 'bad' : ''}>
                <bdi>{question.questionText || t('import.noText')}</bdi>
                <small>
                    {errors.length > 0
                        ? t('import.lineProblem', { line, problem: errors.map((error) => t(`import.problems.${error.code}`)).join(' ') })
                        : t(`types.${question.questionType}`)}
                </small>
            </li>
        ))}
    </ul>
);

/** Three steps: copy the prompt, use it in any AI tool, bring the questions back. */
const QuestionImport = ({ mistakes, count, onCount, language, onLanguage, existingCount, onAdd, onBack, onPending }) => {
    const { t } = useTranslation('respond');
    const fileRef = useRef(null);
    const [text, setText] = useState('');
    const [fileName, setFileName] = useState('');
    const [result, setResult] = useState(null);
    const [replace, setReplace] = useState(false);
    const readyCount = result?.ready.length || 0;

    useEffect(() => {
        onPending(readyCount > 0);
        return () => onPending(false);
    }, [onPending, readyCount]);

    const read = (value, name = '') => {
        setFileName(name);
        setResult(value.trim() ? readQuestions(value) : null);
    };
    const readFile = async (event) => {
        const [file] = event.target.files;
        event.target.value = '';
        if (!file) return;
        setText('');
        if (isFileTooLarge(file)) {
            setFileName(file.name);
            setResult({ fatal: 'fileTooLarge', ready: [], problems: [] });
            return;
        }
        try {
            read(await readTextFile(file), file.name);
        } catch {
            setResult({ fatal: 'readFailed', ready: [], problems: [] });
        }
    };

    return (
        <div className="rs-import">
            <div className="rs-import-head">
                <b>{t('import.title')}</b>
                <button type="button" className="rs-link" onClick={onBack}>{t('back')}</button>
            </div>
            <ol>
                <PromptStep mistakes={mistakes} count={count} onCount={onCount} language={language} onLanguage={onLanguage} t={t} />
                <li>
                    <h4>{t('import.useTitle')}</h4>
                    <p className="rs-hint">{t('import.useText')}</p>
                </li>
                <li>
                    <h4>{t('import.bringTitle')}</h4>
                    <label>
                        <span className="rs-label">{t('import.paste')}</span>
                        <textarea
                            className="rs-input rs-area"
                            dir="auto"
                            rows={3}
                            value={text}
                            onChange={(event) => {
                                setText(event.target.value);
                                read(event.target.value);
                            }}
                        />
                    </label>
                    <div className="rs-row-actions">
                        <button type="button" className="rs-btn small" onClick={() => fileRef.current?.click()}>{t('import.file')}</button>
                        <button type="button" className="rs-btn small" onClick={downloadTemplate}>{t('import.template')}</button>
                        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={readFile} />
                    </div>
                </li>
            </ol>
            <div aria-live="polite">
                {result?.fatal && (
                    <div className="rs-box error"><b>{t('import.unreadable')}</b>{t(`import.fatal.${result.fatal}`)}</div>
                )}
                {result && !result.fatal && (
                    <>
                        <b>
                            {t('import.ready', { count: readyCount })}
                            {result.problems.length > 0 && ` · ${t('import.withProblem', { count: result.problems.length })}`}
                        </b>
                        {fileName && <p className="rs-hint"><bdi>{fileName}</bdi></p>}
                        <ResultList result={result} t={t} />
                    </>
                )}
            </div>
            {readyCount > 0 && (
                <>
                    {existingCount > 0 && (
                        <div className="rs-seg" role="group" aria-label={t('import.modeLabel')}>
                            <button type="button" aria-pressed={!replace} onClick={() => setReplace(false)}>
                                {t('import.addTo', { count: existingCount })}
                            </button>
                            <button type="button" aria-pressed={replace} onClick={() => setReplace(true)}>{t('import.onlyThese')}</button>
                        </div>
                    )}
                    {readyCount > MAX_QUESTIONS && <p className="rs-hint">{t('import.tooMany', { max: MAX_QUESTIONS })}</p>}
                    <button
                        type="button"
                        className="rs-btn primary"
                        onClick={() => onAdd(result.ready.map((row) => row.question), { replace })}
                    >
                        {replace ? t('import.use', { count: readyCount }) : t('import.add', { count: readyCount })}
                    </button>
                </>
            )}
        </div>
    );
};

export default QuestionImport;
