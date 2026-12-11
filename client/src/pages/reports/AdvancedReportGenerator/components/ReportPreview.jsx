import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { DRAFT_STATUSES } from '../constants';
import { sanitizeDraftHtml } from '../utils/richText';
import RichTextEditor from './RichTextEditor';

const ReportPreview = ({
  generating,
  emailPreview,
  draftStatus,
  onContentChange,
  onRetryPreview,
  rawHtml
}) => {
  const { t } = useTranslation(['reportGenerator']);
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(rawHtml || '');
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState(null);

  const handleStartEdit = useCallback(() => {
    setEditValue(sanitizeDraftHtml(rawHtml || ''));
    setEditorError(null);
    setEditing(true);
  }, [rawHtml]);

  // Stay in edit mode unless the server actually stored the text — otherwise
  // the teacher thinks their correction is on the draft that gets sent.
  const handleSave = useCallback(async () => {
    const clean = sanitizeDraftHtml(editValue);
    if (!clean) {
      setEditorError(t('editorEmpty'));
      return;
    }
    if (!onContentChange) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const saved = await onContentChange(clean);
      if (saved !== false) setEditing(false);
    } finally {
      setSaving(false);
    }
  }, [editValue, onContentChange, t]);

  const handleCancel = useCallback(() => {
    setEditing(false);
    setEditorError(null);
    setEditValue(rawHtml || '');
  }, [rawHtml]);

  const isEditable = draftStatus === DRAFT_STATUSES.DRAFT;
  const recipients = emailPreview?.recipients || [];

  return (
    <div className="rg-preview-panel">
      <div className="rg-preview-head">
        <h3>{editing ? t('editorLabel') : t('previewTitle')}</h3>
        <div className="rg-preview-actions">
          {isEditable && !editing && rawHtml && (
            <button type="button" className="rg-btn rg-btn-secondary rg-btn-compact" onClick={handleStartEdit}>
              {t('editText')}
            </button>
          )}
          {editing && (
            <>
              <button
                type="button"
                className="rg-btn rg-btn-ghost rg-btn-compact"
                onClick={handleCancel}
                disabled={saving}
              >
                {t('cancelAction')}
              </button>
              <button
                type="button"
                className="rg-btn rg-btn-primary rg-btn-compact"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? t('saving') : t('save')}
              </button>
            </>
          )}
        </div>
      </div>

      {emailPreview && (
        <div className="rg-email-meta">
          <div className="rg-email-meta-row">
            <span className="rg-email-meta-label">{t('toLabel')}</span>
            <span className="rg-email-meta-value" dir="auto">
              {recipients.length > 0
                ? recipients.map((r) => r.name || r.email).join(', ')
                : t('noRecipientsSelected')}
            </span>
          </div>
          <div className="rg-email-meta-row">
            <span className="rg-email-meta-label">{t('emailSubjectLabel')}</span>
            <span className="rg-email-meta-value" dir="auto">{emailPreview.subject}</span>
          </div>
          {recipients.length === 0 && (
            <p className="rg-email-meta-warning">
              {t('noRecipientsWarning')}
            </p>
          )}
        </div>
      )}

      <div className="rg-preview-body">
        {editing ? (
          <div className="rg-preview-edit">
            {editorError && <p className="rg-field-error" role="alert">{editorError}</p>}
            <RichTextEditor
              initialHtml={editValue}
              onChange={setEditValue}
              disabled={saving}
            />
          </div>
        ) : emailPreview ? (
          <iframe
            className="rg-email-frame"
            title={t('previewTitle')}
            sandbox=""
            srcDoc={emailPreview.html}
          />
        ) : generating ? (
          <div className="rg-loading">
            <span className="rg-spinner" />
            <span>{t('generatingReport')}</span>
          </div>
        ) : rawHtml ? (
          <div className="rg-preview-empty">
            <p>{t('previewUnavailable')}</p>
            <button type="button" className="rg-btn rg-btn-secondary rg-btn-compact" onClick={onRetryPreview}>
              {t('retryPreview')}
            </button>
          </div>
        ) : (
          <div className="rg-preview-placeholder">
            <p>{t('previewPlaceholder')}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ReportPreview;
