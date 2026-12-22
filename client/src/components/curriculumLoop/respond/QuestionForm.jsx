import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QuestionPoolDefinitionFields from '../../assessment/QuestionPoolDefinitionFields';
import {
    NEW_QUESTION_TYPES,
    addChoice,
    canAddChoice,
    canRemoveChoice,
    createDraft,
    draftFromQuestion,
    draftProblem,
    questionFromDraft,
    removeChoice
} from './respondModel';

const ChoiceFields = ({ draft, onChange, name, t }) => (
    <fieldset className="rs-choices">
        <legend>{t('form.choices')}</legend>
        {draft.options.map((option, index) => (
            <div className="rs-choice-row" key={option.label}>
                <label className="rs-radio">
                    <input
                        type="radio"
                        name={name}
                        checked={draft.correctAnswer === option.label}
                        onChange={() => onChange({ ...draft, correctAnswer: option.label })}
                        aria-label={t('form.choiceRight', { number: index + 1 })}
                    />
                </label>
                <input
                    className="rs-input"
                    dir="auto"
                    value={option.text}
                    aria-label={t('form.choice', { number: index + 1 })}
                    onChange={(event) => onChange({
                        ...draft,
                        options: draft.options.map((entry, position) => (
                            position === index ? { ...entry, text: event.target.value } : entry
                        ))
                    })}
                />
                {canRemoveChoice(draft) && (
                    <button
                        type="button"
                        className="rs-remove"
                        aria-label={t('form.removeChoice', { number: index + 1 })}
                        onClick={() => onChange(removeChoice(draft, index))}
                    >
                        ×
                    </button>
                )}
            </div>
        ))}
        {canAddChoice(draft) && (
            <button type="button" className="rs-link" onClick={() => onChange(addChoice(draft))}>{t('form.addChoice')}</button>
        )}
    </fieldset>
);

const TrueFalseFields = ({ draft, onChange, t }) => (
    <div role="group" aria-label={t('form.right')}>
        <span className="rs-label">{t('form.right')}</span>
        <div className="rs-seg">
            {['True', 'False'].map((value) => (
                <button
                    key={value}
                    type="button"
                    aria-pressed={draft.correctAnswer === value}
                    onClick={() => onChange({ ...draft, correctAnswer: value })}
                >
                    {t(`words.${value}`)}
                </button>
            ))}
        </div>
    </div>
);

/** Writes a new question, or changes one of any type, without leaving the list. */
const QuestionForm = ({ question = null, number, onSave, onCancel }) => {
    const { t } = useTranslation(['respond', 'standardAssign']);
    const id = useId();
    const [draft, setDraft] = useState(() => (question ? draftFromQuestion(question) : createDraft('multiple_choice')));
    const [problem, setProblem] = useState('');

    const change = (next) => {
        setDraft(next);
        setProblem('');
    };
    const save = () => {
        const found = draftProblem(draft);
        setProblem(found);
        if (!found) onSave(questionFromDraft(draft, question || {}));
    };

    return (
        <div className="rs-form" role="group" aria-label={question ? t('form.editTitle', { number }) : t('form.newTitle')}>
            {!question && (
                <label>
                    <span className="rs-label">{t('form.type')}</span>
                    <select
                        className="rs-input"
                        value={draft.questionType}
                        onChange={(event) => change(createDraft(event.target.value, draft.questionText))}
                    >
                        {NEW_QUESTION_TYPES.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
                    </select>
                </label>
            )}
            <label>
                <span className="rs-label">{t('form.question')}</span>
                <textarea
                    className="rs-input rs-area"
                    data-focus="form"
                    dir="auto"
                    rows={2}
                    value={draft.questionText}
                    aria-invalid={problem === 'textMissing'}
                    aria-describedby={problem ? `${id}-problem` : undefined}
                    onChange={(event) => change({ ...draft, questionText: event.target.value })}
                />
            </label>
            {draft.questionType === 'multiple_choice' && <ChoiceFields draft={draft} onChange={change} name={id} t={t} />}
            {draft.questionType === 'true_false' && <TrueFalseFields draft={draft} onChange={change} t={t} />}
            {draft.questionType === 'short_answer' && (
                <label>
                    <span className="rs-label">{t('form.right')}</span>
                    <input
                        className="rs-input"
                        dir="auto"
                        value={draft.answersText}
                        onChange={(event) => change({ ...draft, answersText: event.target.value })}
                    />
                    <span className="rs-hint">{t('form.answersHint')}</span>
                </label>
            )}
            <QuestionPoolDefinitionFields question={draft} onChange={(patch) => change({ ...draft, ...patch })} t={t} />
            <p id={`${id}-problem`} className="rs-problem" role="alert">{problem && t(`form.problems.${problem}`)}</p>
            <div className="rs-row-actions">
                <button type="button" className="rs-btn primary small" onClick={save}>{question ? t('form.save') : t('form.add')}</button>
                <button type="button" className="rs-btn small" onClick={onCancel}>{t('cancel')}</button>
            </div>
        </div>
    );
};

export default QuestionForm;
