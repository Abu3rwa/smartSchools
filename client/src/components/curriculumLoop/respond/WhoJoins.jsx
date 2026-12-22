import { useId } from 'react';
import { useTranslation } from 'react-i18next';

const Phone = ({ who, note, popUp, then }) => {
    const { t } = useTranslation('respond');
    return (
        <div className="rs-phone">
            <b><bdi>{who}</bdi></b>
            <small>{note}</small>
            {popUp
                ? <span className="rs-pop">{t('join.popUp')}<i>{t('join.button')}</i></span>
                : <span className="rs-pop none">{t('join.noPopUp')}</span>}
            <small>{then}</small>
        </div>
    );
};

/** Who gets the "join" pop-up, and what each side sees when the lesson starts. */
const WhoJoins = ({ onlyChosen, onChange, chosen, chosenCount, classSize = 0 }) => {
    const { t } = useTranslation('respond');
    const id = useId();
    const others = Math.max(0, classSize - chosenCount);
    const choices = [
        { value: true, label: t('join.chosen'), text: chosen.length > 0 ? t('join.chosenText', { count: chosen.length }) : t('join.chooseFirst') },
        { value: false, label: t('join.class'), text: t('join.classText') }
    ];

    return (
        <>
            <section className="rs-section" role="radiogroup" aria-labelledby={`${id}-title`}>
                <h3 id={`${id}-title`}>{t('join.title')}</h3>
                {choices.map(({ value, label, text }) => (
                    <label className="rs-tick boxed" key={String(value)}>
                        <input type="radio" name={id} checked={onlyChosen === value} onChange={() => onChange(value)} />
                        <span><b>{label}</b><small>{text}</small></span>
                    </label>
                ))}
            </section>
            {chosen.length > 0 && (
                <section className="rs-section">
                    <h3>{t('join.preview')}</h3>
                    <div className="rs-phones">
                        <Phone who={chosen[0].name} note={t('join.needsHelp')} popUp then={t('join.answers')} />
                        {others > 0 && (
                            <Phone
                                who={t('join.others', { count: others })}
                                note={t('join.restOfClass')}
                                popUp={!onlyChosen}
                                then={onlyChosen ? t('join.asNormal') : t('join.answers')}
                            />
                        )}
                    </div>
                </section>
            )}
        </>
    );
};

export default WhoJoins;
