import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import liveGroupService from '../../../../../services/liveGroupService';

const MAX_GROUP_NAME_LENGTH = 60;

const defaultGroupName = (t, target) => t('liveGroup.defaultName', {
  code: target.standardCode || target.standardName || '',
  date: new Date().toISOString().slice(0, 10)
});

/**
 * Turns the students who have not met a standard into a live-lesson group.
 * The curriculum loop only maps student records to their app accounts; the
 * group itself is created by the live lesson module so its rules stay in one
 * place.
 */
const LiveGroupModal = ({ target, t, onClose }) => {
  const [members, setMembers] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState(() => defaultGroupName(t, target));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const dialogRef = useRef(null);

  useFocusTrap({
    active: Boolean(target),
    containerRef: dialogRef,
    onEscape: onClose
  });

  useEffect(() => {
    if (!target?.standardId) return undefined;
    let cancelled = false;

    curriculumLoopService
      .getLiveGroupMembers({
        classId: target.classId,
        subjectId: target.subjectId,
        academicYear: target.academicYear,
        unitKey: target.unitKey,
        standardId: target.standardId,
        studentIds: target.studentIds
      })
      .then((data) => {
        if (cancelled) return;
        setMembers({
          userStudentIds: Array.isArray(data?.userStudentIds) ? data.userStudentIds : [],
          skipped: Array.isArray(data?.skipped) ? data.skipped : []
        });
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError(t('liveGroup.loadFailed'));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target, t]);

  if (!target) return null;

  const userStudentIds = members?.userStudentIds || [];
  const skipped = members?.skipped || [];
  const canMake = !loading && !loadError && userStudentIds.length > 0
    && name.trim().length > 0 && !saving;

  const makeGroup = async () => {
    if (!canMake) return;
    setSaving(true);
    setSaveError('');
    try {
      await liveGroupService.createGroup({
        classId: target.classId,
        name: name.trim(),
        studentIds: userStudentIds
      });
      toast.success(t('liveGroup.made'));
      if (skipped.length > 0) {
        toast(t('liveGroup.skippedToast', { n: skipped.length }));
      }
      onClose();
    } catch (error) {
      setSaveError(error?.response?.data?.message || t('liveGroup.saveFailed'));
      setSaving(false);
    }
  };

  return (
    <div className="unit-results-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="unit-results-modal ae-live-group-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('liveGroup.title')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="unit-results-modal-header">
          <h3>{t('liveGroup.title')}</h3>
          <button
            type="button"
            className="unit-results-modal-close"
            onClick={onClose}
            aria-label={t('liveGroup.close')}
          >
            ×
          </button>
        </header>

        <p className="unit-results-modal-subtitle">
          {[target.standardCode, target.standardName].filter(Boolean).join(' — ')}
        </p>

        {loading && <p className="unit-results-muted">{t('liveGroup.loading')}</p>}
        {!loading && loadError && <p className="unit-results-field-error" role="alert">{loadError}</p>}

        {!loading && !loadError && members && userStudentIds.length === 0 && (
          <p className="unit-results-muted">{t('liveGroup.noneLeft')}</p>
        )}

        {!loading && !loadError && skipped.length > 0 && (
          <div className="ae-live-group-skipped">
            <p>{t('liveGroup.skippedHint', { n: skipped.length })}</p>
            <ul>
              {skipped.map((student) => (
                <li key={student.id}>{student.name}</li>
              ))}
            </ul>
          </div>
        )}

        {!loading && !loadError && userStudentIds.length > 0 && (
          <>
            <p className="ae-live-group-members">{t('liveGroup.members', { n: userStudentIds.length })}</p>

            <label className="unit-results-field">
              <span>{t('liveGroup.nameLabel')}</span>
              <input
                type="text"
                className="ae-live-group-name"
                value={name}
                maxLength={MAX_GROUP_NAME_LENGTH}
                disabled={saving}
                onChange={(event) => setName(event.target.value)}
              />
            </label>

            {saveError && <p className="unit-results-field-error" role="alert">{saveError}</p>}

            <div className="unit-results-modal-actions">
              <button
                type="button"
                className="teacher-ae-btn"
                onClick={makeGroup}
                disabled={!canMake}
              >
                {saving ? t('liveGroup.making') : t('liveGroup.make')}
              </button>
              <button
                type="button"
                className="teacher-ae-btn"
                onClick={onClose}
                disabled={saving}
              >
                {t('liveGroup.cancel')}
              </button>
            </div>
          </>
        )}

        {!loading && !loadError && userStudentIds.length === 0 && (
          <div className="unit-results-modal-actions">
            <button type="button" className="teacher-ae-btn" onClick={onClose}>
              {t('liveGroup.close')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default LiveGroupModal;
