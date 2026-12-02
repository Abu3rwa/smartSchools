const GridSkeleton = ({ t }) => (
  <div className="ae-skeleton" role="status" aria-label={t('unitResults.loading')}>
    <div className="ae-skeleton-head">
      <span className="ae-skeleton-bar wide" />
      <span className="ae-skeleton-bar" />
      <span className="ae-skeleton-bar" />
      <span className="ae-skeleton-bar" />
      <span className="ae-skeleton-bar" />
      <span className="ae-skeleton-bar" />
    </div>
    {Array.from({ length: 8 }, (_, rowIndex) => (
      <div className="ae-skeleton-row" key={rowIndex}>
        <span className="ae-skeleton-bar name" />
        {Array.from({ length: 6 }, (_, colIndex) => (
          <span className="ae-skeleton-dot" key={colIndex} />
        ))}
      </div>
    ))}
  </div>
);

export default GridSkeleton;
