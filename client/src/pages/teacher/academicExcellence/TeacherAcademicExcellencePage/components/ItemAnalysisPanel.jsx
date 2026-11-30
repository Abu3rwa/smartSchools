const ItemAnalysisPanel = ({ items, t }) => {
  const rows = Array.isArray(items) ? items : [];
  if (rows.length === 0) {
    return <p className="unit-results-muted">{t('unitResults.itemAnalysis.empty')}</p>;
  }

  return (
    <div className="unit-results-item-analysis">
      <h4 className="unit-results-item-title">{t('unitResults.itemAnalysis.title')}</h4>
      <ul className="unit-results-item-list">
        {rows.map((item, index) => (
          <li key={`${item.questionKey || 'question'}_${index}`} className="unit-results-item">
            <span className="unit-results-item-question" title={item.questionKey || ''}>
              {item.questionKey || t('unitResults.itemAnalysis.questionFallback')}
            </span>
            <span className="unit-results-item-stat">
              {t('unitResults.itemAnalysis.incorrect', { percent: item.incorrectPercent })}
            </span>
            <span className="unit-results-item-hint">
              {item.mostChosenWrong?.chosenOption
                ? t('unitResults.itemAnalysis.mostChosen', { option: item.mostChosenWrong.chosenOption })
                : t('unitResults.itemAnalysis.noMajority')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default ItemAnalysisPanel;
