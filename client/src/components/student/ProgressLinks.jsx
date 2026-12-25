import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './ProgressLinks.css';

const PAGES = [
  { key: 'skills', to: '/portal/my-skills' },
  { key: 'grades', to: '/portal/my-grades' },
  { key: 'results', to: '/portal/my-results' },
  { key: 'attendance', to: '/portal/student-attendance' },
];

/** The four pages of My progress, for the yellow banner of an .sp-page. */
const ProgressLinks = () => {
  const { t } = useTranslation('studentGrades');
  return (
    <nav className="sp-progress-links" aria-label={t('progressPages.label')}>
      {PAGES.map(({ key, to }) => <NavLink key={key} to={to}>{t(`progressPages.${key}`)}</NavLink>)}
    </nav>
  );
};

export default ProgressLinks;
