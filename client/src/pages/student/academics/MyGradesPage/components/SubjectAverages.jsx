import { useTranslation } from 'react-i18next';

const SubjectButton = ({ pressed, onClick, name, value, isAverage = false, percent = null }) => (
  <button type="button" className="mg-subject" aria-pressed={pressed} onClick={onClick}>
    <span className="mg-subject-top">
      <bdi>{name}</bdi>
      <span className={isAverage ? 'mg-average' : 'mg-subject-text'}>{value}</span>
    </span>
    {isAverage ? <span className="sp-bar" aria-hidden="true"><span style={{ inlineSize: `${percent}%` }} /></span> : null}
  </button>
);

/** The server's average for each subject. A click shows only that subject's grades. */
const SubjectAverages = ({ rows, total, chosen, known, loading, onChoose }) => {
  const { t } = useTranslation('studentGrades');

  const valueOf = (average) => {
    if (average === undefined) return known ? t('averages.notLoaded') : '';
    return average === null ? t('averages.none') : `${average}%`;
  };

  return (
    <>
      <h2 id="mg-averages-title">{t('averages.title')}</h2>
      <div className="mg-subjects" role="group" aria-labelledby="mg-averages-title">
        <SubjectButton
          pressed={!chosen}
          onClick={() => onChoose('')}
          name={t('filters.allSubjects')}
          value={typeof total === 'number' ? t('averages.count', { count: total }) : ''}
        />
        {rows.map(({ id, name, average }) => (
          <SubjectButton
            key={id}
            pressed={id === chosen}
            onClick={() => onChoose(id)}
            name={name}
            value={valueOf(average)}
            isAverage={typeof average === 'number'}
            percent={average}
          />
        ))}
        {loading ? <div className="sp-loading" aria-hidden="true"><span /><span /></div> : null}
      </div>
    </>
  );
};

export default SubjectAverages;
