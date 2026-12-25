import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { selectUser } from '../../../../store/slices/authSlice';
import { selectCurrentAcademicYear } from '../../../../store/slices/uiSlice';
import useGradebookExport from '../../../../hooks/useGradebookExport';
import StudentGradebookPrintReport from '../../../../components/grades/StudentGradebookPrintReport';
import ProgressLinks from '../../../../components/student/ProgressLinks';
import GradeFilters from './components/GradeFilters';
import GradeList, { LoadFailed } from './components/GradeList';
import GradesScene from './components/GradesScene';
import SaveCopy from './components/SaveCopy';
import SubjectAverages from './components/SubjectAverages';
import { NO_FILTERS, categoryOptions, listKeyOf, subjectRows } from './myGradesModel';
import useMyGrades from './useMyGrades';
import '../../../../components/student/studentPortal.css';
import './MyGradesPage.css';

const fullName = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(' ');

/** The student's own marks. Staff read and edit them on StudentGradesPage. */
const MyGradesPage = () => {
  const { t } = useTranslation('studentGrades');
  const year = useSelector(selectCurrentAcademicYear);
  const user = useSelector(selectUser);
  const view = useMyGrades(year);
  const { filters, status, grades, total } = view;
  const subjects = subjectRows(view);
  const { exportingFormat, printReport, exportPdf, exportDocx } = useGradebookExport({
    endpoint: '/grades/my-grades',
    filters,
    academicYear: year,
    subjectName: subjects.find(({ id }) => id === filters.subjectId)?.name,
    studentName: fullName(view.student) || fullName(user),
    studentNumber: view.student?.studentId || user?.studentId || '',
    disabled: status === 'loading' || total === 0,
  });
  const isFiltered = listKeyOf(filters) !== listKeyOf(NO_FILTERS);

  const renderGrades = () => {
    if (grades.length > 0) {
      return (
        <GradeList grades={grades} total={total} hasMore={view.hasMore} status={status} onMore={view.showMore} onRetry={view.reload} />
      );
    }
    if (status === 'loading') {
      return <div className="sp-loading" role="status" aria-label={t('states.loading')}><span /><span /><span /><span /></div>;
    }
    if (status === 'error') return <LoadFailed text={t('states.failed')} onRetry={view.reload} />;
    return <p className="sp-note">{isFiltered ? t('states.noMatch') : t('states.none')}</p>;
  };

  return (
    <>
      <div className="sp-page sp-headings my-grades">
        <header className="mg-banner">
          <GradesScene />
          <div className="mg-banner-body">
            <div className="mg-banner-title">
              <h1>{t('title.page')}</h1>
              {year ? <p>{t('title.schoolYear')} <bdi>{year}</bdi></p> : null}
            </div>
            <ProgressLinks />
          </div>
        </header>
        <div className="mg-body">
          <section className="mg-averages">
            <SubjectAverages
              rows={subjects}
              total={view.shownAverages?.total}
              chosen={filters.subjectId}
              known={Boolean(view.shownAverages)}
              loading={status === 'loading' && !view.shownAverages}
              onChoose={(subjectId) => view.change({ subjectId })}
            />
          </section>
          <div className="mg-main">
            <GradeFilters filters={filters} options={categoryOptions(view.categories, filters.category)} onChange={view.change} />
            <div aria-busy={status === 'loading'}>{renderGrades()}</div>
          </div>
          <SaveCopy
            exportingFormat={exportingFormat}
            onPdf={exportPdf}
            onWord={exportDocx}
            disabled={status === 'loading' || total === 0}
          />
        </div>
      </div>
      <StudentGradebookPrintReport report={printReport} />
    </>
  );
};

export default MyGradesPage;
