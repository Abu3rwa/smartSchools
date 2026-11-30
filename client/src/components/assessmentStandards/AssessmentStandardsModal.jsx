import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineX } from 'react-icons/hi';

import useAssessmentStandards from './useAssessmentStandards';
import StandardScoresModal from './StandardScoresModal';
import './AssessmentStandardsModal.css';

const MAX_TAGGED_STANDARDS = 10;
const pointText = (value) => (value === null || value === undefined ? '' : String(value));

const draftFromTags = (tags) => ({
  key: '',
  withPoints: Boolean(tags?.pointsConfigured),
  rows: (tags?.standards || []).map((standard) => ({
    standardId: standard.standardId,
    maxPoints: pointText(standard.maxPoints)
  }))
});

const AssessmentStandardsModal = ({
  onClose,
  classId,
  subjectId,
  academicYear,
  assessmentGroupId,
  title
}) => {
  const { t } = useTranslation('curriculumLoop');
  const {
    tags,
    library,
    loading,
    error,
    reload,
    saving,
    actionError,
    saveTags
  } = useAssessmentStandards({
    open: true,
    classId,
    subjectId,
    academicYear,
    assessmentGroupId,
    loadFailedText: t('assessmentStandards.loadFailed'),
    actionFailedText: t('assessmentStandards.actionFailed')
  });

  const [draft, setDraft] = useState(draftFromTags(null));
  const [notice, setNotice] = useState('');
  const [scoresOpen, setScoresOpen] = useState(false);

  const tagsKey = tags
    ? `${(tags.standards || []).map((standard) => `${standard.standardId}:${standard.maxPoints}`).join('|')}@${tags.maxMarks}`
    : '';

  if (tags && draft.key !== tagsKey) {
    setDraft({ ...draftFromTags(tags), key: tagsKey });
  }

  const synced = Boolean(tags) && draft.key === tagsKey;
  const rows = synced ? draft.rows : [];
  const withPoints = synced ? draft.withPoints : false;
  const maxMarks = Number(tags?.maxMarks || 0);

  const labelFor = (standardId) => {
    const fromTags = (tags?.standards || []).find((standard) => standard.standardId === standardId);
    if (fromTags) return fromTags;
    const fromLibrary = library.find((standard) => String(standard._id) === standardId);
    return {
      code: fromLibrary?.code || '',
      name: fromLibrary?.name || ''
    };
  };

  const taggedIds = new Set(rows.map((row) => row.standardId));
  const available = library.filter((standard) => !taggedIds.has(String(standard._id)));

  const savedRows = (tags?.standards || []).map((standard) => ({
    standardId: standard.standardId,
    maxPoints: pointText(standard.maxPoints)
  }));
  const dirty = withPoints !== Boolean(tags?.pointsConfigured)
    || JSON.stringify(rows) !== JSON.stringify(savedRows);

  const pointsValues = rows.map((row) => String(row.maxPoints ?? '').trim());
  const pointsTotal = pointsValues.reduce((sum, value) => sum + (value === '' ? 0 : Number(value)), 0);
  let validationError = '';
  if (rows.length === 0) {
    validationError = t('assessmentStandards.needOne');
  } else if (rows.length > MAX_TAGGED_STANDARDS) {
    validationError = t('assessmentStandards.tooMany');
  } else if (withPoints) {
    if (pointsValues.some((value) => value === '')) {
      validationError = t('assessmentStandards.needAllPoints');
    } else if (pointsValues.some((value) => !Number.isFinite(Number(value)) || Number(value) < 0)) {
      validationError = t('assessmentStandards.invalidPoints');
    } else if (pointsTotal > maxMarks) {
      validationError = t('assessmentStandards.pointsOverMax', { max: maxMarks });
    }
  }

  const handleAdd = (event) => {
    const standardId = event.target.value;
    if (!standardId) return;
    setNotice('');
    setDraft((current) => ({
      ...current,
      rows: [...current.rows, { standardId, maxPoints: '' }]
    }));
  };

  const handleRemove = (standardId) => {
    const row = rows.find((entry) => entry.standardId === standardId);
    if (tags?.hasScores && row && row.maxPoints !== '') {
      if (!window.confirm(t('assessmentStandards.confirmRemoveScored'))) return;
    }
    setNotice('');
    setDraft((current) => ({
      ...current,
      rows: current.rows.filter((entry) => entry.standardId !== standardId)
    }));
  };

  const handlePointsChange = (standardId, next) => {
    setNotice('');
    setDraft((current) => ({
      ...current,
      rows: current.rows.map((entry) => (
        entry.standardId === standardId ? { ...entry, maxPoints: next } : entry
      ))
    }));
  };

  const handleTogglePoints = (event) => {
    const next = event.target.checked;
    setNotice('');
    setDraft((current) => ({
      ...current,
      withPoints: next,
      rows: next ? current.rows : current.rows.map((entry) => ({ ...entry, maxPoints: '' }))
    }));
  };

  const handleSave = async () => {
    if (saving || validationError) return;
    setNotice('');
    const standards = rows.map((row) => ({
      standardId: row.standardId,
      maxPoints: withPoints ? Number(row.maxPoints) : null
    }));
    const payload = await saveTags(standards);
    if (!payload) return;
    if (payload.removedScoreEntries > 0) {
      setNotice(t('assessmentStandards.prunedNotice', { countText: payload.removedScoreEntries }));
    } else if ((payload.warnings || []).some((warning) => warning.code === 'STANDARD_OUTSIDE_GRADE')) {
      setNotice(t('assessmentStandards.outsideGradeNotice'));
    } else {
      setNotice(t('assessmentStandards.saved'));
    }
  };

  return (
    <div className="assessment-standards-overlay" role="presentation">
      <div className="assessment-standards-modal" role="dialog" aria-modal="true" aria-labelledby="assessment-standards-title">
        <div className="assessment-standards-header">
          <div>
            <h3 id="assessment-standards-title">{t('assessmentStandards.title')}</h3>
            {title && <p className="assessment-standards-subtitle">{title}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('hub.close')}>
            <HiOutlineX size={18} />
          </button>
        </div>

        <p className="assessment-standards-note">{t('assessmentStandards.subtitle')}</p>

        {loading && <p className="assessment-standards-note">{t('assessmentStandards.loading')}</p>}

        {error && (
          <div className="assessment-standards-error-block">
            <p className="assessment-standards-error">{error}</p>
            <button type="button" className="btn btn-sm" onClick={reload}>{t('assessmentStandards.retry')}</button>
          </div>
        )}

        {synced && (
          <>
            <div className="assessment-standards-toolbar">
              <strong>{t('assessmentStandards.taggedTitle')}</strong>
              {maxMarks > 0 && (
                <span className="assessment-standards-total">
                  {t('assessmentStandards.total', { total: withPoints ? pointsTotal : 0, max: maxMarks })}
                </span>
              )}
            </div>

            {rows.length === 0 && <p className="assessment-standards-note">{t('assessmentStandards.empty')}</p>}

            {rows.length > 0 && (
              <ul className="assessment-standards-list">
                {rows.map((row) => {
                  const label = labelFor(row.standardId);
                  return (
                    <li key={row.standardId} className="assessment-standards-row">
                      <span className="assessment-standards-label">
                        <span className="assessment-standards-code">{label.code || label.name}</span>
                        {label.code && label.name && <span className="assessment-standards-name">{label.name}</span>}
                      </span>
                      {withPoints && (
                        <label className="assessment-standards-points">
                          <span>{t('assessmentStandards.pointsLabel')}</span>
                          <input
                            type="number"
                            min="0"
                            max={maxMarks}
                            step="any"
                            value={row.maxPoints}
                            aria-label={`${t('assessmentStandards.pointsLabel')} ${label.code || label.name}`}
                            onChange={(event) => handlePointsChange(row.standardId, event.target.value)}
                          />
                        </label>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleRemove(row.standardId)} disabled={saving}>
                        {t('assessmentStandards.remove')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {rows.length < MAX_TAGGED_STANDARDS && available.length > 0 && (
              <label className="assessment-standards-add">
                <span>{t('assessmentStandards.addLabel')}</span>
                <select value="" onChange={handleAdd} disabled={saving}>
                  <option value="">{t('assessmentStandards.addPlaceholder')}</option>
                  {available.map((standard) => (
                    <option key={standard._id} value={standard._id}>
                      {[standard.code, standard.name].filter(Boolean).join(' — ')}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="assessment-standards-toggle">
              <input type="checkbox" checked={withPoints} onChange={handleTogglePoints} disabled={saving} />
              <span>{t('assessmentStandards.pointsToggle')}</span>
            </label>

            {validationError && <p className="assessment-standards-error">{validationError}</p>}
            {actionError && <p className="assessment-standards-error">{actionError}</p>}
            {notice && <p className="assessment-standards-success">{notice}</p>}

            <div className="assessment-standards-footer">
              {tags?.pointsConfigured && !dirty && (
                <button type="button" className="btn btn-ghost" onClick={() => setScoresOpen(true)} disabled={saving}>
                  {t('assessmentStandards.enterScores')}
                </button>
              )}
              <button type="button" className="btn btn-ghost" onClick={onClose}>{t('hub.close')}</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSave}
                disabled={saving || Boolean(validationError) || rows.length === 0}
              >
                {saving ? t('assessmentStandards.saving') : t('assessmentStandards.save')}
              </button>
            </div>
          </>
        )}
      </div>

      {scoresOpen && (
        <StandardScoresModal
          classId={classId}
          subjectId={subjectId}
          academicYear={academicYear}
          assessmentGroupId={assessmentGroupId}
          title={title}
          onClose={() => setScoresOpen(false)}
        />
      )}
    </div>
  );
};

export default AssessmentStandardsModal;
