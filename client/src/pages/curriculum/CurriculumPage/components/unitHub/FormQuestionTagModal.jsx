import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineX } from 'react-icons/hi';

import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import standardService from '../../../../../services/standardService';

const FormQuestionTagModal = ({
  classId,
  subjectId,
  academicYear,
  assignmentId,
  title,
  onClose,
  onSaved
}) => {
  const { t } = useTranslation('curriculumLoop');
  const scopeKey = [classId, subjectId, academicYear || '', assignmentId].join(':');

  const [loaded, setLoaded] = useState({ key: '', questions: [], library: [], error: '' });
  const [draft, setDraft] = useState({ key: '', rows: [] });
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const dialogRef = useRef(null);

  useFocusTrap({
    active: true,
    containerRef: dialogRef,
    onEscape: saving ? undefined : onClose
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      curriculumLoopService.getFormQuestionTags({ classId, subjectId, academicYear, assignmentId }),
      standardService.getStandards({ subject: subjectId, isActive: true, limit: 200 })
    ])
      .then(([tagsData, libraryData]) => {
        if (cancelled) return;
        setLoaded({
          key: scopeKey,
          questions: Array.isArray(tagsData?.questions) ? tagsData.questions : [],
          library: Array.isArray(libraryData?.data?.standards) ? libraryData.data.standards : [],
          error: ''
        });
      })
      .catch((loadError) => {
        if (cancelled) return;
        setLoaded({
          key: scopeKey,
          questions: [],
          library: [],
          error: loadError?.response?.data?.message || t('hub.formTags.loadFailed')
        });
      });
    return () => {
      cancelled = true;
    };
  }, [scopeKey, classId, subjectId, academicYear, assignmentId, t]);

  const synced = loaded.key === scopeKey;
  const questions = synced ? loaded.questions : [];
  const library = synced ? loaded.library : [];
  const rows = draft.key === scopeKey ? draft.rows : null;

  if (synced && rows === null) {
    setDraft({
      key: scopeKey,
      rows: questions.map((question) => ({
        questionId: question.questionId,
        standardId: question.standardId || ''
      }))
    });
  }

  const currentRows = draft.key === scopeKey ? draft.rows : [];

  const setRowStandard = (questionId, standardId) => {
    setNotice('');
    setDraft((current) => ({
      ...current,
      rows: current.rows.map((row) => (
        row.questionId === questionId ? { ...row, standardId } : row
      ))
    }));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setActionError('');
    setNotice('');
    try {
      const payload = await curriculumLoopService.setFormQuestionTags({
        classId,
        subjectId,
        academicYear,
        assignmentId,
        tags: currentRows.map((row) => ({
          questionId: row.questionId,
          standardId: row.standardId || null
        }))
      });
      setNotice(t('hub.formTags.saved'));
      if ((payload?.warnings || []).some((warning) => warning.code === 'STANDARD_OUTSIDE_GRADE')) {
        setNotice(t('hub.formTags.outsideGradeNotice'));
      }
      if (onSaved) onSaved(payload);
    } catch (saveError) {
      setActionError(saveError?.response?.data?.message || t('hub.formTags.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const taggedCount = currentRows.filter((row) => row.standardId).length;

  return (
    <div className="unit-hub-modal-overlay" role="presentation">
      <div
        ref={dialogRef}
        className="unit-hub-modal unit-hub-form-tags-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="form-question-tags-title"
        tabIndex={-1}
      >
        <div className="unit-hub-modal-header">
          <div>
            <h3 id="form-question-tags-title">{t('hub.formTags.title')}</h3>
            {title && <p className="unit-hub-form-tags-subtitle">{title}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('hub.close')}>
            <HiOutlineX size={18} />
          </button>
        </div>

        <p className="unit-hub-note">{t('hub.formTags.subtitle')}</p>

        {!synced && !loaded.error && <p className="unit-hub-note">{t('hub.loading')}</p>}
        {synced && loaded.error && <p className="unit-hub-error">{loaded.error}</p>}

        {synced && !loaded.error && (
          <>
            {questions.length === 0 && <p className="unit-hub-note">{t('hub.formTags.noQuestions')}</p>}

            {questions.length > 0 && (
              <ul className="unit-hub-form-tags-list">
                {questions.map((question, index) => {
                  const row = currentRows.find((entry) => entry.questionId === question.questionId) || {};
                  const selectId = `form-question-tag-${question.questionId}`;
                  return (
                    <li key={question.questionId} className="unit-hub-form-tags-row">
                      <div className="unit-hub-form-tags-question">
                        <span className="unit-hub-form-tags-index">{index + 1}</span>
                        <span className="unit-hub-form-tags-text">{question.title || question.questionId}</span>
                        {question.points !== null && question.points !== undefined && (
                          <span className="unit-hub-form-tags-points">
                            {t('hub.formTags.points', { points: question.points })}
                          </span>
                        )}
                      </div>
                      <label className="unit-hub-field" htmlFor={selectId}>
                        <span>{t('hub.formTags.standardLabel')}</span>
                        <select
                          id={selectId}
                          value={row.standardId || ''}
                          onChange={(event) => setRowStandard(question.questionId, event.target.value)}
                          disabled={saving}
                        >
                          <option value="">{t('hub.formTags.noStandard')}</option>
                          {library.map((standard) => (
                            <option key={standard._id} value={String(standard._id)}>
                              {[standard.code, standard.name].filter(Boolean).join(' — ')}
                            </option>
                          ))}
                        </select>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}

            {actionError && <p className="unit-hub-error">{actionError}</p>}
            {notice && <p className="unit-hub-note">{notice}</p>}

            <div className="unit-hub-modal-footer">
              <span className="unit-hub-form-tags-count">
                {t('hub.formTags.taggedCount', { tagged: taggedCount, total: questions.length })}
              </span>
              <button type="button" className="btn btn-ghost" onClick={onClose}>{t('hub.close')}</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSave}
                disabled={saving || questions.length === 0}
              >
                {saving ? t('hub.formTags.saving') : t('hub.formTags.save')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default FormQuestionTagModal;
