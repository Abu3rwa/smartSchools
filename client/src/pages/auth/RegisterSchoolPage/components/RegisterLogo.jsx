import { useTranslation } from 'react-i18next';

const RegisterLogo = () => {
    const { t } = useTranslation(['auth']);

    return (
        <div className="register-info">
            <div className="register-icon">
                <img src="/logo.svg" alt="Logo" style={{ display: 'block', width: '100%', height: '100%' }} />
            </div>
            <h2>{t('auth:register.hero.title')}</h2>
            <p>{t('auth:register.hero.subtitle')}</p>
        </div>
    );
};

export default RegisterLogo;
