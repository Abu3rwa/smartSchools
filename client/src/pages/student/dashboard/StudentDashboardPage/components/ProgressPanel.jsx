import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const LINKS = [
  { key: 'skills', to: '/portal/my-skills' },
  { key: 'grades', to: '/portal/my-grades' },
  { key: 'results', to: '/portal/practice/sb-results' },
  { key: 'attendance', to: '/portal/student-attendance' },
];

/** The ways to see how you are doing, in one place. */
const ProgressPanel = () => {
  const { t } = useTranslation('assignments');
  return (
    <section className="student-progress-panel" aria-labelledby="student-progress-title">
      <h2 id="student-progress-title">{t('work.home.progress.title')}</h2>
      <p>{t('work.home.progress.text')}</p>
      <Link className="is-main" to="/portal/my-assignments?category=practice">{t('work.home.progress.practice')}</Link>
      {LINKS.map(({ key, to }) => <Link key={key} to={to}>{t(`work.home.progress.${key}`)}</Link>)}
    </section>
  );
};

export default ProgressPanel;
