import { useTranslation } from 'react-i18next';
import { CountsNote } from './SheetParts';

export const PracticeTypeAndDue = ({ options, onChange }) => {
    const { t } = useTranslation('respond');
    return (
        <section className="rs-two">
            <div role="group" aria-label={t('options.type')}>
                <span className="rs-label">{t('options.type')}</span>
                <div className="rs-seg">
                    {['classwork', 'homework'].map((type) => (
                        <button key={type} type="button" aria-pressed={options.sessionType === type} onClick={() => onChange({ sessionType: type })}>
                            {t(`options.${type}`)}
                        </button>
                    ))}
                </div>
            </div>
            <label>
                <span className="rs-label">{t('options.due')}</span>
                <input className="rs-input" type="date" value={options.dueDate} onChange={(event) => onChange({ dueDate: event.target.value })} />
            </label>
        </section>
    );
};

export const QuickCheckOption = ({ options, onChange, allowed, limitText = '', children = null }) => {
    const { t } = useTranslation('respond');
    const isOn = allowed && options.wantsCheck;
    return (
        <section className="rs-card">
            <label className="rs-tick">
                <input type="checkbox" checked={isOn} disabled={!allowed} onChange={(event) => onChange({ wantsCheck: event.target.checked })} />
                <span>
                    <b>{t('options.check')}</b>
                    <small>{allowed ? t('options.checkText') : limitText}</small>
                </span>
            </label>
            {isOn && <CountsNote />}
            {isOn && children}
        </section>
    );
};

export const MoreOptions = ({ options, onChange, titleHint = '' }) => {
    const { t } = useTranslation('respond');
    return (
        <details className="rs-more">
            <summary>{t('options.more')}</summary>
            {titleHint && (
                <label>
                    <span className="rs-label">{t('options.title')}</span>
                    <input
                        className="rs-input"
                        dir="auto"
                        maxLength={200}
                        value={options.title}
                        placeholder={titleHint}
                        onChange={(event) => onChange({ title: event.target.value })}
                    />
                    <span className="rs-hint">{t('options.titleHint')}</span>
                </label>
            )}
            <label className="rs-tick plain">
                <input type="checkbox" checked={options.notifyStudents} onChange={(event) => onChange({ notifyStudents: event.target.checked })} />
                <span><b>{t('options.notify')}</b><small>{t('options.notifyText')}</small></span>
            </label>
        </details>
    );
};
