import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PageLoader } from '@/components/ui';
import useDecisionScope from '../hooks/useDecisionScope';
import { linkedView, pageParams } from '../utils/pageLink';
import UnitResultsTab from './UnitResultsTab';

const AcademicExcellenceDecisionScreen = () => {
  const { t } = useTranslation('curriculumLoop');
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedClassId = searchParams.get('classId') || '';
  const requestedSubjectId = searchParams.get('subjectId') || '';
  const requestedStandardId = searchParams.get('standardId') || '';
  const requestedStudentId = searchParams.get('studentId') || '';
  const [firstView] = useState(() => linkedView(searchParams));
  const requestedAcademicYear = searchParams.get('academicYear') || '';

  const {
    loading,
    error,
    profileMissing,
    retry,
    classOptions,
    subjectOptions,
    selectedClassId,
    selectedSubjectId,
    selectClass,
    setSelectedSubjectId
  } = useDecisionScope({
    initialClassId: requestedClassId,
    initialSubjectId: requestedSubjectId
  });

  const hasScope = Boolean(selectedClassId && selectedSubjectId);

  // The scope is shareable: the address bar always names the class and subject on screen.
  useEffect(() => {
    if (!selectedClassId || !selectedSubjectId) return;
    setSearchParams(
      (previous) => pageParams(previous, { classId: selectedClassId, subjectId: selectedSubjectId }),
      { replace: true }
    );
  }, [selectedClassId, selectedSubjectId, setSearchParams]);

  // A link that names the class and subject starts loading its results at once.
  if (loading && !hasScope) {
    return (
      <div className="teacher-academic-excellence-page">
        <header className="ae-page-head"><h1>{t('screen.title')}</h1></header>
        <PageLoader message={t('screen.loadingClasses')} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="teacher-academic-excellence-page">
        <header className="ae-page-head"><h1>{t('screen.title')}</h1></header>
        <div className="ae-state ae-state-error" role="alert">
          <p>{t('screen.classesFailed')}</p>
          <button type="button" className="teacher-ae-btn" onClick={retry}>{t('unitResults.retry')}</button>
        </div>
      </div>
    );
  }

  if (profileMissing) {
    return (
      <div className="teacher-academic-excellence-page">
        <header className="ae-page-head"><h1>{t('screen.title')}</h1></header>
        <div className="ae-state">
          <p className="ae-state-title">{t('screen.profileMissing')}</p>
        </div>
      </div>
    );
  }

  if (!loading && classOptions.length === 0) {
    return (
      <div className="teacher-academic-excellence-page">
        <header className="ae-page-head"><h1>{t('screen.title')}</h1></header>
        <div className="ae-state">
          <p className="ae-state-title">{t('screen.scopeEmpty')}</p>
        </div>
      </div>
    );
  }

  if (!hasScope) {
    return (
      <div className="teacher-academic-excellence-page">
        <header className="ae-page-head"><h1>{t('screen.title')}</h1></header>
        <div className="ae-state">
          <p className="ae-state-title">{t('unitResults.needScope')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="teacher-academic-excellence-page">
      <UnitResultsTab
        classId={selectedClassId}
        subjectId={selectedSubjectId}
        classOptions={classOptions}
        subjectOptions={subjectOptions}
        onSelectClass={selectClass}
        onSelectSubject={setSelectedSubjectId}
        initialStandardId={requestedStandardId}
        initialStudentId={requestedStudentId}
        firstView={firstView}
        academicYear={requestedAcademicYear}
        classesLoading={loading}
      />
    </div>
  );
};

export default AcademicExcellenceDecisionScreen;
