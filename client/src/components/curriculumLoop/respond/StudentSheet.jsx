import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Sheet from './Sheet';
import SupportProgress from '../SupportProgress';

// A skill can name its own unit. '' means it is in none, so there is nowhere to save help.
const canHelp = (need) => need.unitKey !== '';

/** How to help one student: which skill first, then in person or with practice. Nothing is saved here. */
const StudentSheet = ({ target, onClose, onSeeDetails, onExplain, onGivePractice }) => {
    const { t } = useTranslation('respond');
    const { name } = target.student;
    const open = target.needs.filter((need) => !need.inSupport);
    const helped = target.needs.filter((need) => need.inSupport);
    const usable = open.filter(canHelp);
    const [chosenId, setChosenId] = useState(() => (
        usable.find((need) => need.standardId === target.startWith) || usable[0]
    )?.standardId || '');
    const chosen = open.find((need) => need.standardId === chosenId);

    return (
        <Sheet
            title={<bdi>{name}</bdi>}
            subtitle={(
                <>
                    <p>
                        <bdi>{target.className}</bdi>{' · '}<bdi>{target.subjectName}</bdi>
                        {open.length > 0 && <>{' · '}{t('student.behind', { count: open.length })}</>}
                    </p>
                    {onSeeDetails && <button type="button" className="rs-link" onClick={onSeeDetails}>{t('seeDetails')}</button>}
                </>
            )}
            onClose={onClose}
            testId="student-support"
        >
            {target.needs.length === 0 && (
                <div className="rs-box"><b>{t('student.noneTitle')}</b>{t('student.noneText', { name })}</div>
            )}
            {open.length > 0 && (
                <fieldset className="rs-section rs-skills">
                    <legend>{t('student.chooseSkill')}</legend>
                    {open.map((need) => (
                        <label className="rs-tick" key={need.standardId}>
                            <input
                                type="radio"
                                name="support-skill"
                                checked={need.standardId === chosenId}
                                disabled={!canHelp(need)}
                                onChange={() => setChosenId(need.standardId)}
                            />
                            <span>
                                <b><bdi>{need.title}</bdi></b>
                                {need.step && <SupportProgress step={need.step} percent={need.percent} />}
                                {need.note && <small>{t('student.lastNote')} <bdi>{need.note}</bdi></small>}
                                {!canHelp(need) && <small>{t('student.noUnit')}</small>}
                            </span>
                        </label>
                    ))}
                </fieldset>
            )}
            {chosen && (
                <section className="rs-section" aria-label={t('student.how')}>
                    <h3><span>{t('student.how')}</span></h3>
                    <div className="rs-ways">
                        <button type="button" className="rs-way" onClick={() => onExplain(chosen)}>
                            <b>{t('explain.title')}</b><span>{t('student.explainText')}</span>
                        </button>
                        <button type="button" className="rs-way" onClick={() => onGivePractice(chosen)}>
                            <b>{t('practice.title')}</b><span>{t('student.practiceText')}</span>
                        </button>
                    </div>
                    <p className="rs-hint">{t('student.honest')}</p>
                </section>
            )}
            {helped.length > 0 && (
                <section className="rs-section" aria-label={t('student.helped')}>
                    <h3><span>{t('student.helped')}</span></h3>
                    <ul className="rs-plain">
                        {helped.map((need) => (
                            <li key={need.standardId}><bdi>{need.title}</bdi><SupportProgress step={need.step} percent={need.percent} /></li>
                        ))}
                    </ul>
                </section>
            )}
        </Sheet>
    );
};

export default StudentSheet;
