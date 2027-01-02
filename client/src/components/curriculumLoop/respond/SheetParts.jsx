import { useTranslation } from 'react-i18next';

export const SkillLine = ({ target, onSeeDetails = null, need = '' }) => {
    const { t } = useTranslation('respond');
    return (
        <>
            <p><b><bdi>{target.title}</bdi></b></p>
            <p>
                <bdi>{target.className}</bdi>{' · '}
                {need || t('practice.need', { count: target.students.length, total: target.classSize })}
            </p>
            {onSeeDetails && <button type="button" className="rs-link" onClick={onSeeDetails}>{t('seeDetails')}</button>}
        </>
    );
};

/** Said in every window that sends a quiz: it is not only practice. */
export const CountsNote = ({ textKey = 'quiz.counts' }) => {
    const { t } = useTranslation('respond');
    return <p className="rs-counts" role="note">{t(textKey)}</p>;
};

/** Whether sending also tells the students. It says where the message goes. */
export const NotifyTick = ({ checked, onChange }) => {
    const { t } = useTranslation('respond');
    return (
        <label className="rs-tick plain">
            <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
            <span><b>{t('options.notify')}</b><small>{t('options.notifyText')}</small></span>
        </label>
    );
};

export const SheetLoading = () => {
    const { t } = useTranslation('respond');
    return (
        <div role="status" className="rs-loading">
            <span className="rs-sr">{t('loading')}</span>
            {[1, 2, 3, 4].map((line) => <i key={line} aria-hidden="true" />)}
        </div>
    );
};

export const SheetLoadError = ({ onRetry }) => {
    const { t } = useTranslation('respond');
    return (
        <div className="rs-box error" role="alert">
            <b>{t('loadFailed')}</b>
            <button type="button" className="rs-btn small" onClick={onRetry}>{t('retry')}</button>
        </div>
    );
};
