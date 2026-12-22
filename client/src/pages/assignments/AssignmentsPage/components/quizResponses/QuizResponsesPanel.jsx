import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineCheck,
  HiOutlineClipboardCheck,
  HiOutlineInformationCircle,
  HiOutlineRefresh,
  HiOutlineSearch,
  HiOutlineX
} from 'react-icons/hi';
import useFocusTrap from '../../../../../hooks/useFocusTrap';
import './QuizResponses.css';
import StudentResponseCard from './StudentResponseCard';
import ByQuestionView from './ByQuestionView';
import {
  approvePayload,
  approvableSuggested,
  canApproveStudent,
  defaultEdit,
  dirtyStudentIds,
  editKey,
  filterCounts,
  filterStudents,
  neighbourStudent,
  studentStats
} from '../../utils/quizResponsesModel';

/**
 * "Quiz responses": one panel for Google Form quizzes and in-app quizzes. The
 * source adapter supplies the normalized model and the actions; everything the
 * teacher sees and does here is identical for both.
 */
const QuizResponsesPanel = ({
  model,
  loading = false,
  hint = '',
  notice = null,
  actions = {},
  onClose
}) => {
  const { t } = useTranslation(['assignments']);
  const panelRef = useRef(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState('student');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [edits, setEdits] = useState(() => new Map());
  const [studentBusy, setStudentBusy] = useState({});
  const [panelBusy, setPanelBusy] = useState('');
  const [overrideBusy, setOverrideBusy] = useState(false);

  const students = useMemo(() => model?.students || [], [model]);
  const stats = useMemo(() => studentStats(students), [students]);
  const counts = useMemo(() => filterCounts(students), [students]);
  const visible = useMemo(() => filterStudents(students, { filter, search }), [students, filter, search]);
  const hasTyped = (model?.questions || []).some((question) => question.kind === 'short');
  const readyStudents = useMemo(
    () => students.filter((student) => canApproveStudent(student, edits) && student.status !== 'approved'
      && dirtyStudentIds([student], edits).length > 0),
    [students, edits]
  );

  const dirtyIds = useMemo(() => dirtyStudentIds(students, edits), [students, edits]);
  const requestClose = useCallback(() => {
    if (dirtyIds.length > 0 && !window.confirm(t('quizResponses.unsavedConfirm', { n: dirtyIds.length }))) return;
    onClose();
  }, [dirtyIds.length, onClose, t]);

  useFocusTrap({ active: Boolean(model), containerRef: panelRef, onEscape: requestClose });

  useEffect(() => {
    if (!model) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [model]);

  // A browser tab close or refresh would also lose typed scores.
  useEffect(() => {
    if (dirtyIds.length === 0) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirtyIds.length]);

  const setEdit = useCallback((studentId, answer, patch) => {
    setEdits((previous) => {
      const next = new Map(previous);
      const key = editKey(studentId, answer.id);
      const current = next.get(key) || defaultEdit(answer);
      next.set(key, { ...current, ...patch });
      return next;
    });
  }, []);

  const clearStudentEdits = (student) => {
    setEdits((previous) => {
      const next = new Map(previous);
      student.answers.forEach((answer) => next.delete(editKey(student.id, answer.id)));
      return next;
    });
  };

  const withStudentBusy = async (student, key, action) => {
    if (studentBusy[student.id]) return false;
    setStudentBusy((previous) => ({ ...previous, [student.id]: key }));
    try {
      return await action();
    } finally {
      setStudentBusy((previous) => {
        const next = { ...previous };
        delete next[student.id];
        return next;
      });
    }
  };

  const handleGrade = (student, options) => withStudentBusy(student, 'grade', () => actions.onGradeStudent?.(student, options));

  const handleApprove = (student) => withStudentBusy(student, 'approve', async () => {
    const ok = await actions.onApprove?.(student, approvePayload(model, student, edits));
    if (ok !== false) clearStudentEdits(student);
    return ok;
  });

  const runPanel = async (key, action) => {
    if (panelBusy) return;
    setPanelBusy(key);
    try {
      await action();
    } finally {
      setPanelBusy('');
    }
  };

  const handleApproveSuggested = () => {
    const targets = students.filter(approvableSuggested);
    if (targets.length === 0) return;
    if (!window.confirm(t('quizResponses.approveAllConfirm', { n: targets.length }))) return;
    runPanel('approveAll', () => actions.onApproveSuggested?.(targets));
  };

  const handleApproveReady = () => {
    if (readyStudents.length === 0) return;
    if (!window.confirm(t('quizResponses.approveReadyConfirm', { n: readyStudents.length }))) return;
    runPanel('approveReady', async () => {
      for (const student of readyStudents) {
        const ok = await actions.onApprove?.(student, approvePayload(model, student, edits));
        if (ok !== false) clearStudentEdits(student);
      }
    });
  };

  const handleOverride = async (student, answer, isCorrect) => {
    if (overrideBusy) return;
    setOverrideBusy(true);
    try {
      await actions.onOverride?.(student, answer, isCorrect);
    } finally {
      setOverrideBusy(false);
    }
  };

  const toggleExpanded = (id) => setExpandedIds((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const moveStudent = (student, step) => {
    const target = neighbourStudent(visible, student.id, step);
    if (!target) return;
    setExpandedIds((previous) => {
      const next = new Set(previous);
      next.delete(student.id);
      next.add(target.id);
      return next;
    });
    window.setTimeout(() => {
      document.getElementById(`qr-student-${target.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 30);
  };

  if (!model) return null;
  const { header } = model;
  const filters = [
    { key: 'all', label: t('assignments:googleForms.filterAll'), count: counts.all },
    { key: 'review', label: t('assignments:googleForms.filterNeedsReview'), count: counts.review },
    { key: 'late', label: t('assignments:googleForms.filterLate'), count: counts.late }
  ];
  const allExpanded = visible.length > 0 && visible.every((student) => expandedIds.has(student.id));
  const release = actions.release || null;

  return (
    <>
      <div
        className="google-form-results-overlay"
        onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}
        aria-hidden="true"
      />
      <section
        ref={panelRef}
        className="google-form-results qr-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quiz-responses-title"
        tabIndex={-1}
      >
        <header className="gfr-head">
          <div className="gfr-head__intro">
            <span className="gfr-head__icon" aria-hidden="true"><HiOutlineClipboardCheck /></span>
            <div className="gfr-head__copy">
              <span className="gfr-head__eyebrow">{model.source === 'in_app' ? t('assignments:quizResponses.eyebrowInApp') : t('assignments:googleForms.responsesEyebrow')}</span>
              <h3 id="quiz-responses-title" dir="auto">{header.title}</h3>
              <div className="gfr-head__meta">
                {header.className && <span>{header.className}</span>}
                {header.subjectName && <span>{header.subjectName}</span>}
                <span>{t('assignments:googleForms.questionsMeta', { count: header.questionCount })}</span>
              </div>
            </div>
          </div>
          <button type="button" className="assignments-icon-btn" onClick={requestClose} aria-label={t('assignments:common.close')}>
            <HiOutlineX />
          </button>
        </header>

        <div className="gfr-toolbar">
          <div className="gfr-stats">
            <div className="gfr-stat"><span>{t('assignments:googleForms.responsesStat')}</span><strong>{stats.responses}</strong></div>
            <div className="gfr-stat"><span>{t('assignments:googleForms.filterLate')}</span><strong>{stats.late}</strong></div>
            <div className="gfr-stat"><span>{t('assignments:googleForms.needsReviewStat')}</span><strong>{stats.needsReview}</strong></div>
            <div className="gfr-stat"><span>{t('assignments:googleForms.averageScore')}</span><strong>{stats.average === null ? '—' : `${stats.average}%`}</strong></div>
          </div>
          {hasTyped && stats.toGrade > 0 && (
            <button type="button" className="btn btn-primary btn-sm" disabled={loading || Boolean(panelBusy)} onClick={() => runPanel('gradeAll', () => actions.onGradeAll?.())}>
              {panelBusy === 'gradeAll'
                ? t('assignments:googleForms.grading.gradingAll')
                : t('assignments:googleForms.grading.gradeAllRemaining', { remaining: stats.toGrade })}
            </button>
          )}
          {hasTyped && stats.suggested > 0 && (
            <button type="button" className="btn btn-primary btn-sm" disabled={loading || Boolean(panelBusy)} onClick={handleApproveSuggested}>
              <HiOutlineCheck aria-hidden="true" />
              {panelBusy === 'approveAll'
                ? t('assignments:googleForms.grading.approving')
                : t('quizResponses.approveAllSuggested', { n: stats.suggested })}
            </button>
          )}
          {release && (
            <button type="button" className="btn btn-outline btn-sm" disabled={loading || Boolean(panelBusy)} onClick={() => runPanel('release', () => release.onRelease())}>
              {t('assignments:inAppQuiz.releaseAction')}
              {release.pending > 0 && <span className="qr-pending-count">{t('quizResponses.releasePending', { n: release.pending })}</span>}
            </button>
          )}
          {actions.onSync && (
            <button type="button" className="btn btn-primary btn-sm" disabled={loading || Boolean(panelBusy)} onClick={() => runPanel('sync', () => actions.onSync())}>
              <HiOutlineRefresh aria-hidden="true" />
              {panelBusy === 'sync' ? t('assignments:googleForms.syncing') : t('assignments:googleForms.sync')}
            </button>
          )}
        </div>

        {notice}

        {students.length > 0 && (
          <div className="gfr-controls qr-controls">
            <label className="gfr-search">
              <HiOutlineSearch aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('assignments:googleForms.searchPlaceholder')}
                aria-label={t('assignments:googleForms.searchPlaceholder')}
              />
            </label>
            <div className="gfr-filters" role="group" aria-label={t('assignments:googleForms.responses')}>
              {filters.map((item) => (
                <button key={item.key} type="button" className={`gfr-filter${filter === item.key ? ' is-active' : ''}`} aria-pressed={filter === item.key} onClick={() => setFilter(item.key)}>
                  {item.label}<span>{item.count}</span>
                </button>
              ))}
            </div>
            {hasTyped && (
              <div className="gfr-filters" role="group" aria-label={t('quizResponses.viewLabel')}>
                <button type="button" className={`gfr-filter${view === 'student' ? ' is-active' : ''}`} aria-pressed={view === 'student'} onClick={() => setView('student')}>
                  {t('quizResponses.byStudent')}
                </button>
                <button type="button" className={`gfr-filter${view === 'question' ? ' is-active' : ''}`} aria-pressed={view === 'question'} onClick={() => setView('question')}>
                  {t('quizResponses.byQuestion')}
                </button>
              </div>
            )}
            {view === 'student' && visible.length > 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setExpandedIds(allExpanded ? new Set() : new Set(visible.map((student) => student.id)))}
              >
                {allExpanded ? t('quizResponses.collapseAll') : t('quizResponses.expandAll')}
              </button>
            )}
          </div>
        )}

        <div className="gfr-body">
          {loading && students.length === 0 ? (
            <div className="gfr-loading">
              <span className="gfr-spinner" aria-hidden="true" />
              <p>{t('assignments:googleForms.loadingResults')}</p>
            </div>
          ) : students.length === 0 ? (
            <div className="gfr-empty">
              <span className="gfr-empty__icon" aria-hidden="true"><HiOutlineClipboardCheck /></span>
              <strong>{t('assignments:googleForms.noResponses')}</strong>
              {actions.onSync && (
                <button type="button" className="btn btn-primary btn-sm" disabled={loading || Boolean(panelBusy)} onClick={() => runPanel('sync', () => actions.onSync())}>
                  <HiOutlineRefresh aria-hidden="true" />
                  {t('assignments:googleForms.sync')}
                </button>
              )}
            </div>
          ) : visible.length === 0 ? (
            <div className="gfr-empty gfr-empty--compact">
              <HiOutlineSearch aria-hidden="true" />
              <p>{t('assignments:googleForms.noMatchingResponses')}</p>
            </div>
          ) : view === 'question' ? (
            <ByQuestionView
              model={model}
              students={visible}
              edits={edits}
              index={questionIndex}
              readyCount={readyStudents.length}
              busy={panelBusy}
              onIndex={setQuestionIndex}
              onEdit={setEdit}
              onApproveReady={handleApproveReady}
            />
          ) : (
            <div className="gfr-responses">
              {visible.map((student, position) => (
                <div id={`qr-student-${student.id}`} key={student.id}>
                  <StudentResponseCard
                    student={student}
                    model={model}
                    edits={edits}
                    expanded={expandedIds.has(student.id)}
                    busy={studentBusy[student.id] || ''}
                    canOverride={Boolean(actions.onOverride)}
                    overrideBusy={overrideBusy}
                    hasPrev={position > 0}
                    hasNext={position < visible.length - 1}
                    onToggle={() => toggleExpanded(student.id)}
                    onEdit={setEdit}
                    onGrade={handleGrade}
                    onApprove={handleApprove}
                    onOverride={handleOverride}
                    onMove={moveStudent}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className="gfr-foot">
          <p>
            <HiOutlineInformationCircle aria-hidden="true" />
            {hint}
          </p>
          <button type="button" className="btn btn-outline btn-sm" onClick={requestClose}>
            {t('assignments:common.close')}
          </button>
        </footer>
      </section>
    </>
  );
};

export default QuizResponsesPanel;
