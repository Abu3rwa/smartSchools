import { HiOutlineLockClosed, HiOutlinePlay } from 'react-icons/hi';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getSupportLockView } from '../../utils/supportLock';
import './SupportLockNotice.css';

const TITLE_SLOT = '\u0000';

/** The button that opens the practice. Nothing when it cannot be opened. */
export const SupportLockAction = ({ supportLock }) => {
    const { t } = useTranslation('studentPractice');
    const view = getSupportLockView(supportLock);
    if (!view?.canOpen) return null;

    return (
        <Link to={view.practicePath} className="btn btn-primary support-lock-action">
            <HiOutlinePlay size={16} aria-hidden="true" />
            <span>{view.started ? t('supportLock.continue') : t('supportLock.start')}</span>
        </Link>
    );
};

/**
 * Why a quick check is locked and what opens it. The short version leaves out
 * the count. Set showAction to false where the button has a place of its own.
 */
const SupportLockNotice = ({ supportLock, compact = false, showAction = true }) => {
    const { t } = useTranslation('studentPractice');
    const view = getSupportLockView(supportLock);
    if (!view) return null;

    // The title may be in another direction than the sentence, so it is set
    // apart from the words around it.
    const [before, after] = t('supportLock.finishFirst', { title: TITLE_SLOT }).split(TITLE_SLOT);

    return (
        <div className={`support-lock${compact ? ' support-lock--compact' : ''}`}>
            <HiOutlineLockClosed className="support-lock-icon" size={18} aria-hidden="true" />
            <div className="support-lock-body">
                {view.canOpen ? (
                    <p className="support-lock-text">
                        {before}<bdi>{view.title || t('dashboard.untitled')}</bdi>{after}
                    </p>
                ) : (
                    <p className="support-lock-text">{t('supportLock.askTeacher')}</p>
                )}
                {view.canOpen && view.total && !compact ? (
                    <p className="support-lock-count">
                        {t('supportLock.progress', { done: view.done, total: view.total })}
                    </p>
                ) : null}
                {showAction ? <SupportLockAction supportLock={supportLock} /> : null}
            </div>
        </div>
    );
};

export default SupportLockNotice;
