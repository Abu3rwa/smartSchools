import { SiGoogleclassroom } from 'react-icons/si';
import { useTranslation } from 'react-i18next';

/**
 * A finished post needs only the icon. Any other state, or a stored error,
 * is written out because the teacher may have to act on it.
 */
const ClassroomBadge = ({ link }) => {
    const { t } = useTranslation(['assignments']);
    if (!link) return null;

    const state = t(`assignments:classroom.states.${link.syncState}`, {
        defaultValue: link.syncState
    });
    const label = t('assignments:classroom.badge', { state });
    const isCompact = link.syncState === 'published' && !link.lastError;
    const className = `assignments-classroom-badge assignments-classroom-badge--${link.syncState}`;

    if (isCompact) {
        return (
            <span className={`${className} is-compact`} role="img" aria-label={label} title={label}>
                <SiGoogleclassroom aria-hidden="true" />
            </span>
        );
    }

    return (
        <span className="assignments-classroom">
            <span className={className} role="img" aria-label={label} title={label}>
                <SiGoogleclassroom aria-hidden="true" />
                {state}
            </span>
            {link.lastError && (
                <span className="assignments-classroom__error">{link.lastError}</span>
            )}
        </span>
    );
};

export default ClassroomBadge;
