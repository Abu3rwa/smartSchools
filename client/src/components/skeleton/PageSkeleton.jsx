import { useTranslation } from 'react-i18next';
import './Skeleton.css';

/** Card-shaped placeholders in the space the page is about to fill. */
const PageSkeleton = () => {
    const { t } = useTranslation('common');
    return (
        <div className="page-skeleton" role="status" aria-live="polite">
            <span className="visually-hidden">{t('loadingPage', { defaultValue: '' })}</span>
            <div className="sk-line sk-title" aria-hidden="true" />
            <div className="sk-cards" aria-hidden="true">
                <div className="sk-card" />
                <div className="sk-card" />
            </div>
        </div>
    );
};

export default PageSkeleton;
