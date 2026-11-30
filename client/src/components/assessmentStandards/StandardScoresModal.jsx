import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineX } from 'react-icons/hi';

import curriculumLoopService from '../../services/curriculumLoopService';
import './AssessmentStandardsModal.css';

const messageOf = (error, fallback) => error?.response?.data?.message || fallback;
const cellText = (value) => (value === null || value === undefined ? '' : String(value));

const buildDraftValues = (data) => {
  const values = {};
  for (const student of data.students || []) {
    const saved = (data.scores || []).find((row) => row.studentId === student.studentId);
    const row = {};
    for (const standard of data.standards || []) {
      const entry = (saved?.scores || []).find((score) => score.standardId === standard.standardId);
      row[standard.standardId] = cellText(entry?.points);
    }
    values[student.studentId] = row;
  }
  return values;
};

/**
 * Per-standard score entry for a gradebook quiz. Scores live beside the
 * gradebook and never touch the stored marks.
 */
const StandardScoresModal = ({
  onClose,
  classId,
  subjectId,
  academicYear,
  assessmentGroupId,
  title
}) => {
  const { t } = useTranslation('curriculumLoop');
  const scopeKey = [classId, subjectId, academicYear || '', assessmentGroupId].join(':');

  const [result, setResult] = useState({ key: '', data: null, error: '' });
  const [draft, setDraft] = useState({ key: '', values: {} });
  const [refreshToken, setRefreshToken] = useState(0);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    curriculumLoopService
      .getAssessmentScores({ classId, subjectId, academicYear, assessmentGroupId })
      .then((data) => {
        if (!cancelled) setResult({ key: scopeKey, data, error: '' });
      })
      .catch((error) => {
        if (!cancelled) setResult({ key: scopeKey, data: null, error: messageOf(error, t('assessmentStandards.loadFailed')) });
      });
    return () => {
      cancelled = true;
    };
  }, [scopeKey, refreshToken, classId, subjectId, academicYear, assessmentGroupId, t]);

  const fresh = result.key === scopeKey;
  const data = fresh ? result.data : null;
  const loading = !fresh;
  const error = fresh ? result.error : '';

  if (data && draft.key !== scopeKey) {
    setDraft({ key: scopeKey, values: buildDraftValues(data) });
  }
  const values = draft.key === scopeKey ? draft.values : {};

  const standards = data?.standards || [];
  const students = data?.students || [];

  const invalidCount = students.reduce((count, student) => {
    const row = values[student.studentId] || {};
    return count + standards.reduce((cellCount, standard) => {
      const raw = String(row[standard.standardId] ?? '').trim();
      if (raw === '') return cellCount;
      const points = Number(raw);
      const bad = !Number.isFinite(points) || points < 0 || points > Number(standard.maxPoints);
      return cellCount + (bad ? 1 : 0);
    }, 0);
  }, 0);

  const handleChange = (studentId, standardId, next) => {
    setSaved(false);
    setDraft((current) => ({
      ...current,
      values: {
        ...current.values,
        [studentId]: {
          ...(current.values[studentId] || {}),
          [standardId]: next
        }
      }
    }));
  };

  const handleSave = async () => {
    if (saving || invalidCount > 0 || students.length === 0) return;
    setSaving(true);
    setActionError('');
    setSaved(false);
    const entries = students.map((student) => ({
      studentId: student.studentId,
      scores: standards.map((standard) => {
        const raw = String(values[student.studentId]?.[standard.standardId] ?? '').trim();
        return { standardId: standard.standardId, points: raw === '' ? null : Number(raw) };
      })
    }));
    try {
      await curriculumLoopService.setAssessmentScores({
        classId,
        subjectId,
        academicYear,
        assessmentGroupId,
        entries
      });
      setSaved(true);
    } catch (saveError) {
      setActionError(messageOf(saveError, t('assessmentStandards.saveScoresFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="assessment-standards-overlay assessment-scores-overlay" role="presentation">
      <div className="assessment-standards-modal assessment-scores-modal" role="dialog" aria-modal="true" aria-labelledby="assessment-scores-title">
        <div className="assessment-standards-header">
          <div>
            <h3 id="assessment-scores-title">{t('assessmentStandards.scoresTitle')}</h3>
            {title && <p className="assessment-standards-subtitle">{title}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('hub.close')}>
            <HiOutlineX size={18} />
          </button>
        </div>

        <p className="assessment-standards-note">{t('assessmentStandards.scoresIntro')}</p>

        {loading && <p className="assessment-standards-note">{t('assessmentStandards.loading')}</p>}

        {error && (
          <div className="assessment-standards-error-block">
            <p className="assessment-standards-error">{error}</p>
            <button type="button" className="btn btn-sm" onClick={() => setRefreshToken((value) => value + 1)}>
              {t('assessmentStandards.retry')}
            </button>
          </div>
        )}

        {data && !loading && !error && students.length === 0 && (
          <p className="assessment-standards-note">{t('assessmentStandards.scoresEmpty')}</p>
        )}

        {data && !loading && !error && students.length > 0 && (
          <div className="assessment-scores-table-wrap">
            <table className="assessment-scores-table">
              <thead>
                <tr>
                  <th scope="col">{t('assessmentStandards.student')}</th>
                  {standards.map((standard) => (
                    <th key={standard.standardId} scope="col" title={standard.name}>
                      <span className="assessment-scores-code">{standard.code || standard.name}</span>
                      <span className="assessment-scores-max">
                        {t('assessmentStandards.outOf', { max: standard.maxPoints })}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.studentId}>
                    <th scope="row">{student.name || student.studentId}</th>
                    {standards.map((standard) => (
                      <td key={standard.standardId}>
                        <input
                          type="number"
                          min="0"
                          max={standard.maxPoints}
                          step="any"
                          className="assessment-scores-input"
                          aria-label={`${student.name || student.studentId} ${standard.code || standard.name}`}
                          value={values[student.studentId]?.[standard.standardId] ?? ''}
                          onChange={(event) => handleChange(student.studentId, standard.standardId, event.target.value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {actionError && <p className="assessment-standards-error">{actionError}</p>}
        {saved && <p className="assessment-standards-success">{t('assessmentStandards.scoresSaved')}</p>}

        <div className="assessment-standards-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('hub.close')}</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving || loading || Boolean(error) || invalidCount > 0 || students.length === 0}
          >
            {saving ? t('assessmentStandards.savingScores') : t('assessmentStandards.saveScores')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default StandardScoresModal;
