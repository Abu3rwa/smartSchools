import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** The picture with the white card: the way back to My work, then what this work is. */
const StudentTop = ({ scene, children }) => {
    const { t } = useTranslation('studentPractice');
    return (
        <header className="sp-hero">
            {scene}
            <div className="sp-hero-body">
                <div className="sa-about">
                    <Link className="sa-back" to="/portal/my-assignments">
                        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        {t('history.back')}
                    </Link>
                    {children}
                </div>
            </div>
        </header>
    );
};

export default StudentTop;
