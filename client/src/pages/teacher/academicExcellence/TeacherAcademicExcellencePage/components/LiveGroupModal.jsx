import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import curriculumLoopService from '../../../../../services/curriculumLoopService';
import liveGroupService from '../../../../../services/liveGroupService';

const MAX_GROUP_NAME_LENGTH = 60;

// Students see this name, so it says nothing about support or the standard.
const freeGroupName = (t, taken) => {
  const used = new Set(taken);
  let number = 1;
  while (used.has(t('liveGroup.defaultName', { number }))) number += 1;
  return t('liveGroup.defaultName', { number });
};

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
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState(() => new Set());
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
        setMembers(data);
        setName(freeGroupName(t, data.groupNames));
        setChosen(new Set(data.members.filter((member) => !member.groupName).map((member) => member.userId)));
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

  const students = members?.members || [];
  const skipped = members?.skipped || [];
  const canMake = !loading && !loadError && chosen.size > 0
    && name.trim().length > 0 && !saving;

  const toggle = (userId) => setChosen((previous) => {
    const next = new Set(previous);
    if (!next.delete(userId)) next.add(userId);
    return next;
  });

  const makeGroup = async () => {
    if (!canMake) return;
    setSaving(true);
    setSaveError('');
    try {
      await liveGroupService.createGroup({
        classId: target.classId,
        name: name.trim(),
        studentIds: [...chosen]
      });
      toast.success(t('liveGroup.made'));
      if (skipped.length > 0) {
        toast(t('liveGroup.skippedToast', { count: skipped.length }));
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

        {!loading && !loadError && members && students.length === 0 && (
          <p className="unit-results-muted">{t('liveGroup.noneLeft')}</p>
        )}

        {!loading && !loadError && skipped.length > 0 && (
          <div className="ae-live-group-skipped">
            <p>{t('liveGroup.skippedHint', { count: skipped.length })}</p>
            <ul>
              {skipped.map((student) => (
                <li key={student.id}>{student.name}</li>
              ))}
            </ul>
          </div>
        )}

        {!loading && !loadError && students.length > 0 && (
          <>
            <fieldset className="ae-live-group-list" disabled={saving}>
              <legend>{t('liveGroup.members', { chosen: chosen.size, total: students.length })}</legend>
              {students.map((student) => (
                <label key={student.userId}>
                  <input
                    type="checkbox"
                    checked={chosen.has(student.userId)}
                    disabled={Boolean(student.groupName)}
                    onChange={() => toggle(student.userId)}
                  />
                  <span>
                    <bdi>{student.name}</bdi>
                    {student.groupName && <small>{t('liveGroup.inGroup', { name: student.groupName })}</small>}
                  </span>
                </label>
              ))}
            </fieldset>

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

        {!loading && !loadError && students.length === 0 && (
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
