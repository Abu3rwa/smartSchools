import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowPath } from 'react-icons/hi2';
import { DRAFT_STATUSES } from '../constants';
import { actionsFor, statusChip } from '../reportDeliveryUi';
import { draftPeriodCopy, formatReportDate } from '../utils/reportDates';

const STATUS_OPTIONS = Object.values(DRAFT_STATUSES);

const studentName = (draft) => {
  const student = draft?.student;
  if (!student) return '';
  return `${student.firstName || ''} ${student.lastName || ''}`.trim();
};

// Every draft the teacher owns, so a review can be resumed, cancelled or
// replaced instead of piling up invisibly.
const DraftListPanel = ({
  drafts,
  loading,
  error,
  filters,
  onChangeFilters,
  onReload,
  onOpen,
  onRequestCancel
}) => {
  const { t, i18n } = useTranslation(['reportGenerator']);

  const periodOf = (draft) => {
    const copy = draftPeriodCopy(draft, i18n.language);
    return copy.key ? t(copy.key, copy.params) : copy.text || draft.reportType;
  };

  // The filter offers only students who appear in these drafts, so it never
  // needs the whole roster and can never point at an empty result set.
  const studentOptions = useMemo(() => {
    const seen = new Map();
    for (const draft of drafts) {
      const student = draft?.student;
      const id = student?._id || student;
      const name = studentName(draft);
      if (!id || !name || seen.has(String(id))) continue;
      seen.set(String(id), name);
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [drafts]);

  return (
    <div className="rg-panel rg-drafts">
      <div className="rg-panel-head">
        <h3>{t('draftsTitle')}</h3>
        <button type="button" className="rg-btn rg-btn-secondary rg-btn-compact" onClick={onReload} disabled={loading}>
          <HiOutlineArrowPath aria-hidden="true" />
          {t('refresh')}
        </button>
      </div>

      <div className="rg-drafts-filters">
        <label className="rg-field">
          <span className="rg-label">{t('filterStatus')}</span>
          <select
            className="rg-select"
            value={filters.status}
            onChange={(event) => onChangeFilters({ ...filters, status: event.target.value })}
          >
            <option value="">{t('allStatuses')}</option>
            {STATUS_OPTIONS.map((status) => {
              const chip = statusChip(status);
              return (
                <option key={status} value={status}>
                  {chip ? t(chip.key) : status}
                </option>
              );
            })}
          </select>
        </label>
        <label className="rg-field">
          <span className="rg-label">{t('filterStudent')}</span>
          <select
            className="rg-select"
            value={filters.studentId}
            onChange={(event) => onChangeFilters({ ...filters, studentId: event.target.value })}
          >
            <option value="">{t('allStudents')}</option>
            {studentOptions.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading && (
        <>
          <p className="rg-hint" role="status">{t('draftsLoading')}</p>
          <div className="rg-draft-list" aria-hidden="true">
            {[0, 1, 2].map((row) => <div key={row} className="rg-skeleton rg-skeleton-draft" />)}
          </div>
        </>
      )}

      {!loading && error && (
        <p className="rg-field-error" role="alert">{error}</p>
      )}

      {!loading && !error && drafts.length === 0 && (
        <p className="rg-empty-note">{t('draftsEmpty')}</p>
      )}

      {!loading && !error && drafts.length > 0 && (
        <ul className="rg-draft-list">
          {drafts.map((draft) => {
            const chip = statusChip(draft.status);
            const name = studentName(draft);
            return (
              <li key={draft._id} className="rg-draft-row">
                <div className="rg-draft-who">
                  <span className="rg-draft-name" dir="auto">{name || t('unknownStudent')}</span>
                  <span className="rg-draft-meta">
                    {formatReportDate(draft.createdAt, i18n.language)} · {periodOf(draft)}
                  </span>
                </div>
                {chip && <span className={`rg-chip ${chip.cls}`}>{t(chip.key)}</span>}
                <div className="rg-draft-actions">
                  <button
                    type="button"
                    className="rg-btn rg-btn-secondary"
                    onClick={() => onOpen(draft._id)}
                  >
                    {t('openDraft')}
                  </button>
                  {actionsFor(draft.status).canCancel && (
                    <button
                      type="button"
                      className="rg-btn rg-btn-ghost rg-btn-danger-text"
                      onClick={() => onRequestCancel({ id: draft._id, label: name })}
                    >
                      {t('cancelDraft')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default memo(DraftListPanel);
