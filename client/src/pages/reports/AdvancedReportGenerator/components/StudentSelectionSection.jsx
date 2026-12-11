import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const StudentSelectionSection = ({
  students = [],
  selectedStudent = null,
  searching = false,
  searchError = null,
  onSearch,
  onPickStudent,
  onClearStudent,
  classes = [],
  subjects = [],
  formData = {},
  onChange
}) => {
  const { t } = useTranslation(['reportGenerator']);
  const [term, setTerm] = useState('');
  const searchTimerRef = useRef(null);

  useEffect(() => () => {
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
  }, []);

  const handleTermChange = (event) => {
    const value = event.target.value;
    setTerm(value);
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    searchTimerRef.current = window.setTimeout(() => onSearch?.(value), 400);
  };

  const fullName = [selectedStudent?.firstName, selectedStudent?.lastName]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="rg-panel">
      <div className="rg-panel-head">
        <h3>{t('studentSectionTitle')}</h3>
        <span className="rg-hint">{t('required')}</span>
      </div>
      <div className="rg-field">
        <label className="rg-label" htmlFor="classId">{t('classLabel')}</label>
        <select id="classId" name="classId" className="rg-select" value={formData.classId || ''} onChange={onChange}>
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
        {formData.studentId ? (
          <div className="rg-student-selected">
            <div className="rg-student-selected-info">
              <span className="rg-student-name" dir="auto">
                {fullName || formData.studentId}
              </span>
              {selectedStudent?.studentId && (
                <span className="rg-student-meta" dir="auto">{selectedStudent.studentId}</span>
              )}
            </div>
            <button
              type="button"
              className="rg-btn rg-btn-secondary rg-btn-compact"
              onClick={() => {
                setTerm('');
                onClearStudent?.();
              }}
            >
              {t('changeStudent')}
            </button>
          </div>
        ) : (
          <>
            <input
              type="search"
              className="rg-input"
              id="studentSearch"
              value={term}
              onChange={handleTermChange}
              placeholder={t('searchStudent')}
              aria-labelledby="studentLabel"
              autoComplete="off"
            />
            {searching && <p className="rg-hint" role="status">{t('studentSearching')}</p>}
            {!searching && searchError && (
              <p className="rg-field-error" role="alert" dir="auto">{searchError}</p>
            )}
            {!searching && !searchError && students.length === 0 && (
              <p className="rg-hint">{t('noStudentsFound')}</p>
            )}
            {!searching && students.length > 0 && (
              <ul className="rg-student-results" aria-labelledby="studentLabel">
                {students.map((student) => (
                  <li key={student._id}>
                    <button
                      type="button"
                      className="rg-student-option"
                      onClick={() => {
                        onPickStudent?.(student);
                        setTerm('');
                      }}
                    >
                      <span dir="auto">
                        {[student.firstName, student.lastName].filter(Boolean).join(' ')}
                      </span>
                      <span className="rg-student-meta" dir="auto">{student.studentId}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <div className="rg-field">
        <label className="rg-label" htmlFor="subjectId">{t('subjectLabel')}</label>
        <select
          id="subjectId"
          name="subjectId"
          className="rg-select"
          value={formData.subjectId || ''}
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

export default StudentSelectionSection;
