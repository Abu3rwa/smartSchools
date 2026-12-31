import { useId, useState } from 'react';
import { placeName, useGrowthText } from './growthHooks';
import { Choices } from './parts';
import { FIRST_CATEGORIES, FIRST_PLACES, MORE_CATEGORIES, SEVERITIES } from './utils/growthRules';

const STEPS = ['talk', 'family', 'leader', 'own', 'none'];

/** The first few choices, with the rest behind "More". */
const MoreChoices = ({ label, options, first, value, onPick, tone }) => {
    const { t } = useGrowthText();
    const [open, setOpen] = useState(false);
    const rest = options.slice(first);
    const shown = open || rest.some(([key]) => key === value) ? options : options.slice(0, first);
    return (
        <div className="sg-field">
            <p className="sg-label">{label}</p>
            <div className="sg-row" role="group" aria-label={label}>
                {shown.map(([key, text]) => (
                    <button key={key} type="button" className={`sg-chip ${tone}`} aria-pressed={value === key} onClick={() => onPick(key)}>{text}</button>
                ))}
                {shown.length < options.length && (
                    <button type="button" className="sg-chip" aria-expanded="false" onClick={() => setOpen(true)}>{t('more')}</button>
                )}
            </div>
        </div>
    );
};

export default function ProblemFields({ problem, onChange, places, others }) {
    const { t, i18n } = useGrowthText();
    const id = useId();
    const set = (key) => (value) => onChange({ ...problem, [key]: value });
    const word = (group, key) => t(`behaviorConsequences:behaviorLog.${group}.${key}`);
    const hasStep = problem.step !== 'none';
    return (
        <div className="sg-problem">
            <MoreChoices
                label={t('problem.what')}
                tone="is-problem"
                options={[...FIRST_CATEGORIES, ...MORE_CATEGORIES].map((key) => [key, word('categories', key)])}
                first={FIRST_CATEGORIES.length}
                value={problem.category}
                onPick={set('category')}
            />
            <MoreChoices
                label={t('problem.where')}
                tone=""
                options={places.map((row) => [row.key, placeName(row, i18n.language)])}
                first={FIRST_PLACES}
                value={problem.location}
                onPick={set('location')}
            />
            <div className="sg-pair">
                <div className="sg-field">
                    <p className="sg-label">{t('problem.serious')}</p>
                    <Choices
                        label={t('problem.serious')}
                        tone="is-problem"
                        options={SEVERITIES.map((key) => [key, word('severities', key)])}
                        value={problem.severity}
                        onPick={set('severity')}
                    />
                </div>
                <div className="sg-field">
                    <label className="sg-label" htmlFor={`${id}-step`}>{t('problem.next')}</label>
                    <div className="sg-row">
                        <select id={`${id}-step`} className="sg-select sg-grow" value={problem.step} onChange={(event) => set('step')(event.target.value)}>
                            {STEPS.map((key) => <option key={key} value={key}>{t(`steps.${key}`)}</option>)}
                        </select>
                        {hasStep && (
                            <input
                                type="date"
                                className="sg-input sg-date"
                                aria-label={t('problem.byDate')}
                                value={problem.day}
                                onChange={(event) => set('day')(event.target.value)}
                            />
                        )}
                    </div>
                </div>
            </div>
            {problem.step === 'own' && (
                <input
                    className="sg-input"
                    aria-label={t('problem.ownStep')}
                    placeholder={t('problem.ownStep')}
                    maxLength={500}
                    value={problem.ownStep}
                    onChange={(event) => set('ownStep')(event.target.value)}
                />
            )}
            <details className="sg-details">
                <summary>{t('problem.details')}</summary>
                <div className="sg-field">
                    <label className="sg-label" htmlFor={`${id}-when`}>{t('problem.when')}</label>
                    <input
                        id={`${id}-when`}
                        type="datetime-local"
                        className="sg-input sg-date"
                        value={problem.when}
                        onChange={(event) => set('when')(event.target.value)}
                    />
                </div>
                <fieldset className="sg-others">
                    <legend className="sg-label">{t('problem.others')}</legend>
                    {others.map((row) => (
                        <label key={row.id}>
                            <input
                                type="checkbox"
                                checked={problem.others.includes(row.id)}
                                onChange={(event) => set('others')(event.target.checked
                                    ? [...problem.others, row.id]
                                    : problem.others.filter((other) => other !== row.id))}
                            />
                            {row.name}
                        </label>
                    ))}
                </fieldset>
            </details>
        </div>
    );
}
