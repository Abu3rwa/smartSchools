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
import QuizOverview from '../QuizOverview';
import { overviewStats } from '../../utils/quizResultsView';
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
 * One results window for Google Form quizzes and in-app quizzes: the whole
 * class first, then the marked papers by student or by question. The source
 * adapter supplies the normalized model and the actions; everything the teacher
 * sees and does here is identical for both.
 *
 * `overview` and `responses` load separately: the papers are fetched only when
 * a teacher opens them. Without `canReview` only the class overview is offered.
 */
const QuizResponsesPanel = ({
  model,
  overview,
  responses,
  canReview = false,
  hint = '',
  notice = null,
  actions = {},
  onClose
}) => {
  const { t } = useTranslation(['assignments']);
  const panelRef = useRef(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState('overview');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [edits, setEdits] = useState(() => new Map());
  const [studentBusy, setStudentBusy] = useState({});
  const [panelBusy, setPanelBusy] = useState('');
  const [overrideBusy, setOverrideBusy] = useState(false);

  const isOverview = view === 'overview';
  const { loading, loaded, error: responsesError } = responses;
  const overviewIsStale = useRef(false);
  const scrollToStudent = useRef('');

  const students = useMemo(() => model?.students || [], [model]);
  const stats = useMemo(() => studentStats(students), [students]);
  const counts = useMemo(() => filterCounts(students), [students]);
  const visible = useMemo(() => filterStudents(students, { filter, search }), [students, filter, search]);
  const classStats = useMemo(() => overviewStats(overview.data?.students), [overview.data]);
  const hasTyped = loaded
    ? (model?.questions || []).some((question) => question.kind === 'short')
    : (overview.data?.questions || []).some((question) => question.type === 'short_answer');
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

  // Opening a student from the overview lands on their paper once it is there.
  useEffect(() => {
    if (isOverview || !scrollToStudent.current) return;
    const target = students.find((student) => student.studentKey === scrollToStudent.current);
    if (!target) return;
    scrollToStudent.current = '';
    document.getElementById(`qr-student-${target.id}`)?.scrollIntoView({ block: 'start' });
  }, [isOverview, students]);

  const showOverview = () => {
    setView('overview');
    if (!overviewIsStale.current) return;
    overviewIsStale.current = false;
    overview.onReload();
  };

  const showResponses = (nextView, { nextFilter = null, studentKey = '' } = {}) => {
    setView(nextView);
    if (nextFilter) setFilter(nextFilter);
    if (studentKey) {
      scrollToStudent.current = studentKey;
      setSearch('');
      setExpandedIds((previous) => new Set(previous).add(studentKey));
    }
    if (!loaded && !loading) responses.onLoad();
  };

  // Marks changed: refresh the class view now if it is showing, else on return.
  const refreshOverview = () => {
    if (isOverview) overview.onReload();
    else overviewIsStale.current = true;
  };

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
      refreshOverview();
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
      refreshOverview();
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
      refreshOverview();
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
      next.delete(student.studentKey);
      next.add(target.studentKey);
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
  const allExpanded = visible.length > 0 && visible.every((student) => expandedIds.has(student.studentKey));
  const release = actions.release || null;
  const releasePending = loaded ? release?.pending : classStats.needsReview;
  const percent = (value) => (value === null ? '—' : `${value}%`);
  const statTiles = isOverview
    ? [
      [t('quizResults.stats.submitted'), overview.data ? classStats.submitted : '—'],
      [t('quizResults.stats.notStarted'), overview.data ? classStats.notStarted : '—'],
      [t('quizResults.stats.needsReview'), overview.data ? classStats.needsReview : '—'],
      [t('quizResults.stats.average'), percent(classStats.average)]
    ]
    : [
      [t('quizResults.stats.submitted'), loaded ? stats.responses : '—'],
      [t('googleForms.filterLate'), loaded ? stats.late : '—'],
      [t('quizResults.stats.needsReview'), loaded ? stats.needsReview : '—'],
      [t('quizResults.stats.average'), percent(stats.average)]
    ];
  const views = [
    { key: 'overview', label: t('quizResponses.overview'), onShow: showOverview },
    { key: 'student', label: t('quizResponses.byStudent'), onShow: () => showResponses('student') },
    ...(hasTyped ? [{ key: 'question', label: t('quizResponses.byQuestion'), onShow: () => showResponses('question') }] : [])
  ];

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
              <h3 id="quiz-responses-title" dir="auto">{header.title}</h3>
              <div className="gfr-head__meta">
                <span className="qr-source">
                  {model.source === 'in_app' ? t('quizResults.kinds.inAppQuiz') : t('quizResults.kinds.googleForm')}
                </span>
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
            {statTiles.map(([label, value]) => (
              <div className="gfr-stat" key={label}><span>{label}</span><strong>{value}</strong></div>
            ))}
          </div>
          {isOverview && canReview && classStats.needsReview > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => showResponses('student', { nextFilter: 'review' })}>
              <HiOutlineClipboardCheck aria-hidden="true" />
              {t('quizResponses.reviewNow', { n: classStats.needsReview })}
            </button>
          )}
          {!isOverview && hasTyped && stats.toGrade > 0 && (
            <button type="button" className="btn btn-primary btn-sm" disabled={loading || Boolean(panelBusy)} onClick={() => runPanel('gradeAll', () => actions.onGradeAll?.())}>
              {panelBusy === 'gradeAll'
                ? t('assignments:googleForms.grading.gradingAll')
                : t('assignments:googleForms.grading.gradeAllRemaining', { remaining: stats.toGrade })}
            </button>
          )}
          {!isOverview && hasTyped && stats.suggested > 0 && (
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
              {releasePending > 0 && <span className="qr-pending-count">{t('quizResponses.releasePending', { n: releasePending })}</span>}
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

        {canReview && (
          <div className="qr-views" role="group" aria-label={t('quizResponses.viewLabel')}>
            {views.map((item) => (
              <button key={item.key} type="button" className={`qr-view${view === item.key ? ' is-active' : ''}`} aria-pressed={view === item.key} onClick={item.onShow}>
                {item.label}
              </button>
            ))}
          </div>
        )}

        {!isOverview && students.length > 0 && (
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
            {view === 'student' && visible.length > 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setExpandedIds(allExpanded ? new Set() : new Set(visible.map((student) => student.studentKey)))}
              >
                {allExpanded ? t('quizResponses.collapseAll') : t('quizResponses.expandAll')}
              </button>
            )}
          </div>
        )}

        {isOverview ? (
          <QuizOverview
            results={overview.data}
            loading={overview.loading}
            error={overview.error}
            onRetry={overview.onReload}
            onOpenStudent={canReview ? (studentKey) => showResponses('student', { nextFilter: 'all', studentKey }) : null}
          />
        ) : (
        <div className="gfr-body">
          {responsesError && !loaded ? (
            <div className="gfr-empty" role="alert">
              <strong>{responsesError}</strong>
              <button type="button" className="btn btn-outline btn-sm" onClick={responses.onLoad}>
                <HiOutlineRefresh aria-hidden="true" />
                {t('quizResults.retry')}
              </button>
            </div>
          ) : !loaded ? (
            <div className="gfr-loading">
              <span className="gfr-spinner" aria-hidden="true" />
              <p>{t('assignments:googleForms.loadingResults')}</p>
            </div>
          ) : students.length === 0 ? (
            <div className="gfr-empty">
              <span className="gfr-empty__icon" aria-hidden="true"><HiOutlineClipboardCheck /></span>
              <strong>{model.source === 'in_app' ? t('quizResults.noneStarted') : t('googleForms.noResponses')}</strong>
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
                    expanded={expandedIds.has(student.studentKey)}
                    busy={studentBusy[student.id] || ''}
                    canOverride={Boolean(actions.onOverride)}
                    overrideBusy={overrideBusy}
                    hasPrev={position > 0}
                    hasNext={position < visible.length - 1}
                    onToggle={() => toggleExpanded(student.studentKey)}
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
        )}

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
