import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../../../components/common/ConfirmDialog';
import useStudentMove from '../hooks/useStudentMove';

const SCOPES = ['all', 'grade', 'selected'];
const ACTIONS = ['promote', 'retain', 'graduate', 'stay'];
const K = 'schoolSettings:schoolYear.move';

const StudentPicker = ({ t, students, loading, selectedIds, onChange }) => {
  if (loading) return <p className="text-muted">{t(`${K}.loadingStudents`)}</p>;
  if (students.length === 0) return <p className="text-muted">{t(`${K}.noStudents`)}</p>;
  const toggle = (id) => onChange(selectedIds.includes(id)
    ? selectedIds.filter((selected) => selected !== id)
    : [...selectedIds, id]);
  return (
    <div className="promotion-student-picker">
      <div className="promotion-picker-header">
        <span>{t(`${K}.selectedCount`, { count: selectedIds.length })}</span>
        <button type="button" className="btn btn-secondary" onClick={() => onChange(students.map((student) => student._id))}>
          {t(`${K}.selectAll`)}
        </button>
      </div>
      <div className="promotion-student-list">
        {students.map((student) => (
          <label key={student._id} className="promotion-student-row">
            <input type="checkbox" checked={selectedIds.includes(student._id)} onChange={() => toggle(student._id)} />
            <span>{student.firstName} {student.lastName}</span>
            <small><bdi>{student.studentId}</bdi> · {student.currentClass?.name || '—'}</small>
          </label>
        ))}
      </div>
    </div>
  );
};

const PreviewRow = ({ t, row }) => (
  <li>
    <strong>{row.name}</strong>
    <span>
      <bdi>{row.fromClass}</bdi>
      {row.action === 'promote' || row.action === 'retain' ? <> {t(`${K}.to`)} <bdi>{row.toClass}</bdi></> : null}
    </span>
    {row.reason && <small>{t(`${K}.reasons.${row.reason}`, { grade: row.neededGrade, className: row.toClass })}</small>}
  </li>
);

const Preview = ({ t, preview }) => (
  <div className="year-move-preview" role="status">
    <p>{t(`${K}.previewIntro`, { from: preview.fromAcademicYear, to: preview.toAcademicYear })}</p>
    {ACTIONS.filter((action) => preview.counts[action] > 0).map((action) => (
      <details key={action} open={action === 'stay'}>
        <summary>{t(`${K}.actions.${action}`)} <strong>{preview.counts[action]}</strong></summary>
        <ul>
          {preview.rows.filter((row) => row.action === action).map((row) => <PreviewRow key={row.studentId} t={t} row={row} />)}
        </ul>
      </details>
    ))}
    {preview.candidateCount === 0 && <p>{t(`${K}.nobody`)}</p>}
  </div>
);

/** Step 3 of the year change: who moves where, shown before anything is saved. */
const StudentMoveStep = ({ fromYear, toYear }) => {
  const { t } = useTranslation(['schoolSettings', 'common']);
  const {
    students, studentsLoading, scope, setScope, grade, setGrade, selectedIds, setSelectedIds,
    preview, result, latestRun, undoResult, busy, ready, loadPreview, move, undo
  } = useStudentMove({ fromYear, toYear, t });
  const [confirming, setConfirming] = useState('');

  const grades = useMemo(() => [...new Set(students.map((student) => Number(student.currentClass?.grade)))]
    .filter((value) => value >= 1 && value <= 12)
    .sort((left, right) => left - right), [students]);
  const moving = preview ? preview.candidateCount - preview.counts.stay : 0;
  const canUndo = latestRun && !latestRun.undoneAt && latestRun.moved > 0;
  const confirm = async () => {
    await (confirming === 'undo' ? undo() : move());
    setConfirming('');
  };

  return (
    <div className="wizard-step">
      <h4>{t(`${K}.title`)}</h4>
      <p className="text-muted">{t(`${K}.subtitle`)}</p>
      <div className="promotion-scope-control" role="radiogroup" aria-label={t(`${K}.scopeLabel`)}>
        {SCOPES.map((value) => (
          <label key={value}>
            <input type="radio" name="promotion-scope" value={value} checked={scope === value} onChange={() => setScope(value)} />
            {t(`${K}.scopes.${value}`)}
          </label>
        ))}
      </div>
      {scope === 'grade' && (
        <div className="form-group promotion-grade-select">
          <label htmlFor="year-move-grade">{t(`${K}.grade`)}</label>
          <select id="year-move-grade" value={grade} onChange={(event) => setGrade(event.target.value)} disabled={studentsLoading}>
            <option value="">{t('schoolSettings:schoolYear.selectPlaceholder')}</option>
            {grades.map((value) => <option key={value} value={value}>{t(`${K}.gradeOption`, { grade: value })}</option>)}
          </select>
        </div>
      )}
      {scope === 'selected' && (
        <StudentPicker t={t} students={students} loading={studentsLoading} selectedIds={selectedIds} onChange={setSelectedIds} />
      )}

      <div className="year-step-actions">
        <button type="button" className="btn btn-secondary" onClick={loadPreview} disabled={!ready || Boolean(busy)}>
          {busy === 'preview' ? t(`${K}.previewing`) : t(`${K}.preview`)}
        </button>
        {preview && moving > 0 && (
          <button type="button" className="btn btn-primary" onClick={() => setConfirming('move')} disabled={Boolean(busy)}>
            {t(`${K}.run`, { count: moving })}
          </button>
        )}
      </div>
      {preview && <Preview t={t} preview={preview} />}
      {result && (
        <p className="result-msg" role="status">
          {t(`${K}.result`, { promoted: result.promoted, retained: result.retained, graduated: result.graduated, skipped: result.skipped })}
        </p>
      )}
      {result?.failed.length > 0 && <p className="year-close-warning" role="alert">{t(`${K}.failed`, { count: result.failed.length })}</p>}
      {undoResult && (
        <div className="result-msg" role="status">
          <p>{t(`${K}.undone`, { count: undoResult.restored })}</p>
          {undoResult.kept.length > 0 && (
            <ul>{undoResult.kept.map((row) => <li key={row.studentId}>{row.name}: {t(`${K}.keptReasons.${row.reason}`)}</li>)}</ul>
          )}
        </div>
      )}
      {canUndo && (
        <div className="year-move-undo">
          <span>
            {t(`${K}.lastMove`, { count: latestRun.moved, from: latestRun.fromAcademicYear, to: latestRun.toAcademicYear })}
          </span>
          <button type="button" className="btn btn-secondary" onClick={() => setConfirming('undo')} disabled={Boolean(busy)}>
            {t(`${K}.undo`)}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirming)}
        title={t(confirming === 'undo' ? `${K}.undoTitle` : `${K}.confirmTitle`)}
        message={confirming === 'undo'
          ? t(`${K}.undoBody`, { count: latestRun?.moved, from: latestRun?.fromAcademicYear })
          : t(`${K}.confirmBody`, { count: moving, from: fromYear, to: toYear })}
        confirmLabel={t(confirming === 'undo' ? `${K}.undo` : `${K}.confirm`)}
        busyLabel={t(`${K}.working`)}
        cancelLabel={t('common:actions.cancel')}
        closeLabel={t('common:actions.close')}
        busy={busy === 'move' || busy === 'undo'}
        onConfirm={confirm}
        onCancel={() => setConfirming('')}
      />
    </div>
  );
};

export default StudentMoveStep;
