const ResultsToolbar = ({
  t,
  title,
  classOptions,
  subjectOptions,
  selectedClassId,
  selectedSubjectId,
  onSelectClass,
  onSelectSubject,
  children
}) => {
  return (
    <header className="ae-toolbar">
      <h1 className="ae-page-title">{title}</h1>

      <div className="ae-toolbar-scope">
        <select
          className="ae-select"
          value={selectedClassId}
          onChange={(event) => onSelectClass(event.target.value)}
          aria-label={t('screen.classLabel')}
          title={t('screen.classLabel')}
        >
          {classOptions.length === 0 && (
            <option value={selectedClassId}>{t('screen.loadingClasses')}</option>
          )}
          {classOptions.map((option) => (
            <option key={option.id} value={option.id}>{option.label || option.name}</option>
          ))}
        </select>

        <select
          className="ae-select"
          value={selectedSubjectId}
          onChange={(event) => onSelectSubject(event.target.value)}
          aria-label={t('screen.subjectLabel')}
          title={t('screen.subjectLabel')}
          disabled={subjectOptions.length === 0}
        >
          {subjectOptions.map((option) => (
            <option key={option.id} value={option.id}>{option.name}</option>
          ))}
        </select>
      </div>

      {children}
    </header>
  );
};

export default ResultsToolbar;
