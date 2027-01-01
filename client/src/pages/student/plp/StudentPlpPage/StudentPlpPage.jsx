import { Link, useSearchParams } from 'react-router-dom';
import PlpGoals from './components/PlpGoals';
import PlpNextTask from './components/PlpNextTask';
import PlpTasks from './components/PlpTasks';
import usePlpText from './hooks/usePlpText';
import useStudentPlp from './hooks/useStudentPlp';
import '../../../../components/student/studentPortal.css';
import './StudentPlpPage.css';

const TABS = ['my-goals', 'my-tasks'];

/** The student's goals, and the tasks that go with them. */
const StudentPlpPage = () => {
  const { t } = usePlpText();
  const [searchParams] = useSearchParams();
  const plp = useStudentPlp();
  const activeTab = searchParams.get('tab') === 'my-tasks' ? 'my-tasks' : 'my-goals';

  return (
    <div className="sp-page sp-headings student-plp">
      <header className="student-plp-head">
        <h1>{t('title')}</h1>
        <p>{t('intro')}</p>
        <PlpNextTask plp={plp} />
        <nav className="student-plp-tabs" aria-label={t('tabs.label')}>
          {TABS.map((tab) => (
            <Link key={tab} to={`?tab=${tab}`} aria-current={tab === activeTab ? 'page' : undefined}>
              {t(`tabs.${tab}`)}
            </Link>
          ))}
        </nav>
      </header>
      {/* Both stay on the page, so typed notes are kept when the tab changes. */}
      <div className="student-plp-body">
        <div hidden={activeTab !== 'my-goals'}><PlpGoals plp={plp} /></div>
        <div hidden={activeTab !== 'my-tasks'}><PlpTasks plp={plp} /></div>
      </div>
    </div>
  );
};

export default StudentPlpPage;
