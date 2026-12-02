import { useTranslation } from 'react-i18next';
import { HiOutlinePlus } from 'react-icons/hi';

import { getStatusClassName } from '../utils/curriculumPresentation';

const CurriculumMapListPanel = ({
  maps = [],
  academicYears = [],
  filters,
  onFilterChange,
  selectedMapId,
  onSelectMap,
  onCreateMap,
  onEditMap,
  onDeleteMap,
  onDownloadMap,
  canEditMap,
  canDeleteMap,
}) => {
  const { t } = useTranslation(['curriculum']);

  return (
    <div className="curriculum-map-list-panel">
      <div className="panel-header">
        <h2>{t('maps.list.title')}</h2>
        {canEditMap && (
          <button type="button" className="btn btn-primary btn-sm" onClick={onCreateMap}>
            <HiOutlinePlus aria-hidden="true" /> {t('maps.list.newMap')}
          </button>
        )}
      </div>

      <div className="panel-filters">
        <input
          type="search"
          className="panel-filters-search"
          aria-label={t('maps.list.searchPlaceholder')}
          placeholder={t('maps.list.searchPlaceholder')}
          value={filters.search}
          onChange={(event) => onFilterChange('search', event.target.value)}
        />
        <select
          aria-label={t('shared.academicYear')}
          value={filters.academicYear}
          onChange={(event) => onFilterChange('academicYear', event.target.value)}
        >
          <option value="">{t('maps.list.allYears')}</option>
          {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
        <select
          aria-label={t('shared.allStatuses')}
          value={filters.status}
          onChange={(event) => onFilterChange('status', event.target.value)}
        >
          <option value="">{t('shared.allStatuses')}</option>
          <option value="draft">{t('status.draft')}</option>
          <option value="submitted">{t('status.submitted')}</option>
          <option value="in_review">{t('status.in_review')}</option>
          <option value="revision_requested">{t('status.revision_requested')}</option>
          <option value="approved">{t('status.approved')}</option>
          <option value="rejected">{t('status.rejected')}</option>
          <option value="published">{t('status.published')}</option>
        </select>
      </div>

      <div className="curriculum-map-list">
        {maps.map((map) => (
          <article
            key={map._id}
            className={`curriculum-map-list-item ${selectedMapId === map._id ? 'selected' : ''}`}
          >
            <button
              type="button"
              className="map-select-button"
              aria-current={selectedMapId === map._id ? 'true' : undefined}
              onClick={() => onSelectMap(map)}
            >
              <div className="map-list-title-row">
                <h3>{map.title}</h3>
                <span className={getStatusClassName(map.status)}>
                  {t(`status.${map.status}`, { defaultValue: map.status })}
                </span>
              </div>
              <p>
                {map.academicYear}
                {' • '}
                {map.classId?.name || t('shared.gradeFallback', { grade: map.grade || '' })}
                {' • '}
                {map.subject?.name || ''}
              </p>
            </button>
            <div className="map-list-actions">
              {canEditMap && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEditMap(map)}>{t('shared.edit')}</button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={t('maps.detail.exportCsv')}
                onClick={() => onDownloadMap(map._id, 'csv')}
              >
                CSV
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={t('maps.detail.exportPdf')}
                onClick={() => onDownloadMap(map._id, 'pdf')}
              >
                PDF
              </button>
              {canDeleteMap && (
                <button type="button" className="btn btn-ghost btn-sm danger-button map-list-delete" onClick={() => onDeleteMap(map)}>
                  {t('shared.delete')}
                </button>
              )}
            </div>
          </article>
        ))}
        {maps.length === 0 && <p className="empty-hint map-list-empty">{t('maps.list.empty')}</p>}
      </div>
    </div>
  );
};

export default CurriculumMapListPanel;
