import { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
    HiOutlineCheckCircle,
    HiOutlineClipboardList,
    HiOutlineDownload,
    HiOutlineInformationCircle,
    HiOutlinePlus,
    HiOutlineTrash,
    HiOutlineUpload,
    HiOutlineX
} from 'react-icons/hi';
import { useTranslation } from 'react-i18next';
import InfoTip from '../../../../components/common/InfoTip';
import { needsPassage } from '../../../../utils/questionPassages';
import QuestionPoolDefinitionFields from '../../../../components/assessment/QuestionPoolDefinitionFields';
import StandardPicker from '../../../../components/standards/StandardPicker';
import {
    MAX_IN_APP_QUESTIONS,
    createInAppQuestion,
    getBlankTokenIds,
    normalizeInAppOptions,
    normalizeInAppQuestion,
    IN_APP_QUIZ_TYPES,
    splitAcceptedAnswers,
    toggleMultipleChoiceAnswer,
    toggleMultipleSelectAnswer,
    removePassage,
    updatePassage
} from '../utils/inAppQuizQuestions';
import {
    MAX_IMPORT_FILE_BYTES,
    buildInAppQuizQuestionCsvTemplate,
    parseInAppQuizQuestionCsv
} from '../utils/inAppQuizQuestionCsv';
import { PRACTICE_MAX_OPTIONS, PRACTICE_MIN_OPTIONS } from '../../../../constants/practiceQuestionTypes';
import { readTextFile } from '../../../../utils/questionCsvTable';

const MULTIPLE_CHOICE_MAX_OPTIONS = 4;

/**
 * A list of answers typed as one text. The text is kept as typed, so a space
 * or a new line is not lost before the next word arrives.
 */
const AnswerListInput = ({ answers, separator, joiner, onChange, multiline = false, ...props }) => {
    const [draft, setDraft] = useState(null);
    const Field = multiline ? 'textarea' : 'input';
    return (
        <Field
            {...props}
            value={draft ?? answers.join(joiner)}
            onChange={(event) => {
                setDraft(event.target.value);
                onChange(splitAcceptedAnswers(event.target.value, separator));
            }}
            onBlur={() => setDraft(null)}
        />
    );
};

const createEmpty = (questionType) => createInAppQuestion(questionType);

const createOptionRow = () => ({ label: '', text: '' });

const InAppQuizQuestionEditor = ({
    questions = [],
    onChange,
    disabled = false,
    subjectId = '',
    gradeLevel = '',
    classId = '',
    academicYear = ''
}) => {
    const { t } = useTranslation(['assignments', 'standardAssign']);
    const fileInputRef = useRef(null);
    const [importingCsv, setImportingCsv] = useState(false);

    const downloadTemplate = () => {
        const blob = new Blob([buildInAppQuizQuestionCsvTemplate()], { type: 'text/csv;charset=utf-8' });
        const url = window.URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'in-app-quiz-questions-sample.csv';
        anchor.click();
        window.URL.revokeObjectURL(url);
    };

    const importQuestions = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (!/\.csv$/i.test(file.name)) {
            toast.error(t('assignments:inAppQuiz.csv.invalidFile'));
            return;
        }
        if (file.size > MAX_IMPORT_FILE_BYTES) {
            toast.error(t('assignments:inAppQuiz.csv.fileTooLarge'));
            return;
        }
        if (questions.length > 0 && !window.confirm(t('assignments:inAppQuiz.csv.replaceConfirm'))) return;

        setImportingCsv(true);
        try {
            const imported = parseInAppQuizQuestionCsv(await readTextFile(file));
            onChange(imported);
            toast.success(t('assignments:inAppQuiz.csv.imported', { count: imported.length }));
        } catch (error) {
            toast.error(
                error?.code
                    ? t(`assignments:inAppQuiz.csv.errors.${error.code}`, {
                        ...error.params,
                        defaultValue: t('assignments:inAppQuiz.csv.failed')
                    })
                    : t('assignments:inAppQuiz.csv.failed')
            );
        } finally {
            setImportingCsv(false);
        }
    };

    const view = useMemo(
        () => questions.map((question) => normalizeInAppQuestion(question)),
        [questions]
    );

    const updateAt = (index, nextQuestion) => {
        onChange(questions.map((question, currentIndex) => (currentIndex === index ? nextQuestion : question)));
    };

    const patchAt = (index, patch) => {
        updateAt(index, { ...normalizeInAppQuestion(questions[index]), ...patch });
    };

    const addQuestion = () => {
        if (questions.length >= MAX_IN_APP_QUESTIONS) return;
        onChange([...questions, createEmpty('multiple_choice')]);
    };

    const insertQuestion = (questionType) => {
        if (questions.length >= MAX_IN_APP_QUESTIONS) return;
        onChange([...questions, createEmpty(questionType)]);
    };

    const removeQuestion = (index) => {
        const question = normalizeInAppQuestion(questions[index]);
        const hasContent = Boolean(question.questionText);
        if (hasContent && !window.confirm(t('assignments:inAppQuiz.removeConfirm', { number: index + 1 }))) {
            return;
        }
        onChange(questions.filter((_, currentIndex) => currentIndex !== index));
    };

    const changeType = (index, questionType) => {
        const current = normalizeInAppQuestion(questions[index]);
        updateAt(index, {
            ...createEmpty(questionType),
            questionText: current.questionText,
            standard: current.standard || '',
            ...(current.passageId
                ? { passageId: current.passageId, passageTitle: current.passageTitle, passageText: current.passageText }
                : {}),
            ...(current.explanation ? { explanation: current.explanation } : {}),
            ...(current.instruction ? { instruction: current.instruction } : {})
        });
    };

    const changeOptionText = (index, optionIndex, value) => {
        const question = view[index];
        const options = question.options.map((option, currentIndex) => (
            currentIndex === optionIndex ? { ...option, text: value } : option
        ));
        const filledLabels = new Set(options.filter((option) => String(option.text).trim()).map((option) => option.label));
        const correctAnswer = filledLabels.has(question.correctAnswer) ? question.correctAnswer : '';
        patchAt(index, { options, correctAnswer });
    };

    const addOption = (index, max) => {
        const question = view[index];
        if (question.options.length >= max) return;
        patchAt(index, { options: normalizeInAppOptions([...question.options, createOptionRow()], { max }) });
    };

    const removeOption = (index, optionIndex) => {
        const question = view[index];
        if (question.options.length <= PRACTICE_MIN_OPTIONS) return;
        const removed = question.options[optionIndex];
        const remaining = normalizeInAppOptions(
            question.options.filter((_, currentIndex) => currentIndex !== optionIndex),
            { max: question.questionType === 'multiple_choice' ? MULTIPLE_CHOICE_MAX_OPTIONS : PRACTICE_MAX_OPTIONS }
        );
        const validLabels = new Set(remaining.map((option) => option.label));
        const correctAnswer = question.questionType === 'multiple_choice'
            ? (removed.label === question.correctAnswer || !validLabels.has(question.correctAnswer) ? '' : question.correctAnswer)
            : question.correctAnswer
                .split('|')
                .filter((label) => validLabels.has(label))
                .join('|');
        patchAt(index, { options: remaining, correctAnswer });
    };

    const setBlankAnswer = (index, blankId, value) => {
        const question = view[index];
        const blanks = getBlankTokenIds(question.questionText).map((id) => ({
            id,
            accepts: id === blankId
                ? value
                : (question.blanks.find((blank) => blank.id === id)?.accepts || [])
        }));
        patchAt(index, { blanks });
    };

    const patchPair = (index, pairIndex, patch) => {
        const question = view[index];
        patchAt(index, {
            matchingPairs: question.matchingPairs.map((pair, currentIndex) => (
                currentIndex === pairIndex ? { ...pair, ...patch } : pair
            ))
        });
    };

    const addPair = (index) => {
        const question = view[index];
        patchAt(index, { matchingPairs: [...question.matchingPairs, createOptionRow()] });
    };

    const removePair = (index, pairIndex) => {
        const question = view[index];
        if (question.matchingPairs.length <= 1) return;
        patchAt(index, { matchingPairs: question.matchingPairs.filter((_, currentIndex) => currentIndex !== pairIndex) });
    };

    const totalMarks = questions.length;

    const renderChoices = (index, question, { multiple, max }) => {
        const toggle = (label) => {
            const correctAnswer = multiple
                ? toggleMultipleSelectAnswer(question.correctAnswer, label)
                : toggleMultipleChoiceAnswer(question.correctAnswer, label);
            patchAt(index, { correctAnswer });
        };
        return (
            <div className="quiz-options" role="group" aria-label={t('assignments:inAppQuiz.options')}>
                <div className="quiz-options__head">
                    <span className="quiz-options__title">{t('assignments:inAppQuiz.options')}</span>
                    <span className="quiz-options__hint">
                        {multiple ? t('assignments:inAppQuiz.optionsHelpMultiple') : t('assignments:inAppQuiz.optionsHelp')}
                    </span>
                </div>
                <div className="quiz-options__list">
                    {question.options.map((option, optionIndex) => {
                        const checked = multiple
                            ? question.correctAnswer.split('|').includes(option.label)
                            : question.correctAnswer === option.label;
                        return (
                            <div className="quiz-option" key={option.label}>
                                <input
                                    type={multiple ? 'checkbox' : 'radio'}
                                    name={multiple ? undefined : `inapp-correct-${index}`}
                                    checked={checked}
                                    disabled={disabled || !String(option.text).trim()}
                                    onChange={() => toggle(option.label)}
                                    aria-label={t('assignments:inAppQuiz.markCorrect')}
                                    title={t('assignments:inAppQuiz.markCorrect')}
                                />
                                <input
                                    type="text"
                                    className="quiz-option__input"
                                    maxLength={500}
                                    value={option.text}
                                    placeholder={t('assignments:inAppQuiz.optionPlaceholder', { number: optionIndex + 1 })}
                                    onChange={(event) => changeOptionText(index, optionIndex, event.target.value)}
                                />
                                <button
                                    type="button"
                                    className="quiz-option__remove"
                                    disabled={disabled || question.options.length <= PRACTICE_MIN_OPTIONS}
                                    onClick={() => removeOption(index, optionIndex)}
                                    aria-label={t('assignments:inAppQuiz.removeOption')}
                                    title={t('assignments:inAppQuiz.removeOption')}
                                >
                                    <HiOutlineX aria-hidden="true" />
                                </button>
                            </div>
                        );
                    })}
                </div>
                <button
                    type="button"
                    className="btn btn-outline btn-sm quiz-options__add"
                    disabled={disabled || question.options.length >= max}
                    onClick={() => addOption(index, max)}
                >
                    <HiOutlinePlus />
                    {t('assignments:inAppQuiz.addOption')}
                </button>
            </div>
        );
    };

    return (
        <section className="quiz-builder" aria-labelledby="in-app-quiz-builder-title">
            <header className="quiz-builder__head">
                <div className="quiz-builder__intro">
                    <span className="quiz-builder__icon" aria-hidden="true">
                        <HiOutlineClipboardList />
                    </span>
                    <div>
                        <h4 id="in-app-quiz-builder-title" className="quiz-builder__title">
                            {t('assignments:inAppQuiz.questionsTitle')}
                            <InfoTip
                                text={t('assignments:inAppQuiz.questionsHelp')}
                                label={t('assignments:inAppQuiz.questionsTitle')}
                                disabled={disabled}
                            />
                        </h4>
                    </div>
                </div>
                <div className="quiz-builder__actions">
                    <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={disabled || importingCsv}
                        onClick={downloadTemplate}
                    >
                        <HiOutlineDownload />
                        {t('assignments:inAppQuiz.csv.downloadTemplate')}
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={disabled || importingCsv}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <HiOutlineUpload />
                        {importingCsv
                            ? t('assignments:inAppQuiz.csv.importing')
                            : t('assignments:inAppQuiz.csv.import')}
                    </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        hidden
                        aria-label={t('assignments:inAppQuiz.csv.import')}
                        onChange={importQuestions}
                    />
                    <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={disabled || questions.length >= MAX_IN_APP_QUESTIONS}
                        onClick={addQuestion}
                    >
                        <HiOutlinePlus />
                        {t('assignments:inAppQuiz.addQuestion')}
                    </button>
                </div>
            </header>

            <div className="quiz-builder__toolbar">
                <div className="quiz-builder__stats">
                    <span className="quiz-builder__stat">
                        <strong>{questions.length}</strong>
                        {t('assignments:inAppQuiz.statQuestions')}
                    </span>
                    <span className="quiz-builder__stat">
                        <strong>{totalMarks}</strong>
                        {t('assignments:inAppQuiz.totalMarks')}
                        <InfoTip
                            text={t('assignments:inAppQuiz.marksHelp')}
                            label={t('assignments:inAppQuiz.marksHelpTitle')}
                        />
                    </span>
                </div>
            </div>

            {questions.length === 0 ? (
                <div className="quiz-builder__empty">
                    <span className="quiz-builder__empty-icon" aria-hidden="true">
                        <HiOutlineClipboardList />
                    </span>
                    <strong>{t('assignments:inAppQuiz.emptyTitle')}</strong>
                    <p>{t('assignments:inAppQuiz.emptyHelp')}</p>
                    <div className="quiz-builder__empty-actions">
                        {IN_APP_QUIZ_TYPES.map((type) => (
                            <button
                                key={type}
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={disabled}
                                onClick={() => insertQuestion(type)}
                            >
                                {t(`assignments:inAppQuiz.types.${type}`)}
                            </button>
                        ))}
                    </div>
                </div>
            ) : (
                <>
                    <div className="quiz-builder__list">
                        {view.map((question, index) => (
                            <fieldset
                                className="quiz-question"
                                key={`in-app-question-${index}`}
                                disabled={disabled}
                            >
                                <legend className="quiz-question__legend">
                                    {t('assignments:inAppQuiz.questionNumber', { number: index + 1 })}
                                </legend>
                                <header className="quiz-question__head">
                                    <span className="quiz-question__number" aria-hidden="true">{index + 1}</span>
                                    <div className="quiz-question__meta">
                                        <span className="quiz-question__type">
                                            {t(`assignments:inAppQuiz.types.${question.questionType}`)}
                                        </span>
                                        <span className="quiz-question__points">
                                            {t('assignments:inAppQuiz.markBadge', { count: 1 })}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        className="quiz-question__remove"
                                        disabled={disabled}
                                        onClick={() => removeQuestion(index)}
                                        aria-label={t('assignments:inAppQuiz.removeQuestion')}
                                        title={t('assignments:inAppQuiz.removeQuestion')}
                                    >
                                        <HiOutlineTrash aria-hidden="true" />
                                    </button>
                                </header>

                                <div className="quiz-question__body">
                                    <label className="quiz-field">
                                        <span>{t('assignments:inAppQuiz.prompt')}</span>
                                        <textarea
                                            required
                                            rows={question.questionType === 'fill_in_blank' ? 3 : 2}
                                            maxLength={12000}
                                            value={question.questionText}
                                            onChange={(event) => patchAt(index, { questionText: event.target.value })}
                                        />
                                    </label>

                                    {question.instruction && (
                                        <label className="quiz-field">
                                            <span>{t('assignments:inAppQuiz.instructionOptional')}</span>
                                            <input
                                                type="text"
                                                maxLength={500}
                                                value={question.instruction}
                                                onChange={(event) => patchAt(index, { instruction: event.target.value })}
                                            />
                                        </label>
                                    )}

                                    {question.passageId ? (
                                        <div className="quiz-short-answer">
                                            <label className="quiz-field">
                                                <span>{t('assignments:inAppQuiz.passage.title')}</span>
                                                <input
                                                    type="text"
                                                    maxLength={220}
                                                    value={question.passageTitle}
                                                    onChange={(event) => onChange(updatePassage(questions, index, { passageTitle: event.target.value }))}
                                                />
                                            </label>
                                            <label className="quiz-field">
                                                <span>{t('assignments:inAppQuiz.passage.text')}</span>
                                                <textarea
                                                    rows={6}
                                                    maxLength={12000}
                                                    value={question.passageText}
                                                    onChange={(event) => onChange(updatePassage(questions, index, { passageText: event.target.value }))}
                                                />
                                            </label>
                                            <p className="quiz-options__hint">{t('assignments:inAppQuiz.passage.help')}</p>
                                            <button
                                                type="button"
                                                className="btn btn-outline btn-sm quiz-options__add"
                                                onClick={() => onChange(removePassage(questions, index))}
                                            >
                                                <HiOutlineTrash />
                                                {t('assignments:inAppQuiz.passage.remove')}
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="quiz-builder__actions">
                                            <button
                                                type="button"
                                                className="btn btn-outline btn-sm quiz-options__add"
                                                onClick={() => onChange(updatePassage(questions, index, { passageTitle: '', passageText: '' }))}
                                            >
                                                <HiOutlinePlus />
                                                {t('assignments:inAppQuiz.passage.add')}
                                            </button>
                                            {view[index - 1]?.passageText && (
                                                <button
                                                    type="button"
                                                    className="btn btn-outline btn-sm quiz-options__add"
                                                    onClick={() => {
                                                        const { passageId, passageTitle, passageText } = view[index - 1];
                                                        patchAt(index, { passageId, passageTitle, passageText });
                                                    }}
                                                >
                                                    {t('assignments:inAppQuiz.passage.same', { number: index })}
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    {needsPassage(question) && (
                                        <div className="quiz-callout" role="note">
                                            <HiOutlineInformationCircle aria-hidden="true" />
                                            <p>{t('assignments:inAppQuiz.passage.missing')}</p>
                                        </div>
                                    )}

                                    <div className="quiz-question__settings">
                                        <label className="quiz-field">
                                            <span>{t('assignments:inAppQuiz.questionType')}</span>
                                            <select
                                                value={question.questionType}
                                                onChange={(event) => changeType(index, event.target.value)}
                                            >
                                                {IN_APP_QUIZ_TYPES.map((type) => (
                                                    <option key={type} value={type}>
                                                        {t(`assignments:inAppQuiz.types.${type}`)}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <div className="quiz-field">
                                            <span className="quiz-field__label">{t('assignments:inAppQuiz.standard')}</span>
                                            <StandardPicker
                                                value={question.standard}
                                                onChange={(standard) => patchAt(index, { standard })}
                                                subjectId={subjectId}
                                                gradeLevel={gradeLevel}
                                                classId={classId}
                                                academicYear={academicYear}
                                                disabled={disabled}
                                                allowNone
                                                ariaLabel={t('assignments:inAppQuiz.standard')}
                                            />
                                        </div>
                                    </div>

                                    {question.questionType === 'multiple_choice' && renderChoices(index, question, {
                                        multiple: false,
                                        max: MULTIPLE_CHOICE_MAX_OPTIONS
                                    })}

                                    {question.questionType === 'multiple_select' && renderChoices(index, question, {
                                        multiple: true,
                                        max: PRACTICE_MAX_OPTIONS
                                    })}

                                    {question.questionType === 'true_false' && (
                                        <div className="quiz-truefalse">
                                            <span className="quiz-field__label">{t('assignments:inAppQuiz.correctAnswer')}</span>
                                            <div className="quiz-truefalse__choices" role="group" aria-label={t('assignments:inAppQuiz.correctAnswer')}>
                                                {['true', 'false'].map((choice) => {
                                                    const isActive = question.correctAnswer === choice;
                                                    return (
                                                        <button
                                                            key={choice}
                                                            type="button"
                                                            className={`quiz-truefalse__choice${isActive ? ' is-active' : ''}`}
                                                            aria-pressed={isActive}
                                                            disabled={disabled}
                                                            onClick={() => patchAt(index, { correctAnswer: choice })}
                                                        >
                                                            {isActive && <HiOutlineCheckCircle aria-hidden="true" />}
                                                            {t(`assignments:inAppQuiz.${choice}`)}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {question.questionType === 'short_answer' && (
                                        <div className="quiz-short-answer">
                                            <label className="quiz-field">
                                                <span>{t('assignments:inAppQuiz.acceptedAnswers')}</span>
                                                <AnswerListInput
                                                    multiline
                                                    rows={3}
                                                    maxLength={2000}
                                                    answers={question.acceptableAnswers || []}
                                                    separator={'\n'}
                                                    joiner={'\n'}
                                                    placeholder={t('assignments:inAppQuiz.acceptedAnswersPlaceholder')}
                                                    onChange={(acceptableAnswers) => patchAt(index, {
                                                        acceptableAnswers,
                                                        correctAnswer: acceptableAnswers[0] || question.modelAnswer || ''
                                                    })}
                                                />
                                            </label>
                                            <label className="quiz-field">
                                                <span>{t('assignments:inAppQuiz.modelAnswerOptional')}</span>
                                                <textarea
                                                    rows={2}
                                                    maxLength={2000}
                                                    value={question.modelAnswer || ''}
                                                    placeholder={t('assignments:inAppQuiz.modelAnswerPlaceholder')}
                                                    onChange={(event) => patchAt(index, { modelAnswer: event.target.value })}
                                                />
                                            </label>
                                            <label className="quiz-field">
                                                <span>{t('assignments:inAppQuiz.rubricOptional')}</span>
                                                <textarea
                                                    rows={3}
                                                    maxLength={8000}
                                                    value={question.rubric || ''}
                                                    placeholder={t('assignments:inAppQuiz.rubricPlaceholder')}
                                                    onChange={(event) => patchAt(index, { rubric: event.target.value })}
                                                />
                                            </label>
                                            <div className="quiz-callout">
                                                <HiOutlineInformationCircle aria-hidden="true" />
                                                <p>{t('assignments:inAppQuiz.shortAnswerReviewHelp')}</p>
                                            </div>
                                        </div>
                                    )}

                                    {question.questionType === 'fill_in_blank' && (
                                        <div className="quiz-short-answer">
                                            <div className="quiz-callout">
                                                <HiOutlineInformationCircle aria-hidden="true" />
                                                <p>{t('assignments:inAppQuiz.fillInBlankHelp')}</p>
                                            </div>
                                            {getBlankTokenIds(question.questionText).length === 0 ? (
                                                <p className="quiz-field__hint">{t('assignments:inAppQuiz.blankTokenHint')}</p>
                                            ) : (
                                                question.blanks.map((blank) => (
                                                    <label className="quiz-field" key={blank.id}>
                                                        <span>{t('assignments:inAppQuiz.blankAnswer', { id: blank.id })}</span>
                                                        <AnswerListInput
                                                            type="text"
                                                            maxLength={500}
                                                            answers={blank.accepts || []}
                                                            separator={/[~,]/}
                                                            joiner=" ~ "
                                                            placeholder={t('assignments:inAppQuiz.blankAnswerPlaceholder')}
                                                            onChange={(accepts) => setBlankAnswer(index, blank.id, accepts)}
                                                        />
                                                    </label>
                                                ))
                                            )}
                                        </div>
                                    )}

                                    {question.questionType === 'matching' && (
                                        <div className="quiz-options" role="group" aria-label={t('assignments:inAppQuiz.matchingPairs')}>
                                            <div className="quiz-options__head">
                                                <span className="quiz-options__title">{t('assignments:inAppQuiz.matchingPairs')}</span>
                                                <span className="quiz-options__hint">{t('assignments:inAppQuiz.matchingHelp')}</span>
                                            </div>
                                            <div className="quiz-options__list">
                                                {question.matchingPairs.map((pair, pairIndex) => (
                                                    <div className="quiz-option" key={`pair-${pairIndex}`}>
                                                        <input
                                                            type="text"
                                                            className="quiz-option__input"
                                                            maxLength={300}
                                                            value={pair.left}
                                                            placeholder={t('assignments:inAppQuiz.pairLeft')}
                                                            onChange={(event) => patchPair(index, pairIndex, { left: event.target.value })}
                                                        />
                                                        <span className="quiz-option__pair-sep" aria-hidden="true">=</span>
                                                        <input
                                                            type="text"
                                                            className="quiz-option__input"
                                                            maxLength={300}
                                                            value={pair.right}
                                                            placeholder={t('assignments:inAppQuiz.pairRight')}
                                                            onChange={(event) => patchPair(index, pairIndex, { right: event.target.value })}
                                                        />
                                                        <button
                                                            type="button"
                                                            className="quiz-option__remove"
                                                            disabled={disabled || question.matchingPairs.length <= 1}
                                                            onClick={() => removePair(index, pairIndex)}
                                                            aria-label={t('assignments:inAppQuiz.removePair')}
                                                            title={t('assignments:inAppQuiz.removePair')}
                                                        >
                                                            <HiOutlineX aria-hidden="true" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                            <button
                                                type="button"
                                                className="btn btn-outline btn-sm quiz-options__add"
                                                disabled={disabled}
                                                onClick={() => addPair(index)}
                                            >
                                                <HiOutlinePlus />
                                                {t('assignments:inAppQuiz.addPair')}
                                            </button>
                                        </div>
                                    )}

                                    {['ordering', 'numeric_response'].includes(question.questionType) && (
                                        <QuestionPoolDefinitionFields
                                            question={question}
                                            onChange={(patch) => patchAt(index, patch)}
                                            t={t}
                                        />
                                    )}

                                    <label className="quiz-field">
                                        <span>{t('assignments:inAppQuiz.explanationOptional')}</span>
                                        <textarea
                                            rows={2}
                                            maxLength={2000}
                                            value={question.explanation || ''}
                                            placeholder={t('assignments:inAppQuiz.explanationPlaceholder')}
                                            onChange={(event) => patchAt(index, { explanation: event.target.value })}
                                        />
                                    </label>
                                </div>
                            </fieldset>
                        ))}
                    </div>
                    <button
                        type="button"
                        className="quiz-builder__add-more"
                        disabled={disabled || questions.length >= MAX_IN_APP_QUESTIONS}
                        onClick={addQuestion}
                    >
                        <HiOutlinePlus aria-hidden="true" />
                        {t('assignments:inAppQuiz.addQuestion')}
                    </button>
                </>
            )}
        </section>
    );
};

export default InAppQuizQuestionEditor;
