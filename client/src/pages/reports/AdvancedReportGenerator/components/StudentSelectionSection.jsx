import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import useStudentSearch from '../hooks/useStudentSearch';

const fullName = (student) => [student?.firstName, student?.lastName].filter(Boolean).join(' ');

const StudentPicker = ({ classId, onPick }) => {
  const { t } = useTranslation(['reportGenerator']);
  const {
    term, search, students, loading, error, total, hasMore, loadMore, retry
  } = useStudentSearch({ classId });
  const failed = error !== null;
  const firstLoad = loading && students.length === 0;

  const status = loading
    ? t('studentSearching')
    : !failed && students.length > 0
      ? t('studentsShown', { shown: students.length, total })
      : '';

  return (
    <>
      <input
        type="search"
        className="rg-input"
        id="studentSearch"
        value={term}
        onChange={(event) => search(event.target.value)}
        placeholder={t('searchStudent')}
        aria-labelledby="studentLabel"
        aria-describedby="studentSearchStatus"
        autoComplete="off"
      />
      <p className="rg-hint rg-search-status" id="studentSearchStatus" role="status">{status}</p>
      {failed && !loading && (
        <div className="rg-search-problem">
          <p className="rg-field-error" role="alert" dir="auto">{error || t('requestFailed')}</p>
          <button type="button" className="rg-btn rg-btn-secondary rg-btn-compact" onClick={retry}>
            {t('tryAgain')}
          </button>
        </div>
      )}
      {!failed && !loading && students.length === 0 && (
        <p className="rg-search-none" role="status">{t('noStudentsFound')}</p>
      )}
      {firstLoad && (
        <div className="rg-student-results" aria-hidden="true">
          {[0, 1, 2, 3].map((row) => <div key={row} className="rg-skeleton rg-skeleton-row" />)}
        </div>
      )}
      {students.length > 0 && (
        <ul className={`rg-student-results${loading ? ' is-loading' : ''}`} aria-labelledby="studentLabel" aria-busy={loading}>
          {students.map((student) => (
            <li key={student._id}>
              <button type="button" className="rg-student-option" onClick={() => onPick(student)}>
                <span dir="auto">{fullName(student)}</span>
                <span className="rg-student-meta" dir="auto">{student.studentId}</span>
              </button>
            </li>
          ))}
          {hasMore && (
            <li>
              <button type="button" className="rg-student-more" onClick={loadMore} disabled={loading}>
                {t('showMoreStudents')}
              </button>
            </li>
          )}
        </ul>
      )}
    </>
  );
};

const StudentSelectionSection = ({
  selectedStudent = null,
  onPickStudent,
  onClearStudent,
  classes = [],
  subjects = [],
  classId,
  studentId,
  subjectId,
  onChange
}) => {
  const { t } = useTranslation(['reportGenerator']);

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('studentSectionTitle')}</h3>
        <span className="rg-hint">{t('required')}</span>
      </div>
      <div className="rg-field">
        <label className="rg-label" htmlFor="classId">{t('classLabel')}</label>
        <select id="classId" name="classId" className="rg-select" value={classId || ''} onChange={onChange}>
          <option value="">{t('allClasses')}</option>
          {classes.map((cls) => (
            <option key={cls._id} value={cls._id}>
              {cls.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rg-field">
        <span className="rg-label" id="studentLabel">{t('studentLabel')}</span>
        {studentId ? (
          <div className="rg-student-selected">
            <div className="rg-student-selected-info">
              <span className="rg-student-name" dir="auto">
                {fullName(selectedStudent) || studentId}
              </span>
              {selectedStudent?.studentId && (
                <span className="rg-student-meta" dir="auto">{selectedStudent.studentId}</span>
              )}
            </div>
            <button type="button" className="rg-btn rg-btn-secondary rg-btn-compact" onClick={onClearStudent}>
              {t('changeStudent')}
            </button>
          </div>
        ) : (
          <StudentPicker classId={classId} onPick={onPickStudent} />
        )}
      </div>
      <div className="rg-field">
        <label className="rg-label" htmlFor="subjectId">{t('subjectLabel')}</label>
        <select
          id="subjectId"
          name="subjectId"
          className="rg-select"
          value={subjectId || ''}
          onChange={onChange}
        >
          <option value="">{t('allSubjects')}</option>
          {subjects.map((subject) => (
            <option key={subject._id} value={subject._id}>
              {subject.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

export default memo(StudentSelectionSection);
