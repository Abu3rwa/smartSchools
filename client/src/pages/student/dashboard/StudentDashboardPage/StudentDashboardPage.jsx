import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import useStudentWork from '../../../../hooks/useStudentWork';
import { selectUser } from '../../../../store/slices/authSlice';
import { selectSchoolFeatures } from '../../../../store/slices/schoolFeaturesSlice';
import { selectCurrentAcademicYear } from '../../../../store/slices/uiSlice';
import { buildWorkRow, localeOf, orderForToday } from '../../../../utils/studentWork';
import HomeWork from './components/HomeWork';
import NextWork from './components/NextWork';
import ProgressPanel from './components/ProgressPanel';
import SeasideScene from '../../../../components/student/SeasideScene';
import SectionPicture from './components/SectionPicture';
import TeacherMessages from './components/TeacherMessages';
import useLearnLink from './hooks/useLearnLink';
import { getGreetingKey } from './utils/studentDashboardPresentation';
import { studentNavLinks } from './utils/studentNavLinks';
import '../../../../components/student/studentPortal.css';
import './StudentDashboardPage.css';

const StudentDashboardPage = () => {
  const { t, i18n } = useTranslation(['assignments', 'layout.sidebar']);
  const user = useSelector(selectUser);
  const features = useSelector(selectSchoolFeatures);
  const year = useSelector(selectCurrentAcademicYear) || '';
  const { items, categories, hasList, loading, error, reload } = useStudentWork(year);

  const rows = useMemo(
    () => orderForToday(items).map((item) => ({ ...buildWorkRow(item), isWriting: item.feedType === 'writing' })),
    [items],
  );
  const links = useMemo(
    () => studentNavLinks.filter((item) => {
      if (item.liveLessons && import.meta.env.VITE_LIVE_LESSONS_ENABLED !== 'true') return false;
      return !item.feature || features?.[item.feature] !== false;
    }),
    [features],
  );
  const { sectionRef, headingRef } = useLearnLink();
  const live = links.find((item) => item.liveLessons);
  const today = new Date().toLocaleDateString(localeOf(i18n.language), { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="sp-page sp-headings student-home">
      <header className="sp-hero">
        <SeasideScene />
        <div className="sp-hero-body">
          <div className="sp-hero-title">
            <h1>{t(`work.home.greeting.${getGreetingKey()}`, { name: user?.firstName || '' })}</h1>
            <p>{today}</p>
          </div>
          <NextWork row={rows[0]} loading={!hasList && !error} failed={!hasList && error} />
        </div>
      </header>

      <TeacherMessages />

      <div className="student-home-main">
        <HomeWork
          rows={rows}
          categories={categories}
          features={features}
          loading={!hasList && loading}
          error={error}
          onRetry={reload}
        />
        <ProgressPanel ready={hasList || error} />
      </div>

      <section className="student-explore" ref={sectionRef} aria-labelledby="student-explore-title">
        <div className="student-home-head">
          <h2 id="student-explore-title" ref={headingRef} tabIndex={-1}>{t('work.home.explore')}</h2>
          {live ? (
            <p className="student-live">
              <span>{t('work.home.isLive')}</span>
              <Link to={live.path}>{t('layout.sidebar:items.liveLessons')}</Link>
            </p>
          ) : null}
        </div>
        <ul className="student-cards">
          {links.filter((item) => item !== live).map(({ path, icon, labelKey }) => (
            <li key={path}>
              <Link to={path} className="student-card">
                <SectionPicture name={labelKey} icon={icon} />
                <span className="student-card-text">
                  <strong>{t(`layout.sidebar:items.${labelKey}`)}</strong>
                  <span>{t(`layout.sidebar:studentDashboard.descriptions.${labelKey}`)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export default StudentDashboardPage;
